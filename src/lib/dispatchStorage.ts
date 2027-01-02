import { DEFAULT_COLUMN_NAME } from "@/lib/warehouses";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_dispatch_v1";

export type DispatchRow = {
  id: string;
  date: string;
  invoice: string;
  items: number;
  warehouseName: string;
  roomName: string;
  bayName: string;
  columnName: string;
  shelfName: string;
  preparedBy: string;
  /** تاريخ الاعتماد */
  approvalDate: string;
  status: string;
};

export const DEFAULT_DISPATCHES: DispatchRow[] = [
  {
    id: "DSP-001",
    date: "2026-03-28",
    invoice: "INV-001",
    items: 12,
    warehouseName: "مخزن المحل الرئيسي",
    roomName: "غرفة الاسكوترات",
    bayName: "باكية A",
    columnName: DEFAULT_COLUMN_NAME,
    shelfName: "A-01",
    preparedBy: "سامي خالد",
    approvalDate: "2026-03-28",
    status: "completed",
  },
  {
    id: "DSP-002",
    date: "2026-03-27",
    invoice: "INV-002",
    items: 8,
    warehouseName: "مخزن المكتب",
    roomName: "غرفة التخزين الرئيسية",
    bayName: "باكية D",
    columnName: DEFAULT_COLUMN_NAME,
    shelfName: "D-02",
    preparedBy: "محمد أحمد",
    approvalDate: "",
    status: "pending",
  },
];

export function loadDispatches(fallback: DispatchRow[] = DEFAULT_DISPATCHES): DispatchRow[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const p = JSON.parse(raw) as (Partial<DispatchRow> & { approvedBy?: string })[];
    if (!Array.isArray(p)) return isSeedDataDisabled() ? [] : fallback;
    return p.map((r) => {
      const col =
        typeof r.columnName === "string" && r.columnName.trim()
          ? r.columnName.trim()
          : DEFAULT_COLUMN_NAME;
      return {
        id: r.id ?? "",
        date: r.date ?? "",
        invoice: r.invoice ?? "",
        items: typeof r.items === "number" ? r.items : 0,
        warehouseName: r.warehouseName ?? "",
        roomName: r.roomName ?? "",
        bayName: r.bayName ?? "",
        columnName: col,
        shelfName: r.shelfName ?? "",
        preparedBy: r.preparedBy ?? r.approvedBy ?? "",
        approvalDate: r.approvalDate ?? "",
        status: r.status ?? "pending",
      };
    });
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveDispatches(rows: DispatchRow[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}
