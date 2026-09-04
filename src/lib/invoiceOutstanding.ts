import { loadSalesInvoiceRows, saveSalesInvoiceRows, type SalesInvoiceRow } from "@/lib/salesInvoicesStorage";
import { loadPurchaseInvoiceRows, savePurchaseInvoiceRows, type PurchaseInvoiceRow } from "@/lib/purchaseInvoicesStorage";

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
  const parsed = Number(String(row.amount || "").replace(/,/g, ""));
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return Math.max(0, (row.subtotal || 0) + (row.tax || 0) - (row.discount || 0));
}

function purchaseTotal(row: PurchaseInvoiceRow): number {
  const parsed = Number(String(row.amountEGP || "").replace(/,/g, ""));
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return Math.max(0, (row.subtotalEGP || 0) + (row.tax || 0) - (row.discountEGP || 0));
}

function matchesParty(name: string, id: string | undefined, partyId: string, partyName: string): boolean {
  if (id && id === partyId) return true;
  return Boolean(partyName && name.trim() === partyName.trim());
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
  return loadSalesInvoiceRows()
    .filter((r) => matchesParty(r.customer, r.customerId, partyId, partyName) && !r.isReturn && r.status !== "cancelled")
    .map((r) => {
      const total = salesTotal(r);
      const paid = Number(r.paidAmount) || 0;
      return { id: r.id, kind, partyName: r.customer, date: r.date, total, paid, remaining: Math.max(0, total - paid) };
    })
    .filter((r) => r.remaining > 0.001);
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
  const rows = loadSalesInvoiceRows().map((r) => {
    if (r.id !== invoiceId) return r;
    const paid = (Number(r.paidAmount) || 0) + amount;
    const total = salesTotal(r);
    const status = paid + 0.001 >= total ? "paid" : paid > 0 ? "partial" : "unpaid";
    return { ...r, paidAmount: paid, status };
  });
  saveSalesInvoiceRows(rows);
}
