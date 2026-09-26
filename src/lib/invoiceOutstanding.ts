import { loadSalesInvoiceRows, saveSalesInvoiceRows, upsertSalesInvoiceDoc, type SalesInvoiceRow } from "@/lib/salesInvoicesStorage";
import { loadPurchaseInvoiceRows, savePurchaseInvoiceRows, type PurchaseInvoiceRow } from "@/lib/purchaseInvoicesStorage";
import { loadPosInvoiceRows, savePosInvoiceRows } from "@/lib/posInvoicesStorage";
import { parseAmount } from "@/lib/invoiceFormUtils";

export type OutstandingInvoice = {
  id: string;
  kind: "sales" | "purchase";
  partyName: string;
  date: string;
  total: number;
  paid: number;
  remaining: number;
};

function salesTotal(row: SalesInvoiceRow): number {
  const parsed = parseAmount(row.amount);
  if (parsed > 0) return parsed;
  return Math.max(0, (row.subtotal || 0) + (row.tax || 0) - (row.discount || 0));
}

function purchaseTotal(row: PurchaseInvoiceRow): number {
  const parsed = parseAmount(row.amountEGP);
  if (parsed > 0) return parsed;
  return Math.max(0, (row.subtotalEGP || 0) + (row.tax || 0) - (row.discountEGP || 0));
}

function matchesParty(name: string, id: string | undefined, partyId: string, partyName: string): boolean {
  if (id && id === partyId) return true;
  return Boolean(partyName && name.trim() === partyName.trim());
}

function patchSalesRow(row: SalesInvoiceRow, paidAdd: number): SalesInvoiceRow {
  const paid = (Number(row.paidAmount) || 0) + paidAdd;
  const total = salesTotal(row);
  const credit = Math.max(0, Math.round(total - paid));
  const status = paid + 0.001 >= total ? "paid" : paid > 0 ? "partial" : "unpaid";
  return { ...row, paidAmount: paid, creditAmount: credit, status };
}

export function outstandingInvoicesForParty(
  kind: "sales" | "purchase",
  partyId: string,
  partyName: string,
): OutstandingInvoice[] {
  if (!partyId && !partyName) return [];
  if (kind === "purchase") {
    return loadPurchaseInvoiceRows()
      .filter((r) => matchesParty(r.supplier, r.supplierId, partyId, partyName) && r.status !== "cancelled")
      .map((r) => {
        const total = purchaseTotal(r);
        const paid = Number(r.paidAmount) || 0;
        return { id: r.id, kind, partyName: r.supplier, date: r.date, total, paid, remaining: Math.max(0, total - paid) };
      })
      .filter((r) => r.remaining > 0.001);
  }
  const sales = loadSalesInvoiceRows()
    .filter((r) => matchesParty(r.customer, r.customerId, partyId, partyName) && !r.isReturn && r.status !== "cancelled" && r.status !== "returned")
    .map((r) => {
      const total = salesTotal(r);
      const paid = Number(r.paidAmount) || 0;
      return { id: r.id, kind, partyName: r.customer, date: r.date, total, paid, remaining: Math.max(0, total - paid) };
    });
  const seen = new Set(sales.map((r) => r.id));
  const pos = loadPosInvoiceRows()
    .filter((r) => matchesParty(r.customer, r.customerId, partyId, partyName) && !r.isReturn && r.status !== "cancelled" && r.status !== "returned" && !seen.has(r.id))
    .map((r) => {
      const total = salesTotal(r);
      const paid = Number(r.paidAmount) || 0;
      return { id: r.id, kind, partyName: r.customer, date: r.date, total, paid, remaining: Math.max(0, total - paid) };
    });
  return [...sales, ...pos].filter((r) => r.remaining > 0.001);
}

export function applyInvoicePayment(kind: "sales" | "purchase", invoiceId: string, amount: number) {
  if (!invoiceId || amount <= 0) return;
  if (kind === "purchase") {
    const rows = loadPurchaseInvoiceRows().map((r) => {
      if (r.id !== invoiceId) return r;
      const paid = (Number(r.paidAmount) || 0) + amount;
      const total = purchaseTotal(r);
      const status = paid + 0.001 >= total ? "paid" : paid > 0 ? "partial" : "unpaid";
      return { ...r, paidAmount: paid, status };
    });
    savePurchaseInvoiceRows(rows);
    return;
  }
  const rows = loadSalesInvoiceRows().map((r) => (r.id === invoiceId ? patchSalesRow(r, amount) : r));
  saveSalesInvoiceRows(rows);
  const pos = loadPosInvoiceRows();
  if (pos.some((r) => r.id === invoiceId)) {
    savePosInvoiceRows(pos.map((r) => (r.id === invoiceId ? patchSalesRow(r, amount) : r)));
  }
}

export function applySalesReturnToInvoice(invoiceId: string, returnId: string, amount: number) {
  if (!invoiceId || amount <= 0) return;
  const patch = (r: SalesInvoiceRow): SalesInvoiceRow => {
    if (r.id !== invoiceId) return r;
    const total = salesTotal(r);
    if (amount + 0.001 >= total) {
      return { ...r, isReturn: true, status: "returned", returnId, creditAmount: 0 };
    }
    const nextTotal = Math.max(0, total - amount);
    const paid = Math.min(Number(r.paidAmount) || 0, nextTotal);
    const credit = Math.max(0, Math.round(nextTotal - paid));
    return {
      ...r,
      amount: String(Math.round(nextTotal)),
      subtotal: Math.max(0, (r.subtotal || 0) - amount),
      paidAmount: paid,
      creditAmount: credit,
      status: credit <= 0.001 ? "paid" : paid > 0 ? "partial" : "unpaid",
      returnId,
    };
  };
  const salesNext = loadSalesInvoiceRows().map(patch);
  saveSalesInvoiceRows(salesNext);
  const updated = salesNext.find((r) => r.id === invoiceId);
  if (updated) upsertSalesInvoiceDoc(updated);
  const pos = loadPosInvoiceRows();
  if (pos.some((r) => r.id === invoiceId)) {
    savePosInvoiceRows(pos.map(patch));
  }
}
