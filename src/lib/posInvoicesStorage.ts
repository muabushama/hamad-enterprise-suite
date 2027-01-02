import { markSystemDataActive } from "@/lib/systemDataBackup";
import {
  loadCustomers,
  saveCustomers,
  type Customer,
} from "@/lib/customersStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
import {
  type SalesInvoiceRow,
  upsertSalesInvoiceDoc,
} from "@/lib/salesInvoicesStorage";

const KEY = "erp_pos_invoice_rows_v1";

export const POS_INVOICES_UPDATED_EVENT = "erp-pos-invoices-updated";

function notifyPosInvoicesUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(POS_INVOICES_UPDATED_EVENT));
}

export const POS_WALK_IN_ID = "POS-WALKIN";
const WALK_IN_REMOVED_KEY = "erp_pos_walkin_removed_v1";

export function isPosWalkInRemoved(): boolean {
  try {
    return readBusinessRaw(WALK_IN_REMOVED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markPosWalkInRemoved() {
  void writeBusinessRaw(WALK_IN_REMOVED_KEY, "1");
}

export type PosInvoiceRow = SalesInvoiceRow;

export type PosPaymentMethod = NonNullable<SalesInvoiceRow["paymentMethod"]>;

export const POS_PAYMENT_LABELS: Record<PosPaymentMethod, string> = {
  cash: "نقدي",
  card: "بطاقة",
  bank: "تحويل بنكي",
};

export function ensurePosWalkInCustomer(): Customer | null {
  const all = loadCustomers();
  const existing = all.find((c) => c.id === POS_WALK_IN_ID);
  if (existing) return existing;
  if (isPosWalkInRemoved()) return null;
  const row: Customer = {
    id: POS_WALK_IN_ID,
    name: "عميل نقدي — نقطة البيع",
    type: "B2C",
    category: "قطاعي",
    phone: "-",
    balance: "0",
    openingBalance: "0",
    status: "active",
    salesperson: "نقطة البيع",
    source: "pos",
    dealMethod: "cash",
  };
  saveCustomers([row, ...all]);
  return row;
}

export function loadPosInvoiceRows(): PosInvoiceRow[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PosInvoiceRow[];
    return Array.isArray(parsed)
      ? parsed.map((r) => ({ ...r, channel: "pos" as const }))
      : [];
  } catch {
    return [];
  }
}

export async function savePosInvoiceRows(rows: PosInvoiceRow[]) {
  if (rows.length > 0) markSystemDataActive();
  const next = JSON.stringify(rows.map((r) => ({ ...r, channel: "pos" as const })));
  if (readBusinessRaw(KEY) === next) return;
  await writeBusinessRaw(KEY, next);
  notifyPosInvoicesUpdated();
}

export async function upsertPosInvoiceDoc(row: PosInvoiceRow) {
  await upsertSalesInvoiceDoc({ ...row, channel: "pos" });
  const rows = loadPosInvoiceRows();
  const next = [row, ...rows.filter((r) => r.id !== row.id)];
  await savePosInvoiceRows(next);
}

export function posInvoiceAmount(row: Pick<PosInvoiceRow, "amount" | "subtotal" | "discount" | "tax">): number {
  const raw = String(row.amount ?? "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٬،,]/g, "")
    .replace(/[^\d.-]/g, "");
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return Math.max(0, (Number(row.subtotal) || 0) + (Number(row.tax) || 0) - (Number(row.discount) || 0));
}
