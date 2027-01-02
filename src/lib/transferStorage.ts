import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { ERP_SYNC_TOMBSTONE_KEY, parseTombstoneMap } from "@/lib/cloudSyncMerge";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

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
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : seed;
    const p = JSON.parse(raw) as TransferRow[];
    return Array.isArray(p) ? p : isSeedDataDisabled() ? [] : seed;
  } catch {
    return isSeedDataDisabled() ? [] : seed;
  }
}

export function saveTransfers(rows: TransferRow[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

/** توليد معرفات TRF-### متتابعة دون الاعتماد على طول القائمة فقط */
export function nextTransferIds(count: number, existing: TransferRow[]): string[] {
  let max = 0;
  const bump = (id: string) => {
    const m = /^TRF-(\d+)$/i.exec(id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  };
  for (const t of existing) bump(t.id);
  try {
    const dead = Object.keys(parseTombstoneMap(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY))[KEY] || {});
    for (const id of dead) bump(id);
  } catch {
    /* شواهد الحذف اختيارية */
  }
  return Array.from({ length: count }, (_, i) => `TRF-${String(max + 1 + i).padStart(3, "0")}`);
}

/** كود عملية النقل اللي يظهر في المهام — TO-001 */
export function nextTransferOrderId(existing: TransferRow[]): string {
  let max = 0;
  for (const t of existing) {
    const m = /^TO-(\d+)$/i.exec(String(t.transferOrderId || ""));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `TO-${String(max + 1).padStart(3, "0")}`;
}

export function transferOperationCode(row: TransferRow): string {
  return String(row.transferOrderId || row.id).trim();
}

export type TransferOperation = {
  code: string;
  lines: TransferRow[];
  fromWarehouse: string;
  toWarehouse: string;
  date: string;
  status: TransferPermitStatus;
  summary: string;
};

function worstPermitStatus(lines: TransferRow[]): TransferPermitStatus {
  const statuses = lines.map((l) => l.permitStatus || "executed");
  if (statuses.every((s) => s === "cancelled")) return "cancelled";
  if (statuses.every((s) => s === "executed")) return "executed";
  if (statuses.includes("approved")) return "approved";
  return "draft";
}

export function groupTransferOperations(rows: TransferRow[] = loadTransfers()): TransferOperation[] {
  const map = new Map<string, TransferRow[]>();
  for (const row of rows) {
    const code = transferOperationCode(row);
    const list = map.get(code) || [];
    list.push(row);
    map.set(code, list);
  }
  return [...map.entries()].map(([code, lines]) => {
    const first = lines[0];
    const filled = lines.filter((l) => String(l.item || "").trim() && l.qty > 0);
    return {
      code,
      lines,
      fromWarehouse: first.fromWarehouse,
      toWarehouse: first.toWarehouse,
      date: first.date,
      status: worstPermitStatus(lines),
      summary: filled.length
        ? filled.map((l) => `${l.item} × ${l.qty}`).join("، ")
        : "بانتظار تفاصيل المهمة",
    };
  });
}

export function findTransferOperation(code: string, rows: TransferRow[] = loadTransfers()): TransferOperation | undefined {
  const wanted = String(code || "").trim();
  if (!wanted) return undefined;
  return groupTransferOperations(rows).find((op) => op.code === wanted);
}
