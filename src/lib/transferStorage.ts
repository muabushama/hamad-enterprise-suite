import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_transfers_v1";

export type TransferPermitStatus = "draft" | "approved" | "executed" | "cancelled";

export type TransferRow = {
  id: string;
  item: string;
  qty: number;
  date: string;
  by: string;
  fromWarehouse: string;
  fromRoom: string;
  fromBay: string;
  /** عمود داخل الباكية (اختياري للسجلات القديمة) */
  fromColumn?: string;
  fromShelf: string;
  toWarehouse: string;
  toRoom: string;
  toBay: string;
  toColumn?: string;
  toShelf: string;
  /** ربط عدة أسطر بنفس أمر النقل */
  transferOrderId?: string;
  handedByEmployeeId?: string;
  handedByEmployeeName?: string;
  receivedByEmployeeId?: string;
  receivedByEmployeeName?: string;
  /** إذن نقل: مسودة → معتمد → منفّذ (صرف/استلام) */
  permitStatus?: TransferPermitStatus;
  sku?: string;
};

function labelPath(
  r: Pick<TransferRow, "fromWarehouse" | "fromRoom" | "fromBay" | "fromColumn" | "fromShelf">
) {
  return [r.fromWarehouse, r.fromRoom, r.fromBay, r.fromColumn, r.fromShelf].filter(Boolean).join(" ← ");
}

function labelPathTo(
  r: Pick<TransferRow, "toWarehouse" | "toRoom" | "toBay" | "toColumn" | "toShelf">
) {
  return [r.toWarehouse, r.toRoom, r.toBay, r.toColumn, r.toShelf].filter(Boolean).join(" ← ");
}

export function formatTransferFromTo(row: TransferRow) {
  return { from: labelPath(row), to: labelPathTo(row) };
}

const seed: TransferRow[] = [
  {
    id: "TRF-001",
    item: "محرك كهربائي 5HP",
    qty: 10,
    date: "2026-03-28",
    by: "محمد أحمد",
    fromWarehouse: "مخزن المحل الرئيسي",
    fromRoom: "غرفة الاسكوترات",
    fromBay: "باكية A",
    fromShelf: "A-01",
    toWarehouse: "مخزن المحل الرئيسي",
    toRoom: "غرفة الدراجات",
    toBay: "باكية 1",
    toShelf: "1-01",
  },
];

export function loadTransfers(): TransferRow[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : seed;
    const p = JSON.parse(raw) as TransferRow[];
    return Array.isArray(p) ? p : isSeedDataDisabled() ? [] : seed;
  } catch {
    return isSeedDataDisabled() ? [] : seed;
  }
}

export function saveTransfers(rows: TransferRow[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
}

/** توليد معرفات TRF-### متتابعة دون الاعتماد على طول القائمة فقط */
export function nextTransferIds(count: number, existing: TransferRow[]): string[] {
  let max = 0;
  for (const t of existing) {
    const m = /^TRF-(\d+)$/i.exec(t.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return Array.from({ length: count }, (_, i) => `TRF-${String(max + 1 + i).padStart(3, "0")}`);
}
