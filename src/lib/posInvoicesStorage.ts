import { markSystemDataActive } from "@/lib/systemDataBackup";
import {
  loadCustomers,
  saveCustomers,
  type Customer,
} from "@/lib/customersStorage";
import {
  type SalesInvoiceRow,
  upsertSalesInvoiceDoc,
} from "@/lib/salesInvoicesStorage";

const KEY = "erp_pos_invoice_rows_v1";

export const POS_WALK_IN_ID = "POS-WALKIN";

export type PosInvoiceRow = SalesInvoiceRow;

export type PosPaymentMethod = NonNullable<SalesInvoiceRow["paymentMethod"]>;

export const POS_PAYMENT_LABELS: Record<PosPaymentMethod, string> = {
  cash: "نقدي",
  card: "بطاقة",
  bank: "تحويل بنكي",
};

export function ensurePosWalkInCustomer(): Customer {
  const all = loadCustomers();
  const existing = all.find((c) => c.id === POS_WALK_IN_ID);
  if (existing) return existing;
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
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PosInvoiceRow[];
    return Array.isArray(parsed)
      ? parsed.map((r) => ({ ...r, channel: "pos" as const }))
      : [];
  } catch {
    return [];
  }
}

export function savePosInvoiceRows(rows: PosInvoiceRow[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(
    KEY,
    JSON.stringify(rows.map((r) => ({ ...r, channel: "pos" as const })))
  );
}

export function upsertPosInvoiceDoc(row: PosInvoiceRow) {
  upsertSalesInvoiceDoc({ ...row, channel: "pos" });
}
