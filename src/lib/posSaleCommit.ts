import {
  applySalesInvoiceStock,
  cogsAmountForLines,
  type InvoiceStockLine,
  type SalesStockRemaining,
} from "@/lib/invoiceStockOps";
import { canonicalStockSku, getMovementsByRef } from "@/lib/stockMovementsStorage";
import { createCogsJournal, createSalesInvoiceJournal, upsertCustomerReceiptJournal } from "@/lib/journalEntries";
import { upsertPosInvoiceDoc, POS_PAYMENT_LABELS, type PosPaymentMethod } from "@/lib/posInvoicesStorage";
import { upsertSalesInvoiceRow, type SalesInvoiceRow } from "@/lib/salesInvoicesStorage";

export const TREASURY_TX_KEY = "erp_treasury_transactions_v1";

export type TreasuryInboundRow = {
  id: string;
  type: "وارد";
  description: string;
  amount: string;
  date: string;
  by: string;
  payVia: "cash" | "bank";
};

export type PosSaleCommitResult = {
  remaining: SalesStockRemaining[];
  deducted: number;
  journalPosted: boolean;
  receiptPosted: boolean;
  errors: string[];
};

function payToFromMethod(method?: PosPaymentMethod): "cash" | "bank" {
  return method === "cash" ? "cash" : "bank";
}

export function assertPosStockLines(items: InvoiceStockLine[]) {
  if (!items.length) throw new Error("أضف أصنافاً إلى السلة");
  for (const it of items) {
    if (it.qty <= 0) continue;
    const sku = canonicalStockSku(it.sku, it.productId);
    if (!sku) {
      throw new Error(`الصنف «${it.name}» غير مربوط بكود مخزون ولا يمكن إتمام البيع`);
    }
  }
}

export function loadTreasuryTransactions(): TreasuryInboundRow[] {
  try {
    const raw = localStorage.getItem(TREASURY_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TreasuryInboundRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendTreasuryInbound(row: TreasuryInboundRow) {
  const rows = loadTreasuryTransactions();
  localStorage.setItem(TREASURY_TX_KEY, JSON.stringify([row, ...rows.filter((r) => r.id !== row.id)]));
}

function persistPosInvoice(invoice: SalesInvoiceRow) {
  const row = { ...invoice, channel: "pos" as const };
  upsertPosInvoiceDoc(row);
  upsertSalesInvoiceRow(row);
}

export function commitPosSale(params: {
  invoice: SalesInvoiceRow;
  items: InvoiceStockLine[];
  customer: { id: string; name: string };
}): PosSaleCommitResult {
  assertPosStockLines(params.items);
  persistPosInvoice(params.invoice);

  const required = params.items.filter((it) => it.qty > 0).length;
  const already = getMovementsByRef(params.invoice.id, "sales_invoice").length > 0;
  const stock = applySalesInvoiceStock({
    invoiceId: params.invoice.id,
    items: params.items,
    note: params.customer.name,
    date: params.invoice.date,
  });
  if (!already && (stock.deducted === 0 || stock.deducted < required)) {
    throw new Error("تم حفظ الفاتورة لكن المخزون لم يُخصم — راجع أكواد الأصناف");
  }

  const errors: string[] = [];
  let journalPosted = false;
  let receiptPosted = false;
  const payTo = payToFromMethod(params.invoice.paymentMethod);

  try {
    createSalesInvoiceJournal({
      invoiceId: params.invoice.id,
      customer: params.customer,
      subtotal: params.invoice.subtotal,
      discount: params.invoice.discount,
      tax: 0,
      date: params.invoice.date,
      statement: params.invoice.statement,
    });
    createCogsJournal({
      invoiceId: params.invoice.id,
      amount: cogsAmountForLines(params.items),
      date: params.invoice.date,
      customer: params.customer,
      statement: `تكلفة بضاعة نقطة بيع ${params.invoice.id}`,
    });
    journalPosted = true;
  } catch (err) {
    errors.push((err as Error).message);
  }

  const paid = Math.max(0, Number(params.invoice.paidAmount) || 0);
  if (paid > 0) {
    try {
      const receipt = upsertCustomerReceiptJournal({
        customer: params.customer,
        amount: paid,
        payTo,
        reference: `PAY-${params.invoice.id}`,
        date: params.invoice.date,
        statement: `تحصيل نقطة بيع ${params.invoice.id} — ${
          POS_PAYMENT_LABELS[params.invoice.paymentMethod || "cash"]
        }`,
      });
      receiptPosted = Boolean(receipt);
      if (receipt) {
        appendTreasuryInbound({
          id: `TXN-${params.invoice.id}`,
          type: "وارد",
          description: `تحصيل فاتورة ${params.invoice.id}`,
          amount: `${Math.round(paid).toLocaleString("en-US")} ج.م`,
          date: params.invoice.date,
          by: params.invoice.salesperson || "نقطة البيع",
          payVia: payTo,
        });
      }
    } catch (err) {
      errors.push((err as Error).message);
    }
  }

  return {
    remaining: stock.remaining,
    deducted: stock.deducted,
    journalPosted,
    receiptPosted,
    errors,
  };
}
