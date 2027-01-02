import {
  applySalesInvoiceStock,
  cogsAmountForLines,
  type InvoiceStockLine,
  type SalesStockRemaining,
} from "@/lib/invoiceStockOps";
import { canonicalStockSku, getMovementsByRef } from "@/lib/stockMovementsStorage";
import {
  createCogsJournal,
  createSalesInvoiceJournal,
  upsertCustomerReceiptJournal,
  type JournalEntry,
} from "@/lib/journalEntries";
import { loadAccountingGovernance } from "@/lib/accountingGovernance";
import { enrichJournalLines, resolveAccountLine, validateJournalLines } from "@/lib/accountingOperations";
import { upsertPosInvoiceDoc, POS_PAYMENT_LABELS, type PosPaymentMethod } from "@/lib/posInvoicesStorage";
import { upsertSalesInvoiceRow, type SalesInvoiceRow } from "@/lib/salesInvoicesStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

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
    const raw = readBusinessRaw(TREASURY_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TreasuryInboundRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendTreasuryInbound(row: TreasuryInboundRow) {
  const rows = loadTreasuryTransactions();
  return writeBusinessRaw(TREASURY_TX_KEY, JSON.stringify([row, ...rows.filter((r) => r.id !== row.id)]));
}

async function persistPosInvoice(invoice: SalesInvoiceRow) {
  const row = { ...invoice, channel: "pos" as const };
  await upsertPosInvoiceDoc(row);
  await upsertSalesInvoiceRow(row);
}

function unsignedJournal(
  id: string,
  entry: Omit<JournalEntry, "id" | "createdAt">
): JournalEntry {
  const error = validateJournalLines(entry.lines);
  if (error) throw new Error(error);
  return {
    ...entry,
    lines: enrichJournalLines(entry.lines),
    id,
    createdAt: new Date().toISOString(),
  };
}

/** قيود الفاتورة بدون حفظ محلي — تُمرَّر للـ RPC الذري */
export function buildPosSaleAccounting(params: {
  invoice: SalesInvoiceRow;
  items: InvoiceStockLine[];
  customer: { id: string; name: string };
}): { journals: JournalEntry[]; treasury: TreasuryInboundRow | null } {
  const invoice = params.invoice;
  const map = loadAccountingGovernance().operationMap;
  const customers = resolveAccountLine(map.customers);
  const sales = resolveAccountLine(map.salesRevenue);
  const discountAcc = resolveAccountLine(map.salesDiscount);
  const subtotal = Math.max(0, Math.round(invoice.subtotal));
  const discount = Math.max(0, Math.round(invoice.discount || 0));
  const net = subtotal - discount;
  const saleLines = [
    { accountCode: customers.code, accountName: customers.name, debit: net, credit: 0, description: invoice.statement },
    { accountCode: sales.code, accountName: sales.name, debit: 0, credit: subtotal },
  ];
  if (discount > 0) {
    saleLines.push({ accountCode: discountAcc.code, accountName: discountAcc.name, debit: discount, credit: 0 });
  }
  const journals: JournalEntry[] = [
    unsignedJournal(`JE-${invoice.id}-SALE`, {
      date: invoice.date,
      description: `فاتورة بيع - ${params.customer.name}`,
      reference: invoice.id,
      referenceType: "sales_invoice",
      status: "posted",
      partyType: "customer",
      partyId: params.customer.id,
      partyName: params.customer.name,
      lines: saleLines,
    }),
  ];
  const cogsAmount = cogsAmountForLines(params.items);
  if (cogsAmount > 0) {
    const cogs = resolveAccountLine(map.cogs || "51");
    const inventory = resolveAccountLine(map.inventory || "1411");
    journals.push(
      unsignedJournal(`JE-${invoice.id}-COGS`, {
        date: invoice.date,
        description: `تكلفة بضاعة نقطة بيع ${invoice.id}`,
        reference: invoice.id,
        referenceType: "cogs",
        status: "posted",
        partyType: "customer",
        partyId: params.customer.id,
        partyName: params.customer.name,
        lines: [
          { accountCode: cogs.code, accountName: cogs.name, debit: cogsAmount, credit: 0 },
          { accountCode: inventory.code, accountName: inventory.name, debit: 0, credit: cogsAmount },
        ],
      })
    );
  }

  const paid = Math.max(0, Number(invoice.paidAmount) || 0);
  const payTo = payToFromMethod(invoice.paymentMethod);
  let treasury: TreasuryInboundRow | null = null;
  if (paid > 0) {
    const debitAcc = resolveAccountLine(payTo === "cash" ? map.cash : map.bank);
    journals.push(
      unsignedJournal(`JE-${invoice.id}-PAY`, {
        date: invoice.date,
        description: `تحصيل من عميل - ${params.customer.name}`,
        reference: `PAY-${invoice.id}`,
        referenceType: "receipt",
        status: "posted",
        partyType: "customer",
        partyId: params.customer.id,
        partyName: params.customer.name,
        lines: [
          { accountCode: debitAcc.code, accountName: debitAcc.name, debit: paid, credit: 0, description: `تحصيل نقطة بيع ${invoice.id}` },
          { accountCode: customers.code, accountName: customers.name, debit: 0, credit: paid },
        ],
      })
    );
    treasury = {
      id: `TXN-${invoice.id}`,
      type: "وارد",
      description: `تحصيل فاتورة ${invoice.id}`,
      amount: `${Math.round(paid).toLocaleString("en-US")} ج.م`,
      date: invoice.date,
      by: invoice.salesperson || "نقطة البيع",
      payVia: payTo,
    };
  }
  return { journals, treasury };
}

export async function commitPosSale(params: {
  invoice: SalesInvoiceRow;
  items: InvoiceStockLine[];
  customer: { id: string; name: string };
}): Promise<PosSaleCommitResult> {
  assertPosStockLines(params.items);
  await persistPosInvoice(params.invoice);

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
    await createSalesInvoiceJournal({
      invoiceId: params.invoice.id,
      customer: params.customer,
      subtotal: params.invoice.subtotal,
      discount: params.invoice.discount,
      tax: 0,
      date: params.invoice.date,
      statement: params.invoice.statement,
    });
    await createCogsJournal({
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
      const receipt = await upsertCustomerReceiptJournal({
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
        await appendTreasuryInbound({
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
