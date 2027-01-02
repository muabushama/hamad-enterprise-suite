import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const WAREHOUSES_STORAGE_KEY = "erp_warehouses_structure_v1";

/** اسم العمود الافتراضي بعد الترحيل من الهيكل القديم (باكية ← رفوف مباشرة) */
export const DEFAULT_COLUMN_NAME = "عمود 1";

/**
 * باكية = أعمدة + رفوف | جانب = تخزين مباشر بدون أعمدة/رفوف
 */
export type BayKind = "bay" | "side";

/** قيمة العمود/الرف عند التخزين داخل «جانب» */
export const SIDE_LOCATION_LABEL = "جانب";

export interface WarehouseSlot {
  id: string;
  name: string;
  type: "number" | "letter";
  /** ترقيم إضافي للعرض (قديم) */
  columnLabel?: string;
  rowLabel?: string;
}

/** عمود داخل الباكية؛ بداخله عدة رفوف */
export interface WarehouseColumn {
  id: string;
  name: string;
  slots: WarehouseSlot[];
}

export interface WarehouseBay {
  id: string;
  name: string;
  /** باكية (هيكل رفوف) أو جانب (تخزين مباشر) — افتراضي bay */
  bayKind?: BayKind;
  columns: WarehouseColumn[];
  /** رقم أو اسم إضافي للباكية (اختياري) */
  columnCode?: string;
}

export function isSideBay(bay?: WarehouseBay | null): boolean {
  return bay?.bayKind === "side";
}

export function bayKindLabel(kind?: BayKind): string {
  return kind === "side" ? "جانب" : "باكية";
}

/** حقول الموقع عند التسكين على جانب */
export function sideLocationFields(): { columnName: string; shelfName: string } {
  return { columnName: SIDE_LOCATION_LABEL, shelfName: SIDE_LOCATION_LABEL };
}

export interface WarehouseRoom {
  id: string;
  name: string;
  /** الطابق: أرضي، أول، ثاني... */
  floor?: string;
  bays: WarehouseBay[];
}

/** الأدوار الافتراضية لمخزن 3 طوابق */
export const DEFAULT_FLOORS = ["أرضي", "أول", "ثاني"];

export interface Warehouse {
  id: string;
  /** كود الفرع التشغيلي (كان كود المخزن) — يُكتب يدوياً أو يُولَّد */
  code: string;
  /** سنة إنشاء الكود */
  year: number;
  name: string;
  location: string;
  type: "عادي" | "تبريد" | "خارجي";
  capacity: number;
  used: number;
  rooms: WarehouseRoom[];
  isActive: boolean;
  notes: string;
  managerName?: string;
  /** فرع المخزن التابع له هذا المخزن (فرع واحد ← عدة مخازن) */
  branchId?: string;
  /** عدد الطوابق — الافتراضي 1 (الرسم الهندسي: أرضي + أول + ثاني = 3) */
  floors?: number;
}

export function slotCountInBay(bay: WarehouseBay): number {
  return (bay.columns ?? []).reduce((n, c) => n + c.slots.length, 0);
}

export function columnCountInBay(bay: WarehouseBay): number {
  return bay.columns?.length ?? 0;
}

function colId(bayId: string, suffix: string) {
  return `C-${bayId}-${suffix}`;
}

/** ترحيل JSON قديم كان يخزّن slots مباشرة على الباكية */
function migrateBay(b: Record<string, unknown>): WarehouseBay {
  const id = String(b.id ?? "");
  const name = String(b.name ?? "");
  const columnCode = b.columnCode as string | undefined;
  const bayKind: BayKind = b.bayKind === "side" ? "side" : "bay";
  if (bayKind === "side") {
    return { id, name, columnCode, bayKind: "side", columns: [] };
  }
  const rawCols = b.columns as WarehouseColumn[] | undefined;
  if (Array.isArray(rawCols) && rawCols.length > 0) {
    return {
      id,
      name,
      columnCode,
      bayKind: "bay",
      columns: rawCols.map((c) => ({
        id: String(c.id || colId(id, String(Math.random()).slice(2, 8))),
        name: String(c.name || DEFAULT_COLUMN_NAME).trim() || DEFAULT_COLUMN_NAME,
        slots: Array.isArray(c.slots) ? c.slots : [],
      })),
    };
  }
  const legacySlots = (b.slots as WarehouseSlot[] | undefined) ?? [];
  return {
    id,
    name,
    columnCode,
    bayKind: "bay",
    columns: [{ id: colId(id, "1"), name: DEFAULT_COLUMN_NAME, slots: legacySlots }],
  };
}

function migrateWarehouse(w: Record<string, unknown>): Warehouse {
  const rawYear = Number(w.year);
  const year = Number.isFinite(rawYear) && rawYear >= 2000 ? rawYear : new Date().getFullYear();
  const fallbackCode = String(w.id ?? "").toUpperCase();
  const rooms = (w.rooms as Record<string, unknown>[] | undefined) ?? [];
  return {
    ...(w as unknown as Warehouse),
    code: String(w.code ?? fallbackCode ?? "MK000").toUpperCase(),
    year,
    rooms: rooms.map((r) => ({
      ...(r as unknown as WarehouseRoom),
      bays: ((r.bays as Record<string, unknown>[]) ?? []).map(migrateBay),
    })),
  };
}

export const initialWarehouses: Warehouse[] = [
  {
    id: "WH-001",
    code: "MK126",
    year: 2026,
    name: "مخزن المحل الرئيسي",
    managerName: "محمود حسن إبراهيم",
    location: "القاهرة - وسط البلد",
    type: "عادي",
    capacity: 500,
    used: 320,
    isActive: true,
    branchId: "BR-001",
    notes: "المخزن الرئيسي للبيع المباشر",
    rooms: [
      {
        id: "R-001",
        name: "غرفة الاسكوترات",
        bays: [
          {
            id: "B-001",
            name: "باكية A",
            columns: [
              {
                id: "C-B-001-1",
                name: DEFAULT_COLUMN_NAME,
                slots: [
                  { id: "S-001", name: "A-01", type: "letter" },
                  { id: "S-002", name: "A-02", type: "letter" },
                  { id: "S-003", name: "A-03", type: "letter" },
                ],
              },
            ],
          },
          {
            id: "B-002",
            name: "باكية B",
            columns: [
              {
                id: "C-B-002-1",
                name: DEFAULT_COLUMN_NAME,
                slots: [
                  { id: "S-004", name: "B-01", type: "letter" },
                  { id: "S-005", name: "B-02", type: "letter" },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "R-002",
        name: "غرفة الدراجات",
        bays: [
          {
            id: "B-003",
            name: "باكية 1",
            columns: [
              {
                id: "C-B-003-1",
                name: DEFAULT_COLUMN_NAME,
                slots: [
                  { id: "S-006", name: "1-01", type: "number" },
                  { id: "S-007", name: "1-02", type: "number" },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "R-003",
        name: "غرفة قطع الغيار",
        bays: [
          {
            id: "B-004",
            name: "رف C",
            columns: [
              {
                id: "C-B-004-1",
                name: DEFAULT_COLUMN_NAME,
                slots: [
                  { id: "S-008", name: "C-01", type: "letter" },
                  { id: "S-009", name: "C-02", type: "letter" },
                  { id: "S-010", name: "C-03", type: "letter" },
                  { id: "S-011", name: "C-04", type: "letter" },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "WH-002",
    code: "MK226",
    year: 2026,
    name: "مخزن المكتب",
    managerName: "خالد إبراهيم",
    location: "القاهرة - مدينة نصر",
    type: "عادي",
    capacity: 300,
    used: 180,
    isActive: true,
    branchId: "BR-001",
    notes: "مخزن إداري وتوزيع",
    rooms: [
      {
        id: "R-004",
        name: "غرفة التخزين الرئيسية",
        bays: [
          {
            id: "B-005",
            name: "باكية D",
            columns: [
              {
                id: "C-B-005-1",
                name: DEFAULT_COLUMN_NAME,
                slots: [
                  { id: "S-012", name: "D-01", type: "letter" },
                  { id: "S-013", name: "D-02", type: "letter" },
                ],
              },
            ],
          },
          {
            id: "B-006",
            name: "باكية E",
            columns: [
              {
                id: "C-B-006-1",
                name: DEFAULT_COLUMN_NAME,
                slots: [
                  { id: "S-014", name: "E-01", type: "letter" },
                  { id: "S-015", name: "E-02", type: "letter" },
                  { id: "S-016", name: "E-03", type: "letter" },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "R-005",
        name: "غرفة التجميع",
        bays: [
          {
            id: "B-007",
            name: "منطقة التجميع 1",
            columns: [
              {
                id: "C-B-007-1",
                name: DEFAULT_COLUMN_NAME,
                slots: [
                  { id: "S-017", name: "TJ-01", type: "letter" },
                  { id: "S-018", name: "TJ-02", type: "letter" },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "WH-003",
    code: "MK326",
    year: 2026,
    name: "مخزن الفرع - الإسكندرية",
    managerName: "مسؤول الفرع",
    location: "الإسكندرية - المنتزه",
    type: "عادي",
    capacity: 200,
    used: 85,
    isActive: true,
    branchId: "BR-002",
    notes: "فرع الإسكندرية",
    rooms: [
      {
        id: "R-006",
        name: "غرفة العرض والتخزين",
        bays: [
          {
            id: "B-008",
            name: "باكية 1",
            columns: [
              {
                id: "C-B-008-1",
                name: DEFAULT_COLUMN_NAME,
                slots: [
                  { id: "S-019", name: "1-A", type: "letter" },
                  { id: "S-020", name: "1-B", type: "letter" },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];

/** هيكل المخازن المحفوظ محلياً (مخزن ← غرفة ← باكية ← عمود ← رفوف) */
export function loadWarehouses(): Warehouse[] {
  try {
    const raw = readBusinessRaw(WAREHOUSES_STORAGE_KEY);
    if (!raw) return isSeedDataDisabled() ? [] : initialWarehouses;
    const p = JSON.parse(raw) as Record<string, unknown>[];
    if (!Array.isArray(p)) return isSeedDataDisabled() ? [] : initialWarehouses;
    if (p.length === 0) return [];
    const migrated = p.map((w) => migrateWarehouse(w));
    const out: Warehouse[] = [];
    for (const w of migrated) {
      const needsRegenerate =
        !w.code?.trim() || /^WH-\d+/i.test(w.code) || out.some((x) => x.code === w.code);
      const code = needsRegenerate
        ? generateWarehouseCode(out, w.year || new Date().getFullYear())
        : w.code.toUpperCase();
      out.push({ ...w, code });
    }
    return out;
  } catch {
    return isSeedDataDisabled() ? [] : initialWarehouses;
  }
}

export function saveWarehouses(data: Warehouse[]) {
  if (data.length === 0) {
    const existing = loadWarehouses();
    if (existing.length > 0) {
      return Promise.reject(new Error("رفض حفظ قائمة مخازن فارغة فوق هيكل موجود"));
    }
  }
  if (data.length > 0) markSystemDataActive();
  return writeBusinessRaw(WAREHOUSES_STORAGE_KEY, JSON.stringify(data));
}

export function notifyWarehousesUpdated() {
  window.dispatchEvent(new Event("erp-warehouses-updated"));
}

/** للبضائع القديمة بدون عمود — يُعامل كأنه في العمود الافتراضي */
export function effectiveColumnName(item: { columnName?: string }): string {
  return item.columnName?.trim() || DEFAULT_COLUMN_NAME;
}

/**
 * توليد كود مخزن بالشكل: MK + ترتيب داخل السنة + آخر رقمين من السنة
 * أمثلة 2026: MK126, MK226, MK326 ...
 */
export function generateWarehouseCode(existing: Warehouse[], year: number): string {
  const yy = String(year).slice(-2);
  const used = new Set(
    existing
      .filter((w) => w.year === year)
      .map((w) => (w.code || "").toUpperCase())
      .filter(Boolean)
  );
  let idx = 1;
  while (idx < 1000) {
    const code = `MK${idx}${yy}`;
    if (!used.has(code)) return code;
    idx += 1;
  }
  return `MK999${yy}`;
}
