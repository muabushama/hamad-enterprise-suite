import { markSystemDataActive } from "@/lib/systemDataBackup";
import { loadInventory } from "@/lib/inventoryStorage";
import { isUnplacedLocation } from "@/lib/placementLocation";
import { productDeleteBlockers } from "@/lib/referenceGuards";
import { unmarkTombstoneIds } from "@/lib/cloudSyncMerge";

const KEY = "erp_product_catalog_v1";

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
export type ProductSaleUnit = {
  unitName: string;
  piecesPerUnit: number;
};

/** يمين/شمال أو أمامي/خلفي — بيع فردي مع تتبّع الجانب المتبقي */
export type ProductSideKind = "left_right" | "front_back";

export type ProductSideStock = {
  /** يمين أو أمامي */
  a: number;
  /** شمال أو خلفي */
  b: number;
};

export type ProductSideKey = "a" | "b" | "pair";

export function sideLabels(kind?: ProductSideKind | null): { a: string; b: string; pair: string } {
  if (kind === "front_back") {
    return { a: "أمامي", b: "خلفي", pair: "جوز (أمامي+خلفي)" };
  }
  return { a: "يمين", b: "شمال", pair: "جوز (يمين+شمال)" };
}

export function sideKeyLabel(kind: ProductSideKind | undefined, key: ProductSideKey): string {
  const L = sideLabels(kind);
  return L[key];
}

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
  const rows = (list || []).map((r) => ({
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
  const kept = (list || []).filter(
    (r) => String(r?.label ?? "").trim() || (Number(r?.amount) || 0) > 0
  );
  return ensureSingleDefaultNamedPrices(kept).map((r) => ({ ...r, label: r.label.trim() }));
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

/** كمية المنتج داخل فرع مخزن (قد يُحدد مخزن داخل الفرع) */
export type ProductBranchStock = {
  branchId: string;
  qty: number;
  /** مخزن داخل الفرع — إن لم يُحدد يُستخدم أول مخزن للفرع */
  warehouseId?: string;
  warehouseName?: string;
};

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
  /**
   * بيع بالجوانب: يمين/شمال أو أمامي/خلفي.
   * عند البيع فردي يُخصم جانب ويبقى الجانب الآخر ظاهراً في الرصيد.
   */
  sideKind?: ProductSideKind;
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
  /** يحتاج تسكين في المخزن */
  pendingPlacement?: boolean;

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
};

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

/** يستنتج عدد القطع في الكرتونة من النص الحر عند غياب الحقل الرقمي */
export function parsePiecesPerCarton(p: Pick<CatalogProduct, "piecesPerCarton" | "cartonDetails" | "unitCartonQty">): number {
  if ((Number(p.piecesPerCarton) || 0) > 0) return Number(p.piecesPerCarton);
  if ((Number(p.unitCartonQty) || 0) > 0) return Number(p.unitCartonQty);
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

  let lengthMm = explicitL;
  let widthMm = explicitW;
  let heightMm = explicitH;
  let estimated = false;

  if (!hasExplicit) {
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
    p.measurementSource ?? (hasExplicit ? "manual" : "estimated_cbm");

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
        : hasExplicit
          ? 100
          : 45,
    measurementErrorMm: Number(p.measurementErrorMm) || (hasExplicit ? 0 : Math.round(Math.max(lengthMm, widthMm, heightMm) * 0.15)),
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

export function catalogProductsPendingPlacement(): CatalogProduct[] {
  const catalog = loadCatalog();
  const unplacedSkus = new Set<string>();
  try {
    for (const r of loadInventory()) {
      if ((Number(r.qty) || 0) <= 0) continue;
      if (!isUnplacedLocation(r.bayName, r.shelfName)) continue;
      if (r.productCode) unplacedSkus.add(r.productCode);
      if (r.id) unplacedSkus.add(r.id);
    }
  } catch {
    /* ignore */
  }
  return catalog.filter((p) => {
    if (p.pendingPlacement) return true;
    const sku = p.warehouseSku || p.sku || p.id;
    return (
      unplacedSkus.has(sku) ||
      (p.sku ? unplacedSkus.has(p.sku) : false) ||
      unplacedSkus.has(p.id)
    );
  });
}

/** كمية بانتظار التسكين من صفوف المخزون (موقع غير محدد) */
export function catalogUnplacedQty(
  p: Pick<CatalogProduct, "id" | "sku" | "warehouseSku" | "openingQty" | "pendingPlacement">
): number {
  const sku = p.warehouseSku || p.sku || p.id;
  try {
    const fromInv = loadInventory()
      .filter((r) => {
        const code = r.productCode || r.id;
        if (code !== sku && r.id !== sku && code !== p.sku && r.id !== p.id) return false;
        return (Number(r.qty) || 0) > 0 && isUnplacedLocation(r.bayName, r.shelfName);
      })
      .reduce((s, r) => s + (Number(r.qty) || 0), 0);
    if (fromInv > 0) return fromInv;
    if (p.pendingPlacement && (Number(p.openingQty) || 0) > 0) return Number(p.openingQty) || 0;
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

export function stripDefaultSeedCatalog(list: CatalogProduct[]): CatalogProduct[] {
  return list.filter((p) => !isExactDefaultSeedProduct(p));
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
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as CatalogProduct[];
    if (!Array.isArray(parsed)) return false;
    const next = stripDefaultSeedCatalog(parsed);
    if (next.length === parsed.length) return false;
    const nativeSet = Storage.prototype.setItem;
    const nativeRemove = Storage.prototype.removeItem;
    if (next.length === 0) nativeRemove.call(localStorage, KEY);
    else nativeSet.call(localStorage, KEY, JSON.stringify(next));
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

/** التخزين الفاضي = قائمة فاضية. DEFAULT_CATALOG للاختبارات فقط */
export function loadCatalog(_fallback: CatalogProduct[] = []): CatalogProduct[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as CatalogProduct[];
    return Array.isArray(p) ? stripDefaultSeedCatalog(p) : [];
  } catch {
    return [];
  }
}

export function saveCatalog(rows: CatalogProduct[]) {
  if (rows.length > 0) markSystemDataActive();
  if (rows.length) {
    unmarkTombstoneIds(
      KEY,
      rows.flatMap((p) => [p.id, p.sku, p.warehouseSku].filter(Boolean) as string[]),
    );
  }
  localStorage.setItem(KEY, JSON.stringify(rows));
  try {
    window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT));
  } catch {
    /* SSR / non-browser */
  }
}

export function nextCatalogId(rows: CatalogProduct[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^CAT-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `CAT-${String(max + 1).padStart(3, "0")}`;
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

  saveCatalog(rows.filter((p) => p.id !== productId));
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
  if (p.saleUnits?.length) {
    return p.saleUnits
      .filter((u) => u.unitName?.trim())
      .map((u) => ({
        unitName: u.unitName.trim(),
        piecesPerUnit: Math.max(1, Number(u.piecesPerUnit) || 1),
      }));
  }
  if (p.unitPiece?.trim()) {
    return [
      {
        unitName: p.unitPiece.trim(),
        piecesPerUnit: Math.max(1, Number(p.piecesPerUnit) || 1),
      },
    ];
  }
  return [{ unitName: "قطعة", piecesPerUnit: 1 }];
}

export function catalogUnitCost(p: CatalogProduct): number {
  const fromList = getDefaultPurchaseAmount(p);
  const v = fromList || Number(p.defaultPurchasePrice) || Number(p.lastPurchasePrice) || Number(p.openingUnitCost) || 0;
  return Number.isFinite(v) && v > 0 ? v : 0;
}
