import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { loadInventory } from "@/lib/inventoryStorage";
import { isUnplacedLocation } from "@/lib/placementLocation";
import { productDeleteBlockers } from "@/lib/referenceGuards";
import { addTombstoneIds, isIdTombstoned, stampChangedArrayItems, unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import { peekCommitted, putCommitted } from "@/lib/erpCommittedCache";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_product_catalog_v1";
const LAST_GOOD_KEY = "erp_product_catalog_last_good_v1";

export type AssemblyLine = { sku: string; name: string; qty: number; color?: string; productId?: string };

/** ربط منتج بمورد + كود المورد الخاص */
export type ProductSupplierLink = {
  supplierId: string;
  supplierName?: string;
  /** كود المورد (مثل et123) */
  codePrefix: string;
  /** كود المنتج الكامل لهذا المورد (مثل et1230001) */
  productCode?: string;
  /** اسم الصنف عند المورد (قد يختلف عن اسم المنتج داخلياً) */
  supplierProductName?: string;
  /** بلد المنشأ لهذا المورد — اختياري */
  originCountry?: string;
  /** هل هو المورد الرئيسي لأكواد المنتج؟ */
  primary?: boolean;
  /** بيانات للمنتج مع هذا المورد */
  notes?: string;
  /** وحدات المورد المرتبطة بهذا المنتج (من صفحة الوحدات) */
  unitIds?: string[];
};

export const BARCODE_TYPE_OPTIONS = [
  { value: "code128", label: "Code 128 (C128)" },
  { value: "code39", label: "Code 39 (C39)" },
  { value: "ean13", label: "EAN-13" },
  { value: "ean8", label: "EAN-8" },
  { value: "upca", label: "UPC-A" },
  { value: "upce", label: "UPC-E" },
] as const;

/** وحدات البيع المتاحة لهذا المنتج (مخصّصة للمنتج فقط) */
export type SaleUnitInner = {
  unitName: string;
  qty: number;
};

export type ProductSaleUnit = {
  unitName: string;
  piecesPerUnit: number;
  /** وحدات داخل الطقم/الوحدة: 2 كرتونة + 1 جوز … */
  innerUnits?: SaleUnitInner[];
  /** سم */
  length?: number;
  /** سم */
  width?: number;
  /** سم */
  height?: number;
  /** سم³ */
  volume?: number;
};

/** الوحدة الأساسية على بطاقة المنتج */
export type ProductPackKind = "piece" | "pair" | "set";

export const PACK_KIND_UNIT: Record<ProductPackKind, string> = {
  piece: "قطعة",
  pair: "جوز",
  set: "طقم",
};

/** معرف نوع الجانب — الافتراضي left_right / front_back أو نوع مضاف من الفورم */
export type ProductSideKind = string;

export type ProductSideStock = {
  /** الجانب الأول (يمين أو أمامي أو ما يسمّيه المستخدم) */
  a: number;
  /** الجانب الثاني */
  b: number;
};

export type ProductSideKey = "a" | "b" | "pair";

export { sideLabels, sideKeyLabel } from "@/lib/sideKindsStorage";

/** سعر مسمّى (شراء أو بيع) مع نوع / لون / وصف */
export type NamedPrice = {
  id: string;
  /** التسمية / النوع (جملة، تجزئة، لون أحمر…) */
  label: string;
  amount: number;
  isDefault?: boolean;
  /** نوع السعر أو الفئة */
  priceType?: string;
  /** اللون */
  color?: string;
  /** وصف إضافي لهذا السعر */
  description?: string;
};

export function newNamedPriceId(): string {
  return `NP-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** يضمن افتراضياً واحداً فقط؛ إن لم يوجد يُعيَّن الأول */
export function ensureSingleDefaultNamedPrices(
  list: NamedPrice[] | undefined | null
): NamedPrice[] {
  const rows = (Array.isArray(list) ? list : []).map((r) => ({
    id: r.id || newNamedPriceId(),
    label: String(r.label ?? ""),
    amount: Math.max(0, Number(r.amount) || 0),
    isDefault: !!r.isDefault,
    priceType: r.priceType?.trim() || undefined,
    color: r.color?.trim() || undefined,
    description: r.description?.trim() || undefined,
  }));
  if (!rows.length) return [];
  const defaultIdx = rows.findIndex((r) => r.isDefault);
  return rows.map((r, i) => ({
    ...r,
    isDefault: defaultIdx >= 0 ? i === defaultIdx : i === 0,
  }));
}

export function namedPriceDisplayLabel(r: NamedPrice): string {
  const parts = [r.label, r.priceType, r.color].filter((x) => String(x || "").trim());
  const base = parts.join(" · ") || "سعر";
  return r.description?.trim() ? `${base} — ${r.description.trim()}` : base;
}

/** مثل السابق لكن يحذف الصفوف الفارغة أيضاً — يُستخدم عند الحفظ لا أثناء التحرير */
export function normalizeNamedPrices(list: NamedPrice[] | undefined | null): NamedPrice[] {
  const kept = (Array.isArray(list) ? list : []).filter(
    (r) => String(r?.label ?? "").trim() || (Number(r?.amount) || 0) > 0
  );
  return ensureSingleDefaultNamedPrices(kept).map((r) => ({ ...r, label: r.label.trim() }));
}

/** يملأ قائمة أسعار افتراضية فقط لو القائمة فاضية — لا يمسح الموجود */
export function seedNamedPricesIfEmpty(
  existing: NamedPrice[] | undefined | null,
  amount: number,
  label = "افتراضي",
): NamedPrice[] {
  if (existing && existing.length) return existing;
  return normalizeNamedPrices([
    {
      id: newNamedPriceId(),
      label,
      amount: Math.max(0, Number(amount) || 0),
      isDefault: true,
    },
  ]);
}

/** تفعيل/إيقاف مالتي على المنتج من غير مسح قوائم الأسعار أو الألوان */
export function withProductMultiPrices(p: CatalogProduct, on: boolean): CatalogProduct {
  if (!on) {
    return {
      ...p,
      productType: p.productType === "combo" ? "combo" : "single",
      multiSalePrices: false,
      multiPurchasePrices: false,
    };
  }
  const next: CatalogProduct = {
    ...p,
    productType: p.productType === "combo" ? "combo" : "variant",
    multiSalePrices: true,
    multiPurchasePrices: true,
    salePrices: seedNamedPricesIfEmpty(p.salePrices, Number(p.defaultSalePrice || p.priceRetail) || 0),
    purchasePrices: seedNamedPricesIfEmpty(
      p.purchasePrices,
      Number(p.defaultPurchasePrice || p.lastPurchasePrice) || 0,
    ),
  };
  if (next.multiColor && (next.colorVariants?.length || 0) > 0) {
    next.colorVariants = next.colorVariants!.map((c) => ({
      ...c,
      multiSalePrices: true,
      multiPurchasePrices: true,
      salePrices: seedNamedPricesIfEmpty(c.salePrices, Number(c.defaultSalePrice) || 0),
      purchasePrices: seedNamedPricesIfEmpty(c.purchasePrices, Number(c.defaultPurchasePrice) || 0),
    }));
  }
  return next;
}

export function setDefaultNamedPrice(list: NamedPrice[], id: string): NamedPrice[] {
  const rows = ensureSingleDefaultNamedPrices(list);
  if (!rows.some((r) => r.id === id)) return rows;
  return rows.map((r) => ({ ...r, isDefault: r.id === id }));
}

export function getDefaultNamedPrice(list: NamedPrice[] | undefined | null): NamedPrice | undefined {
  const rows = ensureSingleDefaultNamedPrices(list);
  return rows.find((r) => r.isDefault) || rows[0];
}

export function getDefaultPurchaseAmount(p: Pick<
  CatalogProduct,
  "multiPurchasePrices" | "purchasePrices" | "defaultPurchasePrice" | "lastPurchasePrice"
>): number {
  if (p.multiPurchasePrices && p.purchasePrices?.length) {
    return getDefaultNamedPrice(p.purchasePrices)?.amount || 0;
  }
  return Number(p.defaultPurchasePrice || p.lastPurchasePrice || 0) || 0;
}

export function getDefaultSaleAmount(p: Pick<
  CatalogProduct,
  "multiSalePrices" | "salePrices" | "defaultSalePrice" | "priceRetail"
>): number {
  if (p.multiSalePrices && p.salePrices?.length) {
    return getDefaultNamedPrice(p.salePrices)?.amount || 0;
  }
  return Number(p.defaultSalePrice || p.priceRetail || 0) || 0;
}

/** يزامن الحقول الفردية مع القوائم (بعد تحرير القوائم) */
export function syncScalarPricesFromLists(p: CatalogProduct): CatalogProduct {
  const next = { ...p };
  if (next.multiPurchasePrices && next.purchasePrices?.length) {
    next.purchasePrices = ensureSingleDefaultNamedPrices(next.purchasePrices);
    const d = getDefaultNamedPrice(next.purchasePrices);
    if (d) {
      next.defaultPurchasePrice = d.amount;
      next.lastPurchasePrice = d.amount;
    }
  }
  if (next.multiSalePrices && next.salePrices?.length) {
    next.salePrices = ensureSingleDefaultNamedPrices(next.salePrices);
    const d = getDefaultNamedPrice(next.salePrices);
    if (d) {
      next.defaultSalePrice = d.amount;
      next.priceRetail = d.amount;
    }
  }
  return next;
}

/** كمية المنتج داخل فرع مخزن (قد يُحدد مخزن أو أكثر داخل الفرع) */
export type ProductBranchStock = {
  branchId: string;
  qty: number;
  /** مخزن داخل الفرع — إن لم يُحدد يُستخدم أول مخزن للفرع */
  warehouseId?: string;
  warehouseName?: string;
  /** مخازن متعددة داخل نفس الفرع */
  warehouseIds?: string[];
};

export function resolveStockWarehouseIds(s: ProductBranchStock): string[] {
  const ids = [...(s.warehouseIds || [])];
  if (s.warehouseId && !ids.includes(s.warehouseId)) ids.unshift(s.warehouseId);
  return [...new Set(ids.filter(Boolean))];
}

export function branchStockRowKey(s: Pick<ProductBranchStock, "branchId" | "warehouseId">): string {
  return `${s.branchId}::${s.warehouseId || "_"}`;
}

export function isBranchStockSelected(rows: ProductBranchStock[] | undefined, branchId: string): boolean {
  return (rows || []).some((s) => s.branchId === branchId);
}

export function isWarehouseStockSelected(rows: ProductBranchStock[] | undefined, warehouseId: string): boolean {
  return (rows || []).some((s) => resolveStockWarehouseIds(s).includes(warehouseId));
}

export function toggleBranchStockBranch(
  rows: ProductBranchStock[] | undefined,
  branchId: string,
  checked: boolean,
): ProductBranchStock[] {
  const cur = [...(rows || [])];
  if (!checked) return cur.filter((s) => s.branchId !== branchId);
  if (cur.some((s) => s.branchId === branchId)) return cur;
  return [...cur, { branchId, qty: 0 }];
}

export function toggleBranchStockWarehouse(
  rows: ProductBranchStock[] | undefined,
  branchId: string,
  warehouse: { id: string; name: string },
  checked: boolean,
): ProductBranchStock[] {
  const cur = [...(rows || [])];
  const matches = (s: ProductBranchStock) =>
    s.branchId === branchId && resolveStockWarehouseIds(s).includes(warehouse.id);
  if (!checked) {
    const next = cur.filter((s) => !matches(s));
    if (cur.some((s) => s.branchId === branchId) && !next.some((s) => s.branchId === branchId)) {
      return [...next, { branchId, qty: 0 }];
    }
    return next;
  }
  if (cur.some(matches)) return cur;
  const emptyIdx = cur.findIndex(
    (s) => s.branchId === branchId && resolveStockWarehouseIds(s).length === 0,
  );
  const attached: ProductBranchStock = {
    branchId,
    qty: emptyIdx >= 0 ? cur[emptyIdx].qty : 0,
    warehouseId: warehouse.id,
    warehouseName: warehouse.name,
    warehouseIds: [warehouse.id],
  };
  if (emptyIdx >= 0) {
    const next = [...cur];
    next[emptyIdx] = attached;
    return next;
  }
  return [...cur, attached];
}

export function setBranchStockQty(
  rows: ProductBranchStock[] | undefined,
  match: { branchId: string; warehouseId?: string },
  qty: number,
): ProductBranchStock[] {
  const nextQty = Math.max(0, Number(qty) || 0);
  return (rows || []).map((s) => {
    if (s.branchId !== match.branchId) return s;
    if (match.warehouseId && !resolveStockWarehouseIds(s).includes(match.warehouseId) && s.warehouseId !== match.warehouseId) {
      return s;
    }
    if (!match.warehouseId && resolveStockWarehouseIds(s).length) return s;
    return { ...s, qty: nextQty };
  });
}

export type CatalogProduct = {
  id: string;
  nameAr: string;
  nameEn?: string;
  sku?: string;
  warehouseSku?: string;
  /** معرّف المورد الرئيسي (توافق قديم) */
  supplierId?: string;
  /** أكواد الموردين (توافق قديم — يُشتق من supplierLinks) */
  supplierCodes: string[];
  /** موردون متعددون للمنتج */
  supplierLinks?: ProductSupplierLink[];
  barcodes: string[];
  barcodeType?: string;
  /** اسم العلامة (توافق / عرض سريع) */
  brand?: string;
  /** معرّف العلامة التجارية */
  brandId?: string;
  /** مسار التفريعات: نوع ← موديل ← سلسلة … */
  brandNodeIds?: string[];
  /** مسار نصي كامل للبحث والعرض */
  brandPath?: string;
  /** علامات متعددة لنفس المنتج / المورد */
  brandLinks?: {
    brandId?: string;
    brandNodeIds?: string[];
    brand?: string;
    brandPath?: string;
  }[];
  originCountry?: string;
  unitPiece: string;
  /** معرّف الوحدة من جدول الوحدات */
  unitId?: string;
  /** عدد القطع الأساسية في وحدة البيع المختارة (يُؤخذ تلقائياً من تعريف الوحدة) */
  piecesPerUnit?: number;
  /** وحدات متعددة يمكن البيع بها — مخصّصة لهذا المنتج فقط */
  saleUnits?: ProductSaleUnit[];
  /** قطعة | جوز | طقم */
  packKind?: ProductPackKind;
  /** الجوز/الطقم ينباع كامل أو بالقطعة */
  allowSplitSale?: boolean;
  /** عدد القطع في الطقم */
  setPieces?: number;
  /**
   * بيع بالجوانب: يمين/شمال أو أمامي/خلفي.
   * عند البيع فردي يُخصم جانب ويبقى الجانب الآخر ظاهراً في الرصيد.
   */
  sideKind?: ProductSideKind;
  /** الوحدة التي يُباع بها هذا الجانب (من وحدات المنتج) */
  sideUnit?: string;
  /** رصيد الجوانب (a / b) */
  sideStock?: ProductSideStock;
  /** @deprecated استخدم الوحدة + piecesPerUnit */
  unitInnerQty?: number;
  unitInner?: string;
  /** @deprecated */
  unitCartonQty?: number;
  unitCarton?: string;
  preferredUnit?: string;
  /** الوحدة ذات الصلة */
  relatedUnit?: string;
  minQtyAlert?: number;
  imageUrl?: string;
  /** صورة المنتج 2 */
  imageUrl2?: string;
  pdfUrl?: string;
  description?: string;
  /** بيان المنتج */
  statement?: string;
  specs?: string;
  /** وزن المنتج */
  weight?: string;
  categoryId?: string;
  categoryPath?: string;
  subCategory?: string;
  subCategory2?: string;
  /** @deprecated نص حر — استخدم branchIds */
  activityBranches?: string;
  /** فروع المخزن التي يتوفر فيها المنتج (تعدد) */
  branchIds?: string[];
  /**
   * كميات افتتاحية/توزيع حسب فرع المخزن.
   * عند الحفظ تُرحَّل للمخزون في مخزن (أو أكثر) داخل كل فرع.
   */
  branchStocks?: ProductBranchStock[];
  saleMode: "final" | "assembly";
  assemblyLines?: AssemblyLine[];
  /** مكوّنات الكومبو (من منتجات الكتالوج) */
  comboLines?: AssemblyLine[];
  showInSales: boolean;
  notForSale?: boolean;
  /** @deprecated */
  taxApplied?: boolean;
  /** @deprecated */
  salesTaxType?: string;
  productType?: "single" | "variant" | "combo";
  marginPct?: number;
  defaultSalePrice?: number;
  /** آخر سعر شراء من المورد (للعرض فقط كتاريخ/مرجع) */
  lastPurchasePrice?: number;
  lastPurchaseDate?: string;
  /** @deprecated استخدم lastPurchasePrice */
  defaultPurchasePrice?: number;
  /** @deprecated */
  priceTaxInclusive?: boolean;
  /** تفاصيل الكرتونة (للتصدير والشحن) */
  cartonDetails?: string;
  /** حجم الشحن بالمتر المكعب */
  cbm?: number;
  priceWholesale?: number;
  priceHalfWholesale?: number;
  priceQuarterWholesale?: number;
  priceWorkshops?: number;
  priceRetail?: number;
  /** أسعار البيع حسب المجموعة البيعية (مفتاح = id المجموعة) */
  tierPrices?: Record<string, number>;
  /** أسعار الشراء حسب المجموعة البيعية (مفتاح = id المجموعة) */
  tierPurchasePrices?: Record<string, number>;
  /** تفعيل قائمة أسعار شراء متعددة */
  multiPurchasePrices?: boolean;
  /** تفعيل قائمة أسعار بيع متعددة */
  multiSalePrices?: boolean;
  /** أسعار شراء مسماة (مع افتراضي واحد) */
  purchasePrices?: NamedPrice[];
  /** أسعار بيع مسماة (مع افتراضي واحد) — بجانب مجموعات الأسعار */
  salePrices?: NamedPrice[];
  openingQty?: number;
  openingUnitCost?: number;
  openingDate?: string;
  openingNote?: string;
  stockByWarehouse?: Record<string, { qty: number; salePrice?: number; bayName?: string }>;
  /**
   * on_hand: كمية فعلية تُسجَّل في المخزن بدون فاتورة شراء.
   * via_purchase: بدون كمية؛ الزيادة لاحقاً بفاتورة شراء.
   */
  stockEntryMode?: "on_hand" | "via_purchase";
  /** يحتاج تسكين في المخزن */
  pendingPlacement?: boolean;
  /** ختم مزامنة — يمنع شواهد الحذف القديمة من مسح المنتج */
  updatedAtMs?: number;

  // ===== بيانات الشحن والتحميل (تحسين تحميل الحاويات) =====
  /** طول عبوة الشحن بالمليمتر */
  packLengthMm?: number;
  /** عرض عبوة الشحن بالمليمتر */
  packWidthMm?: number;
  /** ارتفاع عبوة الشحن بالمليمتر */
  packHeightMm?: number;
  /** وزن العبوة بالكيلوجرام */
  packWeightKg?: number;
  /** عدد القطع في العبوة/الكرتونة */
  piecesPerCarton?: number;
  /** قابل للتكديس (وضع منتجات فوقه) */
  stackable?: boolean;
  /** أقصى ارتفاع تكديس بالمليمتر */
  maxStackHeightMm?: number;
  /** أقصى وزن مسموح فوق العبوة بالكيلوجرام */
  maxWeightAboveKg?: number;
  /** قابل للكسر */
  fragile?: boolean;
  /** يجب أن يبقى رأسياً */
  keepUpright?: boolean;
  /** مسموح بالدوران */
  rotationAllowed?: boolean;
  /** اتجاهات مسموح بها صريحة (LWH, LHW, WLH, WHL, HLW, HWL) */
  allowedOrientations?: string[];
  /** مصدر القياس */
  measurementSource?: ProductMeasurementSource;
  /** نسبة الثقة في القياس 0-100 */
  measurementConfidence?: number;
  /** هامش الخطأ بالمليمتر */
  measurementErrorMm?: number;
  /** رابط ملف ثلاثي الأبعاد للمنتج */
  model3dUrl?: string;
  /** لون المنتج */
  color?: string;
  /** المنتج له أكثر من لون، ولكل لون أسعاره وبياناته */
  multiColor?: boolean;
  colorVariants?: ProductColorVariant[];
};

export function resolvePackKind(
  p: Pick<CatalogProduct, "packKind" | "unitPiece" | "preferredUnit" | "saleUnits" | "sideKind">,
): ProductPackKind {
  if (p.packKind === "piece" || p.packKind === "pair" || p.packKind === "set") return p.packKind;
  const name = String(p.preferredUnit || p.unitPiece || "").trim();
  if (name === "جوز") return "pair";
  if (name === "طقم") return "set";
  const units = p.saleUnits || [];
  if (units.some((u) => u.unitName === "طقم")) return "set";
  if (units.some((u) => u.unitName === "جوز") || p.sideKind) return "pair";
  return "piece";
}

function copyUnitDims(
  from: ProductSaleUnit | undefined,
  unitName: string,
  piecesPerUnit: number,
  innerUnits?: SaleUnitInner[],
): ProductSaleUnit {
  const inners = innerUnits ?? from?.innerUnits;
  return {
    unitName,
    piecesPerUnit,
    innerUnits: inners?.length ? inners : undefined,
    length: from?.length,
    width: from?.width,
    height: from?.height,
    volume: from?.volume,
  };
}

export function setInnerUnitsOf(p: CatalogProduct): SaleUnitInner[] {
  return normalizeSaleInners(resolveSaleUnits(p).find((u) => u.unitName === "طقم")?.innerUnits);
}

export function normalizeSaleInners(list: SaleUnitInner[] | undefined | null): SaleUnitInner[] {
  const byName = new Map<string, number>();
  for (const row of Array.isArray(list) ? list : []) {
    const unitName = String(row.unitName || "").trim();
    const qty = Math.max(0, Number(row.qty) || 0);
    if (!unitName || qty <= 0) continue;
    byName.set(unitName, (byName.get(unitName) || 0) + qty);
  }
  return [...byName.entries()].map(([unitName, qty]) => ({ unitName, qty }));
}

function defaultPiecesForUnitName(name: string): number {
  if (name === "قطعة") return 1;
  if (name === "جوز") return 2;
  if (/^(نص|نصف)\s*دستة$/.test(name)) return 6;
  if (name === "دستة") return 12;
  if (name === "أروسة" || name === "عروسة") return 6;
  return 1;
}

export function computeSaleUnitPieces(
  unit: ProductSaleUnit,
  all: ProductSaleUnit[],
  seen: Set<string> = new Set(),
): number {
  if (seen.has(unit.unitName)) return Math.max(1, unit.piecesPerUnit || 1);
  seen.add(unit.unitName);
  const inners = normalizeSaleInners(unit.innerUnits);
  if (!inners.length) return Math.max(1, unit.piecesPerUnit || 1);
  let total = 0;
  for (const inner of inners) {
    const child = all.find((u) => u.unitName === inner.unitName);
    const childPieces = child
      ? computeSaleUnitPieces(child, all, new Set(seen))
      : defaultPiecesForUnitName(inner.unitName);
    total += Math.max(1, inner.qty) * Math.max(1, childPieces);
  }
  return Math.max(1, total);
}

function ensureUnitsForInners(units: ProductSaleUnit[], inners: SaleUnitInner[]): ProductSaleUnit[] {
  const next = [...units];
  for (const inner of inners) {
    if (next.some((u) => u.unitName === inner.unitName)) continue;
    next.push({ unitName: inner.unitName, piecesPerUnit: defaultPiecesForUnitName(inner.unitName) });
  }
  return next;
}

/** يضبط وحدات البيع حسب قطعة / جوز / طقم، مع تجزئة اختيارية */
export function applyPackKindToProduct(
  p: CatalogProduct,
  kind: ProductPackKind,
  extras?: { allowSplit?: boolean; setPieces?: number; setInners?: SaleUnitInner[] },
): CatalogProduct {
  const allowSplit = kind === "piece" ? false : extras?.allowSplit ?? p.allowSplitSale !== false;
  const current = resolveSaleUnits(p);
  const packName = PACK_KIND_UNIT[kind];
  const packFrom = current.find((u) => u.unitName === packName);
  const pieceFrom = current.find((u) => u.unitName === "قطعة");
  const setInners =
    kind === "set" ? normalizeSaleInners(extras?.setInners ?? packFrom?.innerUnits) : [];
  const extra = current.filter((u) => {
    if (u.unitName === packName) return false;
    if (u.unitName === "قطعة" && (kind === "piece" || !allowSplit)) return false;
    if (kind === "pair" && u.unitName === "جوز") return false;
    if (kind === "set" && u.unitName === "طقم") return false;
    return true;
  });
  let pool = ensureUnitsForInners(extra, setInners);
  const setPiecesFallback = Math.max(2, Math.round(Number(extras?.setPieces ?? p.setPieces) || 3));
  const packPieces =
    kind === "piece"
      ? 1
      : kind === "pair"
        ? 2
        : setInners.length
          ? computeSaleUnitPieces(
              { unitName: "طقم", piecesPerUnit: setPiecesFallback, innerUnits: setInners },
              [{ unitName: "طقم", piecesPerUnit: 1, innerUnits: setInners }, ...pool],
            )
          : setPiecesFallback;
  const saleUnits: ProductSaleUnit[] = [
    copyUnitDims(packFrom, packName, packPieces, kind === "set" ? setInners : undefined),
  ];
  if (kind !== "piece" && allowSplit) {
    if (!saleUnits.some((u) => u.unitName === "قطعة") && !pool.some((u) => u.unitName === "قطعة")) {
      saleUnits.push(copyUnitDims(pieceFrom, "قطعة", 1));
    }
  }
  saleUnits.push(...pool.filter((u) => !saleUnits.some((x) => x.unitName === u.unitName)));
  const next: CatalogProduct = {
    ...p,
    packKind: kind,
    allowSplitSale: kind === "piece" ? undefined : allowSplit,
    setPieces: kind === "set" ? packPieces : undefined,
    saleUnits,
    preferredUnit: packName,
    unitPiece: packName,
    piecesPerUnit: packPieces,
  };
  if (kind !== "pair") {
    next.sideKind = undefined;
    next.sideStock = undefined;
    next.sideUnit = undefined;
  }
  return next;
}

export function resolveStockEntryMode(
  p: Pick<CatalogProduct, "stockEntryMode" | "openingQty" | "branchStocks"> | null | undefined,
): "on_hand" | "via_purchase" {
  if (p?.stockEntryMode === "on_hand" || p?.stockEntryMode === "via_purchase") return p.stockEntryMode;
  if ((Number(p?.openingQty) || 0) > 0 || (p?.branchStocks || []).some((s) => (s.qty || 0) > 0)) {
    return "on_hand";
  }
  return "via_purchase";
}

/** لون مستقل داخل المنتج: بياناته وأسعاره */
export type ProductColorVariant = {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  imageUrl?: string;
  statement?: string;
  description?: string;
  weight?: string;
  openingQty?: number;
  defaultSalePrice?: number;
  defaultPurchasePrice?: number;
  multiSalePrices?: boolean;
  multiPurchasePrices?: boolean;
  salePrices?: NamedPrice[];
  purchasePrices?: NamedPrice[];
  tierPrices?: Record<string, number>;
  tierPurchasePrices?: Record<string, number>;
};

export function newProductColorId(): string {
  return `CLR-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

export function emptyProductColor(partial?: Partial<ProductColorVariant>): ProductColorVariant {
  return { id: newProductColorId(), name: "", ...partial };
}

export function normalizeColorVariants(list: ProductColorVariant[] | undefined | null): ProductColorVariant[] {
  return (Array.isArray(list) ? list : [])
    .map((row) => ({
      ...row,
      id: row.id || newProductColorId(),
      name: String(row.name || "").trim(),
      sku: row.sku?.trim() || undefined,
      barcode: row.barcode?.replace(/\D/g, "") || undefined,
      imageUrl: row.imageUrl?.trim() || undefined,
      statement: row.statement?.trim() || undefined,
      description: row.description?.trim() || undefined,
      weight: row.weight?.trim() || undefined,
      openingQty: row.openingQty != null ? Math.max(0, Number(row.openingQty) || 0) : undefined,
      defaultSalePrice: row.defaultSalePrice != null ? Math.max(0, Number(row.defaultSalePrice) || 0) : undefined,
      defaultPurchasePrice:
        row.defaultPurchasePrice != null ? Math.max(0, Number(row.defaultPurchasePrice) || 0) : undefined,
      salePrices: row.multiSalePrices ? normalizeNamedPrices(row.salePrices) : row.salePrices,
      purchasePrices: row.multiPurchasePrices ? normalizeNamedPrices(row.purchasePrices) : row.purchasePrices,
    }))
    .filter((row) => row.name);
}

/** سعر بيع اللون: قائمة مسماة ثم مجموعة الأسعار ثم السعر الافتراضي */
export function colorSaleAmount(color: ProductColorVariant, saleType: string, groupId?: string): number {
  if (color.multiSalePrices && color.salePrices?.length) {
    const rows = normalizeNamedPrices(color.salePrices);
    const byLabel = rows.find((r) => r.label.trim() === (saleType || "").trim() && r.amount > 0);
    if (byLabel) return byLabel.amount;
    const def = getDefaultNamedPrice(rows);
    if (def && def.amount > 0) return def.amount;
  }
  if (groupId) {
    const tier = color.tierPrices?.[groupId];
    if (typeof tier === "number" && tier > 0) return tier;
  }
  return Number(color.defaultSalePrice) || 0;
}

export function colorPurchaseAmount(color: ProductColorVariant, groupId?: string): number {
  if (color.multiPurchasePrices && color.purchasePrices?.length) {
    const def = getDefaultNamedPrice(normalizeNamedPrices(color.purchasePrices));
    if (def && def.amount > 0) return def.amount;
  }
  if (groupId) {
    const tier = color.tierPurchasePrices?.[groupId];
    if (typeof tier === "number" && tier > 0) return tier;
  }
  return Number(color.defaultPurchasePrice) || 0;
}

/** مصدر قياس أبعاد المنتج */
export type ProductMeasurementSource =
  | "manual"
  | "supplier"
  | "cad"
  | "ai_image"
  | "ai_video"
  | "scan_3d"
  | "estimated_cbm";

export const MEASUREMENT_SOURCE_LABEL: Record<ProductMeasurementSource, string> = {
  manual: "إدخال يدوي",
  supplier: "بيانات المورد",
  cad: "ملف CAD / 3D",
  ai_image: "قياس بالصورة",
  ai_video: "قياس بالفيديو",
  scan_3d: "مسح ثلاثي الأبعاد",
  estimated_cbm: "تقديري من CBM",
};

export const ORIENTATION_CODES = ["LWH", "LHW", "WLH", "WHL", "HLW", "HWL"] as const;

/** أبعاد شحن جاهزة للمحرك — بالمليمتر */
export type ProductShippingBox = {
  productId: string;
  sku: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  weightKg: number;
  stackable: boolean;
  maxStackHeightMm?: number;
  maxWeightAboveKg?: number;
  fragile: boolean;
  keepUpright: boolean;
  rotationAllowed: boolean;
  allowedOrientations: string[];
  measurementSource: ProductMeasurementSource;
  measurementConfidence: number;
  measurementErrorMm: number;
  /** الأبعاد مستنتجة من CBM ولا يمكن الاعتماد عليها هندسياً */
  estimated: boolean;
  imageUrl?: string;
  color?: string;
  categoryPath?: string;
  supplierId?: string;
};

/** يحوّل الوزن النصي ("1.5 كجم" / "٢٠٠ جم") إلى كيلوجرام رقمي */
export function parseWeightKg(raw?: string | number): number {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : 0;
  const text = String(raw ?? "").trim();
  if (!text) return 0;
  const normalized = text
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٫،]/g, ".")
    .replace(/,/g, "");
  const num = Number((normalized.match(/-?\d+(\.\d+)?/) || ["0"])[0]);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const lower = normalized.toLowerCase();
  const isGram = /جم|جرام|جرامات|\bg\b|gram/.test(lower) && !/كجم|كيلو|\bkg\b/.test(lower);
  const isTon = /طن|\bton\b|tonne/.test(lower);
  if (isTon) return num * 1000;
  if (isGram) return num / 1000;
  return num;
}

const CARTON_UNIT_NAME_RE = /كرتون|carton|عبوة/i;

export function isCartonSaleUnit(u: Pick<ProductSaleUnit, "unitName">): boolean {
  return CARTON_UNIT_NAME_RE.test(String(u.unitName || "").trim());
}

/** سم → مم لأبعاد عبوة الشحن */
function cmToPackMm(cm: number): number {
  return Math.round(cm * 10);
}

export function shippingPatchFromCartonUnit(u: ProductSaleUnit): Partial<CatalogProduct> {
  const patch: Partial<CatalogProduct> = {};
  const length = Number(u.length) || 0;
  const width = Number(u.width) || 0;
  const height = Number(u.height) || 0;
  if (length > 0 && width > 0 && height > 0) {
    patch.packLengthMm = cmToPackMm(length);
    patch.packWidthMm = cmToPackMm(width);
    patch.packHeightMm = cmToPackMm(height);
    const volCm3 = Number(u.volume) > 0 ? Number(u.volume) : length * width * height;
    patch.cbm = Math.round((volCm3 / 1_000_000) * 1_000_000) / 1_000_000;
    patch.measurementSource = "manual";
  }
  const pieces = Math.max(1, Math.round(Number(u.piecesPerUnit) || 1));
  patch.piecesPerCarton = pieces;
  patch.cartonDetails = `${pieces} قطعة / ${u.unitName}`;
  return patch;
}

/** ينقل مقاسات وحدة الكرتونة إلى بيانات الشحن والتحميل */
export function applyCartonShippingFromSaleUnits<T extends CatalogProduct>(
  product: T,
  units: ProductSaleUnit[] = resolveSaleUnits(product),
  mode: "overwrite" | "fill-empty" = "fill-empty",
): T {
  const carton = units.find(isCartonSaleUnit);
  if (!carton) return product;
  const patch = shippingPatchFromCartonUnit(carton);
  const overwrite = mode === "overwrite";
  const take = (current: number | undefined, next: number | undefined) =>
    next && next > 0 && (overwrite || !(Number(current) > 0)) ? next : current;
  const next: T = { ...product };
  if (patch.packLengthMm) {
    next.packLengthMm = take(next.packLengthMm, patch.packLengthMm);
    next.packWidthMm = take(next.packWidthMm, patch.packWidthMm);
    next.packHeightMm = take(next.packHeightMm, patch.packHeightMm);
    next.cbm = take(next.cbm, patch.cbm);
    if (overwrite || !next.measurementSource) next.measurementSource = patch.measurementSource;
  }
  if (patch.piecesPerCarton) {
    next.piecesPerCarton = take(next.piecesPerCarton, patch.piecesPerCarton);
    if (overwrite || !String(next.cartonDetails || "").trim()) next.cartonDetails = patch.cartonDetails;
  }
  return next;
}

/** يستنتج عدد القطع في الكرتونة من النص الحر عند غياب الحقل الرقمي */
export function parsePiecesPerCarton(
  p: Pick<CatalogProduct, "piecesPerCarton" | "cartonDetails" | "unitCartonQty" | "saleUnits" | "unitPiece" | "piecesPerUnit">,
): number {
  if ((Number(p.piecesPerCarton) || 0) > 0) return Number(p.piecesPerCarton);
  if ((Number(p.unitCartonQty) || 0) > 0) return Number(p.unitCartonQty);
  const carton = resolveSaleUnits(p as CatalogProduct).find(isCartonSaleUnit);
  if (carton && carton.piecesPerUnit > 0) return carton.piecesPerUnit;
  const text = String(p.cartonDetails ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const num = Number((text.match(/\d+(\.\d+)?/) || ["0"])[0]);
  return num > 0 ? Math.round(num) : 1;
}

/**
 * أبعاد المنتج جاهزة لمحرك التحميل بالمليمتر.
 * عند غياب الأبعاد يُستنتج مكعب مكافئ من CBM ويُعلَّم كتقديري.
 */
export function resolveProductBox(p: CatalogProduct): ProductShippingBox {
  const explicitL = Math.round(Number(p.packLengthMm) || 0);
  const explicitW = Math.round(Number(p.packWidthMm) || 0);
  const explicitH = Math.round(Number(p.packHeightMm) || 0);
  const hasExplicit = explicitL > 0 && explicitW > 0 && explicitH > 0;
  const carton = !hasExplicit ? resolveSaleUnits(p).find(isCartonSaleUnit) : undefined;
  const cartonL = carton ? Math.round((Number(carton.length) || 0) * 10) : 0;
  const cartonW = carton ? Math.round((Number(carton.width) || 0) * 10) : 0;
  const cartonH = carton ? Math.round((Number(carton.height) || 0) * 10) : 0;
  const hasCarton = cartonL > 0 && cartonW > 0 && cartonH > 0;

  let lengthMm = explicitL;
  let widthMm = explicitW;
  let heightMm = explicitH;
  let estimated = false;

  if (!hasExplicit && hasCarton) {
    lengthMm = cartonL;
    widthMm = cartonW;
    heightMm = cartonH;
  } else if (!hasExplicit) {
    const cbm = Number(p.cbm) || 0;
    if (cbm > 0) {
      // مكعب مكافئ للحجم: الضلع = الجذر التكعيبي للحجم
      const edgeMm = Math.round(Math.cbrt(cbm) * 1000);
      lengthMm = explicitL > 0 ? explicitL : edgeMm;
      widthMm = explicitW > 0 ? explicitW : edgeMm;
      heightMm = explicitH > 0 ? explicitH : edgeMm;
    } else {
      lengthMm = explicitL > 0 ? explicitL : 300;
      widthMm = explicitW > 0 ? explicitW : 300;
      heightMm = explicitH > 0 ? explicitH : 300;
    }
    estimated = true;
  }

  const weightKg = (Number(p.packWeightKg) || 0) > 0 ? Number(p.packWeightKg) : parseWeightKg(p.weight);
  const keepUpright = p.keepUpright ?? false;
  const rotationAllowed = p.rotationAllowed ?? true;
  const source: ProductMeasurementSource =
    p.measurementSource ?? (hasExplicit || hasCarton ? "manual" : "estimated_cbm");

  return {
    productId: p.id,
    sku: p.warehouseSku || p.sku || p.id,
    name: p.nameAr || p.nameEn || p.id,
    lengthMm: Math.max(1, lengthMm),
    widthMm: Math.max(1, widthMm),
    heightMm: Math.max(1, heightMm),
    weightKg: weightKg > 0 ? weightKg : 1,
    stackable: p.stackable ?? true,
    maxStackHeightMm: (Number(p.maxStackHeightMm) || 0) > 0 ? Number(p.maxStackHeightMm) : undefined,
    maxWeightAboveKg: (Number(p.maxWeightAboveKg) || 0) > 0 ? Number(p.maxWeightAboveKg) : undefined,
    fragile: p.fragile ?? false,
    keepUpright,
    rotationAllowed,
    allowedOrientations:
      p.allowedOrientations && p.allowedOrientations.length ? p.allowedOrientations : [...ORIENTATION_CODES],
    measurementSource: source,
    measurementConfidence:
      (Number(p.measurementConfidence) || 0) > 0
        ? Number(p.measurementConfidence)
        : hasExplicit || hasCarton
          ? 100
          : 45,
    measurementErrorMm: Number(p.measurementErrorMm) || (hasExplicit || hasCarton ? 0 : Math.round(Math.max(lengthMm, widthMm, heightMm) * 0.15)),
    estimated,
    imageUrl: p.imageUrl,
    color: p.color,
    categoryPath: p.categoryPath,
    supplierId: p.supplierId,
  };
}

/** حجم العبوة بالمتر المكعب من أبعادها */
export function boxCbm(box: Pick<ProductShippingBox, "lengthMm" | "widthMm" | "heightMm">): number {
  return (box.lengthMm / 1000) * (box.widthMm / 1000) * (box.heightMm / 1000);
}

export const PRODUCT_UNITS = ["قطعة", "جوز", "كيلو", "متر", "دستة", "نص دستة", "أروسة", "كرتونة"] as const;
export const ORIGIN_COUNTRIES = ["مصر", "الصين", "تركيا", "الهند", "ألمانيا", "إيطاليا", "اليابان", "كوريا", "الإمارات"] as const;
export const DEFAULT_BRANDS = ["بدون علامة", "TechMotor", "Bosch", "Total", "Makita", "Stanley", "KMC"] as const;

function catalogIdentityKeys(p: Pick<CatalogProduct, "id" | "sku" | "warehouseSku">) {
  return [...new Set([p.warehouseSku, p.sku, p.id].map((x) => String(x || "").trim()).filter(Boolean))];
}

function inventoryHitsCatalog(r: { productCode?: string; id: string }, keys: string[]) {
  const code = String(r.productCode || r.id || "").trim();
  const id = String(r.id || "").trim();
  return keys.includes(code) || keys.includes(id);
}

export function catalogProductsPendingPlacement(): CatalogProduct[] {
  return loadCatalog().filter((p) => catalogUnplacedQty(p) > 0);
}

/** كمية بانتظار التسكين من صفوف المخزون (موقع غير محدد) */
export function catalogUnplacedQty(
  p: Pick<CatalogProduct, "id" | "sku" | "warehouseSku" | "openingQty" | "pendingPlacement">
): number {
  const keys = catalogIdentityKeys(p);
  try {
    let unplaced = 0;
    let placed = 0;
    for (const r of loadInventory()) {
      if (!inventoryHitsCatalog(r, keys)) continue;
      const qty = Number(r.qty) || 0;
      if (qty <= 0) continue;
      if (isUnplacedLocation(r.bayName, r.shelfName)) unplaced += qty;
      else placed += qty;
    }
    if (unplaced > 0) return unplaced;
    // كمية افتتاحية لم تُستلم بعد — تظهر مرة واحدة. بعد التسكين الكامل ما نرجعش openingQty.
    if (placed > 0) return 0;
    if (p.pendingPlacement) return Math.max(0, Number(p.openingQty) || 0);
    return 0;
  } catch {
    return p.pendingPlacement ? Math.max(0, Number(p.openingQty) || 0) : 0;
  }
}

export function markProductPlaced(productId: string) {
  const rows = loadCatalog();
  saveCatalog(rows.map((p) => (p.id === productId ? { ...p, pendingPlacement: false } : p)));
}

export const DEFAULT_CATALOG: CatalogProduct[] = [
  {
    id: "CAT-001",
    nameAr: "مثال: محرك 5HP",
    sku: "SKU-M5",
    warehouseSku: "WH-M5",
    supplierCodes: ["SUP-A1", "SUP-B2"],
    barcodes: ["6281234567890"],
    brand: "TechMotor",
    unitPiece: "قطعة",
    unitInner: "جوز",
    unitCarton: "كرتونة",
    minQtyAlert: 5,
    saleMode: "final",
    showInSales: true,
    categoryPath: "محركات ← كهربائي",
  },
];

export const CATALOG_UPDATED_EVENT = "erp-catalog-updated";

function isExactDefaultSeedProduct(p: CatalogProduct): boolean {
  return DEFAULT_CATALOG.some(
    (seed) => seed.id === p.id && seed.nameAr === p.nameAr && String(seed.sku || "") === String(p.sku || ""),
  );
}

const JUNK_DEMO_NAMES = new Set([
  "كرتونة سيراميك 60×60",
  "غسالة أوتوماتيك 8 كجم",
  "شاشة LED 55 بوصة",
  "كرتونة مواسير PVC",
  "طبلية أدوات صحية",
  "كرتونة إكسسوارات صغيرة",
  "منتج تجريبي",
  "مثال: محرك 5HP",
]);

export function isJunkDemoCatalogProduct(p: Pick<CatalogProduct, "id" | "sku" | "nameAr" | "categoryPath">): boolean {
  const id = String(p.id || "");
  const sku = String(p.sku || "");
  const path = String(p.categoryPath || "");
  const name = String(p.nameAr || "").trim();
  if (id.startsWith("DEMO-CL-") || id.startsWith("DEMO-")) return true;
  if (sku.startsWith("DEMO-")) return true;
  if (path.includes("بيانات تجريبية")) return true;
  if (JUNK_DEMO_NAMES.has(name)) return true;
  return isExactDefaultSeedProduct(p as CatalogProduct);
}

export function stripDefaultSeedCatalog(list: CatalogProduct[]): CatalogProduct[] {
  return list.filter((p) => !isJunkDemoCatalogProduct(p));
}

export function sanitizeCatalogStorageValue(value: string): string {
  try {
    const parsed = JSON.parse(value) as CatalogProduct[];
    if (!Array.isArray(parsed)) return value;
    const next = stripDefaultSeedCatalog(parsed);
    return next.length === parsed.length ? value : JSON.stringify(next);
  } catch {
    return value;
  }
}

export function purgeDefaultSeedCatalogFromStorage(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as CatalogProduct[];
    if (!Array.isArray(parsed)) return false;
    const junk = parsed.filter((p) => isJunkDemoCatalogProduct(p));
    const next = parsed.filter((p) => !isJunkDemoCatalogProduct(p));
    if (next.length === parsed.length) return false;
    addTombstoneIds(
      KEY,
      junk.flatMap((p) => [p.id, p.sku, p.warehouseSku].filter(Boolean) as string[]),
    );
    const json = JSON.stringify(next);
    if (next.length === 0) {
      putCommitted(KEY, "[]", Date.now(), "local");
      try {
        Storage.prototype.removeItem.call(localStorage, KEY);
      } catch {
        /* ignore */
      }
    } else {
      putCommitted(KEY, json, Date.now(), "pending");
      try {
        Storage.prototype.removeItem.call(localStorage, KEY);
      } catch {
        /* ignore */
      }
    }
    persistLastGoodCatalog(next);
    try {
      window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT));
    } catch {
      /* ignore */
    }
    return true;
  } catch {
    return false;
  }
}

function parseCatalogArray(raw: string | null | undefined): CatalogProduct[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as CatalogProduct[];
    return Array.isArray(parsed) ? stripDefaultSeedCatalog(parsed) : [];
  } catch {
    return [];
  }
}

export function mergeCatalogById(...lists: CatalogProduct[][]): CatalogProduct[] {
  const map = new Map<string, CatalogProduct>();
  const stamp = (p: CatalogProduct) => Number(p.updatedAtMs) || 0;
  for (const list of lists) {
    for (const row of list) {
      if (!row?.id) continue;
      const prev = map.get(row.id);
      if (!prev || stamp(row) >= stamp(prev)) map.set(row.id, row);
    }
  }
  return [...map.values()];
}

function persistLastGoodCatalog(rows: CatalogProduct[]) {
  if (!rows.length) return;
  try {
    putCommitted(KEY, JSON.stringify(rows), Date.now(), "pending");
  } catch {
    /* ignore */
  }
}

/** يسترجع الكتالوج من النسخة المحلية الأخيرة لو المفتاح الأساسي فاضي أو تالف */
export function recoverCatalogFromLocalBackup(): CatalogProduct[] {
  if (isSeedDataDisabled()) {
    const mem = parseCatalogArray(peekCommitted(KEY));
    if (mem.length) return mem;
    const raw = typeof localStorage === "undefined" ? null : readBusinessRaw(KEY);
    return parseCatalogArray(raw);
  }
  const mem = parseCatalogArray(peekCommitted(KEY));
  if (peekCommitted(KEY)?.trim() === "[]") return [];
  const primary = parseCatalogArray(typeof localStorage === "undefined" ? null : readBusinessRaw(KEY));
  const backup = parseCatalogArray(typeof localStorage === "undefined" ? null : readBusinessRaw(LAST_GOOD_KEY));
  const merged = mergeCatalogById(backup, primary, mem).filter(
    (p) => !isJunkDemoCatalogProduct(p) && !isIdTombstoned(KEY, p.id) && !isIdTombstoned(KEY, p.sku),
  );
  if (primary.length === 0 && backup.length > 0 && merged.length === 0) {
    return [];
  }
  if (merged.length) {
    putCommitted(KEY, JSON.stringify(merged), Date.now(), mem.length ? "pending" : "local");
  }
  return merged;
}

/** التخزين الفاضي = قائمة فاضية. DEFAULT_CATALOG للاختبارات فقط */
export function loadCatalog(_fallback: CatalogProduct[] = []): CatalogProduct[] {
  try {
    const mem = peekCommitted(KEY);
    if (mem != null) {
      const fromMem = parseCatalogArray(mem);
      if (fromMem.length) return fromMem;
      if (mem.trim() === "[]" || mem.trim() === "{}") return [];
    }
    const raw = typeof localStorage === "undefined" ? null : readBusinessRaw(KEY);
    const primary = parseCatalogArray(raw);
    if (primary.length) return primary;
    if (raw != null && (raw.trim() === "[]" || raw.trim() === "{}") && mem != null) return [];
    return recoverCatalogFromLocalBackup();
  } catch {
    return recoverCatalogFromLocalBackup();
  }
}

export function saveCatalog(rows: CatalogProduct[], opts?: { allowEmpty?: boolean }) {
  const incoming = stripDefaultSeedCatalog(rows || []);
  const existing = loadCatalog([]);
  if (!incoming.length && existing.length && !opts?.allowEmpty) {
    return;
  }
  const keepIds = new Set(incoming.map((p) => String(p.id)));
  const removed = existing.filter((p) => !keepIds.has(String(p.id)));
  if (removed.length) {
    addTombstoneIds(
      KEY,
      removed.flatMap((p) => [p.id, p.sku, p.warehouseSku].filter(Boolean) as string[]),
    );
  }
  const ts = Date.now();
  const stamped = JSON.parse(
    stampChangedArrayItems(JSON.stringify(existing), JSON.stringify(incoming), ts),
  ) as CatalogProduct[];
  if (stamped.length > 0) markSystemDataActive();
  if (stamped.length) {
    unmarkTombstoneIds(
      KEY,
      stamped.flatMap((p) => [p.id, p.sku, p.warehouseSku].filter(Boolean) as string[]),
    );
  } else {
    try {
      Storage.prototype.removeItem.call(localStorage, LAST_GOOD_KEY);
    } catch {
      /* ignore */
    }
  }
  const json = JSON.stringify(stamped);
  persistLastGoodCatalog(stamped);
  try {
    window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT));
  } catch {
    /* SSR / non-browser */
  }
  return writeBusinessRaw(KEY, json);
}

/** إضافة أو استبدال منتج في الكتالوج بالمعرّف — ما يضيعش التعديل لو الصف مش في نفس ترتيب القائمة */
export function upsertCatalogProduct(product: CatalogProduct) {
  const rows = loadCatalog([]);
  const idx = rows.findIndex((x) => x.id === product.id);
  if (idx >= 0) {
    const next = rows.slice();
    next[idx] = product;
    return saveCatalog(next);
  }
  return saveCatalog([product, ...rows]);
}

export function nextCatalogId(rows: CatalogProduct[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^CAT-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  const next = max + 1;
  if (next < 1000) return `CAT-${String(next).padStart(3, "0")}-${Date.now().toString(36)}`;
  return `CAT-${String(next).padStart(3, "0")}`;
}

/**
 * حذف منتج من الكتالوج.
 * يرفض الحذف إذا كان للمنتج رصيد مخزون أو حركات مسجّلة، وإلا تحوّلت صفوف المخزون
 * وسطور الفواتير إلى مراجع معلّقة لمنتج غير موجود.
 * @throws {Error} برسالة توضّح الارتباط المانع
 */
export function deleteCatalogProduct(productId: string): boolean {
  const rows = loadCatalog();
  const target = rows.find((p) => p.id === productId);
  if (!target) return false;

  const sku = target.sku || target.warehouseSku || target.id;
  const blockers = productDeleteBlockers(sku);
  if (blockers.length > 0) {
    throw new Error(
      `لا يمكن حذف «${target.nameAr || sku}» — مرتبط بـ ${blockers.join("، ")}. صفّ الرصيد أولاً أو عطّل المنتج.`
    );
  }

  addTombstoneIds(KEY, [target.id, target.sku, target.warehouseSku].filter(Boolean) as string[]);
  saveCatalog(
    rows.filter((p) => p.id !== productId),
    { allowEmpty: true },
  );
  return true;
}

/** توحيد قائمة الموردين من الحقول القديمة/الجديدة */
export function resolveSupplierLinks(p: CatalogProduct): ProductSupplierLink[] {
  if (p.supplierLinks?.length) {
    return p.supplierLinks.map((l, i) => ({
      ...l,
      primary: l.primary ?? i === 0,
      codePrefix: (l.codePrefix || "").trim().toLowerCase(),
      productCode: (l.productCode || "").trim() || undefined,
    }));
  }
  if (p.supplierId) {
    const codes = (p.supplierCodes || []).map((c) => String(c).trim()).filter(Boolean);
    if (codes.length > 1) {
      return codes.map((code, i) => ({
        supplierId: i === 0 ? p.supplierId! : `${p.supplierId}-alt-${i}`,
        codePrefix: code.replace(/\d+$/, "") || code,
        productCode: code,
        primary: i === 0,
      }));
    }
    return [
      {
        supplierId: p.supplierId,
        codePrefix: (codes[0] || "").trim().toLowerCase(),
        productCode: codes[0] || undefined,
        primary: true,
      },
    ];
  }
  return [];
}

/** المورد الأساسي المسجّل على المنتج (الربط الأساسي أو أول مورد). */
export function primarySupplierLink(p: CatalogProduct): ProductSupplierLink | undefined {
  const links = resolveSupplierLinks(p);
  return links.find((l) => l.primary) || links[0];
}

export function withSupplierLinks(
  p: CatalogProduct,
  links: ProductSupplierLink[]
): CatalogProduct {
  const normalized = links
    .filter((l) => l.supplierId)
    .map((l, i) => ({
      supplierId: l.supplierId,
      supplierName: l.supplierName,
      codePrefix: (l.codePrefix || "").trim().toLowerCase(),
      productCode: (l.productCode || "").trim() || undefined,
      /** تُحفظ كما هي أثناء الكتابة (بدون trim يمنع تعليق الحقل) */
      supplierProductName: l.supplierProductName || undefined,
      originCountry: l.originCountry || undefined,
      primary: i === 0,
      notes: (l.notes || "").trim() || undefined,
      unitIds: Array.isArray(l.unitIds) ? [...new Set(l.unitIds.filter(Boolean))] : undefined,
    }));
  const primary = normalized[0];
  return {
    ...p,
    supplierLinks: normalized,
    supplierId: primary?.supplierId,
    supplierCodes: normalized
      .map((l) => l.productCode || l.codePrefix)
      .filter(Boolean) as string[],
  };
}

/** وحدات البيع للمنتج (متعددة) مع توافق الحقل القديم */
export function resolveSaleUnits(p: CatalogProduct): ProductSaleUnit[] {
  const dim = (value: unknown) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const mapUnit = (u: Partial<ProductSaleUnit>): ProductSaleUnit => {
    const length = dim(u.length);
    const width = dim(u.width);
    const height = dim(u.height);
    const computed = length && width && height ? Math.round(length * width * height * 1000) / 1000 : undefined;
    const innerUnits = normalizeSaleInners(u.innerUnits);
    return {
      unitName: String(u.unitName || "").trim(),
      piecesPerUnit: Math.max(1, Number(u.piecesPerUnit) || 1),
      innerUnits: innerUnits.length ? innerUnits : undefined,
      length,
      width,
      height,
      volume: dim(u.volume) ?? computed,
    };
  };
  if (p.saleUnits?.length) {
    const mapped = p.saleUnits.filter((u) => u.unitName?.trim()).map(mapUnit);
    return mapped.map((u) =>
      u.innerUnits?.length ? { ...u, piecesPerUnit: computeSaleUnitPieces(u, mapped) } : u,
    );
  }
  if (p.unitPiece?.trim()) {
    return [mapUnit({ unitName: p.unitPiece.trim(), piecesPerUnit: p.piecesPerUnit })];
  }
  return [{ unitName: "قطعة", piecesPerUnit: 1 }];
}

export function catalogUnitCost(p: CatalogProduct): number {
  const fromList = getDefaultPurchaseAmount(p);
  const v = fromList || Number(p.defaultPurchasePrice) || Number(p.lastPurchasePrice) || Number(p.openingUnitCost) || 0;
  return Number.isFinite(v) && v > 0 ? v : 0;
}
