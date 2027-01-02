import { markSystemDataActive } from "@/lib/systemDataBackup";
import { commitPosSaleAuthoritative, getOrCreatePosIdempotencyKey } from "@/lib/posCloudCheckout";
import { createCustomerAdvanceJournal } from "@/lib/journalEntries";
import { adjustCustomerWallet } from "@/lib/customersStorage";
import { releaseSessionHolds } from "@/lib/salesHoldStorage";
import type { InvoiceStockLine } from "@/lib/invoiceStockOps";
import type { SalesInvoiceRow } from "@/lib/salesInvoicesStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_pos_discount_requests_v1";
export const POS_DISCOUNT_REQUESTS_UPDATED_EVENT = "erp-pos-discount-requests-updated";

export type PosDiscountRequestStatus = "pending" | "approved" | "rejected";

export type PosDiscountRequest = {
  id: string;
  invoice: SalesInvoiceRow;
  items: InvoiceStockLine[];
  customer: { id: string; name: string };
  holdSessionId: string;
  discount: number;
  subtotal: number;
  requestedBy: string;
  requestedAt: string;
  status: PosDiscountRequestStatus;
  overpayCredit?: number;
  approvedBy?: string;
  decidedAt?: string;
};

function notify() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(POS_DISCOUNT_REQUESTS_UPDATED_EVENT));
}

export function posDiscountNeedsApproval(discount: number, isAdmin: boolean): boolean {
  return Math.max(0, Number(discount) || 0) > 0.009 && !isAdmin;
}

export function loadPosDiscountRequests(): PosDiscountRequest[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PosDiscountRequest[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePosDiscountRequests(rows: PosDiscountRequest[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
  notify();
}

export function submitPosDiscountRequest(params: {
  invoice: SalesInvoiceRow;
  items: InvoiceStockLine[];
  customer: { id: string; name: string };
  holdSessionId: string;
  requestedBy: string;
  overpayCredit?: number;
}): PosDiscountRequest {
  const discount = Math.max(0, Number(params.invoice.discount) || 0);
  const row: PosDiscountRequest = {
    id: params.invoice.id,
    invoice: {
      ...params.invoice,
      confirmed: false,
      status: "pending_discount",
      channel: "pos",
    },
    items: params.items,
    customer: params.customer,
    holdSessionId: params.holdSessionId,
    discount,
    subtotal: Number(params.invoice.subtotal) || 0,
    requestedBy: params.requestedBy || "نقطة البيع",
    requestedAt: new Date().toISOString(),
    status: "pending",
    overpayCredit: Math.max(0, Number(params.overpayCredit) || 0) || undefined,
  };
  const rows = loadPosDiscountRequests();
  savePosDiscountRequests([row, ...rows.filter((r) => r.id !== row.id)]);
  return row;
}

export async function approvePosDiscountRequest(id: string, approvedBy: string) {
  const rows = loadPosDiscountRequests();
  const req = rows.find((r) => r.id === id);
  if (!req) throw new Error("طلب الخصم غير موجود");
  if (req.status !== "pending") throw new Error("الطلب تم البت فيه مسبقاً");

  const paid = Math.max(0, Number(req.invoice.paidAmount) || 0);
  const total = Math.max(0, (Number(req.invoice.subtotal) || 0) - (Number(req.invoice.discount) || 0));
  const status = paid <= 0 ? "unpaid" : paid + 0.001 >= total ? "paid" : "partial";

  const invoice = {
    ...req.invoice,
    confirmed: true,
    status,
    channel: "pos" as const,
  };
  const committed = await commitPosSaleAuthoritative({
    invoice,
    items: req.items,
    customer: req.customer,
    idempotencyKey: getOrCreatePosIdempotencyKey(invoice.id),
  });

  const credit = Math.max(0, Number(req.overpayCredit) || 0);
  if (credit > 0) {
    createCustomerAdvanceJournal({
      customer: req.customer,
      amount: credit,
      payTo: req.invoice.paymentMethod === "cash" ? "cash" : "bank",
      statement: `فائض نقطة بيع ${req.invoice.id}`,
    });
    adjustCustomerWallet(req.customer.id, credit);
  }

  releaseSessionHolds(req.holdSessionId);
  savePosDiscountRequests(
    rows.map((r) =>
      r.id === id
        ? {
            ...r,
            status: "approved" as const,
            approvedBy: approvedBy || "أدمن",
            decidedAt: new Date().toISOString(),
            invoice: { ...r.invoice, confirmed: true, status },
          }
        : r,
    ),
  );
  return committed;
}

export function rejectPosDiscountRequest(id: string, rejectedBy: string) {
  const rows = loadPosDiscountRequests();
  const req = rows.find((r) => r.id === id);
  if (!req) throw new Error("طلب الخصم غير موجود");
  if (req.status !== "pending") throw new Error("الطلب تم البت فيه مسبقاً");
  releaseSessionHolds(req.holdSessionId);
  savePosDiscountRequests(
    rows.map((r) =>
      r.id === id
        ? {
            ...r,
            status: "rejected" as const,
            approvedBy: rejectedBy || "أدمن",
            decidedAt: new Date().toISOString(),
          }
        : r,
    ),
  );
}
