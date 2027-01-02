import { DEFAULT_COLUMN_NAME, loadWarehouses } from "@/lib/warehouses";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_inventory_v1";

export type InventoryItem = {
  id: string;
  /** كود الصنف داخل المخزن (مثال: MK126-PR001) */
  productCode?: string;
  /** كود المخزن المرتبط بالصنف */
  warehouseCode?: string;
  name: string;
  category: string;
  origin: string;
  warehouseName: string;
  roomName: string;
  bayName: string;
  /** عمود داخل الباكية (قبل الرف) */
  columnName?: string;
  shelfName: string;
  qty: number;
  unit: string;
  /** سعر البيع المحلي لهذا الصنف داخل هذا المخزن/الموقع */
  salePrice?: number;
  /** تاريخ دخول التشغيلة للمخزن */
  receivedAt?: string;
  /** رقم تشغيلة/فاتورة الشراء — يسمح بنفس الكود في مواقع وتواريخ مختلفة */
  lotRef?: string;
  minQty: number;
  status: string;
};

export const DEFAULT_INVENTORY: InventoryItem[] = [
  { id: "MK126-PR001", productCode: "MK126-PR001", warehouseCode: "MK126", name: "محرك كهربائي 5HP", category: "محركات", origin: "الصين", warehouseName: "مخزن المحل الرئيسي", roomName: "غرفة الاسكوترات", bayName: "باكية A", columnName: DEFAULT_COLUMN_NAME, shelfName: "A-01", qty: 150, unit: "قطعة", minQty: 20, status: "in_stock" },
  { id: "MK126-PR002", productCode: "MK126-PR002", warehouseCode: "MK126", name: "سير ناقل حركة", category: "قطع غيار", origin: "تركيا", warehouseName: "مخزن المحل الرئيسي", roomName: "غرفة الدراجات", bayName: "باكية 1", columnName: DEFAULT_COLUMN_NAME, shelfName: "1-01", qty: 8, unit: "دستة", minQty: 10, status: "low_stock" },
  { id: "MK226-PR001", productCode: "MK226-PR001", warehouseCode: "MK226", name: "مضخة مياه صناعية", category: "مضخات", origin: "الهند", warehouseName: "مخزن المكتب", roomName: "غرفة التخزين الرئيسية", bayName: "باكية D", columnName: DEFAULT_COLUMN_NAME, shelfName: "D-01", qty: 0, unit: "قطعة", minQty: 5, status: "out_of_stock" },
  { id: "MK226-PR002", productCode: "MK226-PR002", warehouseCode: "MK226", name: "كابل نحاس 16mm", category: "كابلات", origin: "مصر", warehouseName: "مخزن المكتب", roomName: "غرفة التخزين الرئيسية", bayName: "باكية E", columnName: DEFAULT_COLUMN_NAME, shelfName: "E-02", qty: 500, unit: "متر", minQty: 100, status: "in_stock" },
  { id: "MK326-PR001", productCode: "MK326-PR001", warehouseCode: "MK326", name: "قاطع كهربائي 63A", category: "كهربائيات", origin: "الصين", warehouseName: "مخزن الفرع - الإسكندرية", roomName: "غرفة العرض والتخزين", bayName: "باكية 1", columnName: DEFAULT_COLUMN_NAME, shelfName: "1-A", qty: 45, unit: "كرتونة", minQty: 10, status: "in_stock" },
];

function normalizeRow(r: InventoryItem): InventoryItem {
  const columnName = r.columnName?.trim() || DEFAULT_COLUMN_NAME;
  const productCode = r.productCode?.trim() || r.id;
  return { ...r, columnName, productCode };
}

function isExactDefaultSeedInventory(row: InventoryItem): boolean {
  return DEFAULT_INVENTORY.some((seed) => seed.id === row.id && seed.name === row.name);
}

/** التخزين الفاضي = قائمة فاضية. DEFAULT_INVENTORY للاختبارات فقط */
export function loadInventory(_fallback: InventoryItem[] = []): InventoryItem[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as InventoryItem[];
    if (!Array.isArray(p)) return [];
    const withoutSeed = p.filter((row) => !isExactDefaultSeedInventory(row));
    const whCodeByName = new Map(loadWarehouses().map((w) => [w.name, w.code]));
    const seqByWh = new Map<string, number>();
    return withoutSeed.map((row) => {
      const n = normalizeRow(row);
      const whCode =
        n.warehouseCode?.trim().toUpperCase() || whCodeByName.get(n.warehouseName) || "MK000";
      const legacy =
        !n.productCode ||
        /^ITM-\d+/i.test(n.productCode) ||
        n.productCode.trim().toUpperCase() === n.id.trim().toUpperCase();
      if (!legacy) {
        return { ...n, warehouseCode: whCode, productCode: n.productCode.trim().toUpperCase() };
      }
      const next = (seqByWh.get(whCode) || 0) + 1;
      seqByWh.set(whCode, next);
      const productCode = `${whCode}-PR${String(next).padStart(3, "0")}`;
      return { ...n, warehouseCode: whCode, productCode, id: productCode };
    });
  } catch {
    return [];
  }
}

export function saveInventory(data: InventoryItem[]) {
  if (data.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(data));
}

/**
 * توليد كود صنف فريد داخل مخزن: <warehouseCode>-PR###
 */
export function generateInventoryProductCode(
  rows: InventoryItem[],
  warehouseCode: string
): string {
  const upperWh = warehouseCode.trim().toUpperCase();
  const used = new Set(
    rows
      .filter((r) => (r.warehouseCode || "").toUpperCase() === upperWh)
      .map((r) => (r.productCode || "").toUpperCase())
  );
  let i = 1;
  while (i < 1000) {
    const candidate = `${upperWh}-PR${String(i).padStart(3, "0")}`;
    if (!used.has(candidate)) return candidate;
    i += 1;
  }
  return `${upperWh}-PR999`;
}
