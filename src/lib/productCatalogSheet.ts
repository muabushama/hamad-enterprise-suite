import {
  BARCODE_TYPE_OPTIONS,
  MEASUREMENT_SOURCE_LABEL,
  ORIENTATION_CODES,
  newNamedPriceId,
  normalizeNamedPrices,
  resolveSaleUnits,
  resolveStockWarehouseIds,
  resolveSupplierLinks,
  type AssemblyLine,
  type CatalogProduct,
  type NamedPrice,
  type ProductMeasurementSource,
  type ProductSaleUnit,
  type ProductSideKind,
  type ProductSideStock,
  type ProductSupplierLink,
} from "@/lib/productCatalogStorage";
import { loadSuppliers } from "@/lib/suppliersStorage";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { loadSideKinds, sideLabels } from "@/lib/sideKindsStorage";
import {
  activeSalesGroups,
  getProductTierPrice,
  getProductTierPurchasePrice,
  loadSalesGroups,
  type SalesGroup,
} from "@/lib/salesGroupsStorage";

export const CATALOG_DATA_SHEET = "المنتجات";
export const CATALOG_GUIDE_SHEET = "دليل الأعمدة";

export type CatalogSheetColumn = {
  key: string;
  label: string;
  accept: string;
  reject: string;
  aliases?: string[];
};

export type CatalogSheetSupplier = {
  name: string;
  code?: string;
  productName?: string;
  origin?: string;
  primary?: boolean;
};

export type CatalogSheetValues = {
  id?: string;
  sku?: string;
  warehouseSku?: string;
  nameAr?: string;
  nameEn?: string;
  productType?: CatalogProduct["productType"];
  saleMode?: CatalogProduct["saleMode"];
  suppliers?: CatalogSheetSupplier[];
  barcodes?: string[];
  barcodeType?: string;
  saleUnits?: ProductSaleUnit[];
  unitPiece?: string;
  preferredUnit?: string;
  piecesPerUnit?: number;
  sideKind?: ProductSideKind | "";
  sideStock?: ProductSideStock;
  brandPath?: string;
  categoryPath?: string;
  originCountry?: string;
  showInSales?: boolean;
  notForSale?: boolean;
  defaultSalePrice?: number;
  lastPurchasePrice?: number;
  lastPurchaseDate?: string;
  salePrices?: NamedPrice[];
  purchasePrices?: NamedPrice[];
  tierSale?: Record<string, number | undefined>;
  tierPurchase?: Record<string, number | undefined>;
  openingQty?: number;
  openingUnitCost?: number;
  openingDate?: string;
  openingNote?: string;
  minQtyAlert?: number;
  branchStocksText?: string;
  description?: string;
  statement?: string;
  specs?: string;
  weight?: string;
  cartonDetails?: string;
  cbm?: number;
  imageUrl?: string;
  imageUrl2?: string;
  pdfUrl?: string;
  model3dUrl?: string;
  color?: string;
  packLengthMm?: number;
  packWidthMm?: number;
  packHeightMm?: number;
  packWeightKg?: number;
  piecesPerCarton?: number;
  stackable?: boolean;
  fragile?: boolean;
  keepUpright?: boolean;
  rotationAllowed?: boolean;
  maxStackHeightMm?: number;
  maxWeightAboveKg?: number;
  allowedOrientations?: string[];
  measurementSource?: ProductMeasurementSource;
  measurementConfidence?: number;
  measurementErrorMm?: number;
  comboLines?: AssemblyLine[];
};

export type ParseCatalogCellsResult = {
  values: CatalogSheetValues;
  errors: string[];
  warnings: string[];
};

const LIST_SEP = " | ";
const YES = "نعم";
const NO = "لا";

const PRODUCT_TYPE_IN: Record<string, NonNullable<CatalogProduct["productType"]>> = {
  single: "single",
  variant: "variant",
  combo: "combo",
  مفرد: "single",
  متغير: "variant",
  كومبو: "combo",
  تجميعة: "combo",
};

const PRODUCT_TYPE_OUT: Record<string, string> = {
  single: "مفرد",
  variant: "متغير",
  combo: "كومبو",
};

const SALE_MODE_IN: Record<string, CatalogProduct["saleMode"]> = {
  final: "final",
  assembly: "assembly",
  نهائي: "final",
  تجميع: "assembly",
  تجميعة: "assembly",
};

const SIDE_KIND_IN: Record<string, ProductSideKind> = {
  left_right: "left_right",
  front_back: "front_back",
  "يمين/شمال": "left_right",
  "يمين شمال": "left_right",
  "امامي/خلفي": "front_back",
  "أمامي/خلفي": "front_back",
  "امامي خلفي": "front_back",
};

function sideKindExportLabel(kind?: string): string {
  if (!kind) return "";
  if (kind === "left_right") return "يمين/شمال";
  if (kind === "front_back") return "أمامي/خلفي";
  const hit = loadSideKinds().find((row) => row.id === kind);
  return hit ? `${hit.labelA}/${hit.labelB}` : kind;
}

const SKIP_ROW_LABELS = new Set(["الاجمالي", "اجمالي", "الاجماليات", "المجموع", "total"]);

function col(
  key: string,
  label: string,
  accept: string,
  reject: string,
  aliases: string[] = [],
): CatalogSheetColumn {
  return { key, label, accept, reject, aliases };
}

const SUPPLIER_SLOT_KEYS = (n: 1 | 2 | 3) =>
  [
    col(`supplier${n}Name`, `مورد ${n}`, n === 1 ? "اسم مورد موجود في السيستم أو الكود الخاص — مطلوب واحد على الأقل" : "اسم مورد موجود أو فاضي", "مورد مش موجود / بدون كود خاص", n === 1 ? ["المورد", "اسم المورد"] : []),
    col(`supplier${n}Code`, `كود مورد ${n}`, "كود الصنف عند المورد — فاضي = كود المنتج", "—", n === 1 ? ["كود المورد"] : []),
    col(`supplier${n}ProductName`, `اسم عند المورد ${n}`, "نص حر أو فاضي", "—"),
    col(`supplier${n}Origin`, `منشأ المورد ${n}`, "نص دولة أو فاضي", "—"),
    col(`supplier${n}Primary`, `رئيسي ${n}`, "نعم / لا / 1 / 0", "أي قيمة تانية"),
  ] as CatalogSheetColumn[];

const STATIC_COLUMNS: CatalogSheetColumn[] = [
  col("id", "معرف النظام", "نص مثل CAT-001 — اختياري للجديد", "معرف موجود لمنتج تاني"),
  col("sku", "كود المنتج", "نص غير فاضي وفريد", "فاضي أو مكرر", ["الكود", "كود", "sku"]),
  col("warehouseSku", "كود المخزن", "نص — فاضي = كود المنتج", "—", ["كود المستودع"]),
  col("nameAr", "اسم عربي", "نص غير فاضي", "فاضي", ["اسم المنتج", "الاسم", "اسم المنتج بالعربي"]),
  col("nameEn", "اسم إنجليزي", "نص حر أو فاضي", "—", ["اسم المنتج بالانجليزي"]),
  col("productType", "نوع المنتج", "مفرد / متغير / كومبو أو single / variant / combo", "أي قيمة تانية", ["النوع"]),
  col("saleMode", "وضع البيع", "نهائي / تجميع أو final / assembly", "أي قيمة تانية"),
  ...SUPPLIER_SLOT_KEYS(1),
  ...SUPPLIER_SLOT_KEYS(2),
  ...SUPPLIER_SLOT_KEYS(3),
  col("supplierExtra", "موردون إضافيون", "اسم|كود|اسم عند المورد|منشأ|رئيسي مفصولة ||", "مورد مش موجود"),
  col("barcodes", "الباركود", "أرقام مفصولة | — فاضي للجديد يولَّد تلقائي", "—", ["باركود"]),
  col("barcodeType", "نوع الباركود", "code128 / code39 / ean13 / ean8 / upca / upce أو لابل الواجهة", "نوع غير مدعوم"),
  col("saleUnits", "وحدات البيع", "قطعة=1 | كرتونة=12 — العدد أكبر من صفر", "عدد سالب أو صفر أو بدون اسم"),
  col("unitPiece", "الوحدة الأساسية", "نص — افتراضي قطعة", "—", ["الوحدة"]),
  col("preferredUnit", "الوحدة المفضلة", "نص حر أو فاضي", "—"),
  col("piecesPerUnit", "عدد القطع في الوحدة", "رقم ≥ 1", "صفر أو سالب أو نص مش رقم"),
  col("sideKind", "جوانب", "فاضي أو يمين/شمال أو أمامي/خلفي", "أي قيمة تانية"),
  col("sideStock", "رصيد الجوانب", "يمين=n | شمال=n (أو أمامي/خلفي) وأرقام ≥ 0", "رقم سالب"),
  col("brandPath", "العلامة", "مسار علامة ← تفريعة أو اسم — نص حر لو مش في الشجرة", "—", ["العلامه", "براند"]),
  col("categoryPath", "التصنيف", "مسار شجرة الأصناف أو نص حر", "—", ["الصنف", "الفئة"]),
  col("originCountry", "بلد المنشأ", "نص دولة أو فاضي", "—", ["المنشأ"]),
  col("showInSales", "يظهر في البيع", "نعم / لا", "أي قيمة تانية"),
  col("notForSale", "ليس للبيع", "نعم / لا — نعم يغلق الظهور في البيع", "أي قيمة تانية"),
  col("defaultSalePrice", "سعر البيع الافتراضي", "رقم ≥ 0 (أرقام عربية مقبولة)", "سالب أو نص مش رقم", ["سعر البيع", "السعر"]),
  col("lastPurchasePrice", "آخر سعر شراء", "رقم ≥ 0", "سالب أو نص مش رقم", ["سعر الشراء"]),
  col("lastPurchaseDate", "تاريخ آخر شراء", "YYYY-MM-DD أو تاريخ إكسل", "تاريخ غير صالح"),
  col("salePrices", "أسعار البيع المسماة", "جملة=100* | تجزئة=150 (* = الافتراضي)", "سعر سالب"),
  col("purchasePrices", "أسعار الشراء المسماة", "نفس تنسيق أسعار البيع", "سعر سالب"),
  col("openingQty", "كمية افتتاحية", "رقم ≥ 0 — للمنتج الجديد تروح للمخزون", "سالب"),
  col("openingUnitCost", "تكلفة الوحدة الافتتاحية", "رقم ≥ 0", "سالب"),
  col("openingDate", "تاريخ الافتتاح", "YYYY-MM-DD أو تاريخ إكسل", "تاريخ غير صالح"),
  col("openingNote", "بيان الافتتاح", "نص حر أو فاضي", "—"),
  col("minQtyAlert", "حد التنبيه", "رقم ≥ 0", "سالب"),
  col("branchStocks", "كميات الفروع", "اسم الفرع=كمية|اسم المخزن مفصولة |", "فرع مش موجود أو كمية سالبة"),
  col("description", "الوصف", "نص حر أو فاضي", "—"),
  col("statement", "البيان", "نص حر أو فاضي", "—"),
  col("specs", "المواصفات", "نص حر أو فاضي", "—"),
  col("weight", "الوزن", "نص حر (مثل 1.5 كجم)", "—"),
  col("cartonDetails", "تفاصيل الكرتونة", "نص حر أو فاضي", "—"),
  col("cbm", "CBM", "رقم ≥ 0", "سالب أو نص مش رقم"),
  col("imageUrl", "رابط الصورة", "رابط http(s) — الصور المحلية لا تُصدَّر ولا تتمسح بخلية فاضية", "data: أو رابط غير http"),
  col("imageUrl2", "رابط الصورة 2", "رابط http(s) أو فاضي", "data: أو رابط غير http"),
  col("pdfUrl", "رابط PDF", "رابط http(s) أو فاضي", "data:"),
  col("model3dUrl", "رابط ثلاثي الأبعاد", "رابط http(s) أو فاضي", "data:"),
  col("color", "اللون", "نص حر أو فاضي", "—"),
  col("packLengthMm", "طول العبوة مم", "رقم ≥ 0", "سالب"),
  col("packWidthMm", "عرض العبوة مم", "رقم ≥ 0", "سالب"),
  col("packHeightMm", "ارتفاع العبوة مم", "رقم ≥ 0", "سالب"),
  col("packWeightKg", "وزن العبوة كجم", "رقم ≥ 0", "سالب"),
  col("piecesPerCarton", "قطع الكرتونة", "رقم ≥ 0", "سالب"),
  col("stackable", "قابل للتكديس", "نعم / لا", "أي قيمة تانية"),
  col("fragile", "قابل للكسر", "نعم / لا", "أي قيمة تانية"),
  col("keepUpright", "يبقى رأسياً", "نعم / لا", "أي قيمة تانية"),
  col("rotationAllowed", "الدوران مسموح", "نعم / لا", "أي قيمة تانية"),
  col("maxStackHeightMm", "أقصى ارتفاع تكديس مم", "رقم ≥ 0", "سالب"),
  col("maxWeightAboveKg", "أقصى وزن فوق كجم", "رقم ≥ 0", "سالب"),
  col("allowedOrientations", "الاتجاهات", "LWH,LHW,WLH,WHL,HLW,HWL مفصولة بفاصلة", "كود غريب يُتجاهل"),
  col("measurementSource", "مصدر القياس", Object.values(MEASUREMENT_SOURCE_LABEL).join(" / ") + " أو المفتاح الإنجليزي", "قيمة غير معروفة"),
  col("measurementConfidence", "نسبة الثقة", "رقم من 0 إلى 100", "خارج المدى أو نص مش رقم"),
  col("measurementErrorMm", "هامش الخطأ مم", "رقم ≥ 0", "سالب"),
  col("comboLines", "مكونات الكومبو", "SKU:كمية | SKU:كمية — للكومبو فقط", "كود مش في الكتالوج أو كمية ≤ 0"),
];

export function foldCatalogHeader(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase();
}

const BARCODE_IN: Record<string, string> = Object.fromEntries(
  BARCODE_TYPE_OPTIONS.flatMap((o) => [
    [o.value, o.value],
    [foldCatalogHeader(o.label), o.value],
    [foldCatalogHeader(o.value), o.value],
  ]),
);

const MEASURE_IN: Record<string, ProductMeasurementSource> = Object.fromEntries(
  (Object.keys(MEASUREMENT_SOURCE_LABEL) as ProductMeasurementSource[]).flatMap((k) => [
    [k, k],
    [foldCatalogHeader(k), k],
    [foldCatalogHeader(MEASUREMENT_SOURCE_LABEL[k]), k],
  ]),
);

function norm(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function arabicDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٫،]/g, ".")
    .replace(/,/g, "");
}

export function catalogSheetColumns(groups?: SalesGroup[]): CatalogSheetColumn[] {
  const list = (groups ?? activeSalesGroups()).filter((g) => g.active !== false);
  const extra = list.flatMap((g) => [
    col(
      `tierSale:${g.id}`,
      `سعر بيع - ${g.name}`,
      "رقم ≥ 0 — يربط بمجموعة الأسعار",
      "سالب أو نص مش رقم أو أقل من سعر الشراء لنفس المجموعة",
      [`سعر بيع ${g.name}`],
    ),
    col(
      `tierPurchase:${g.id}`,
      `سعر شراء - ${g.name}`,
      "رقم ≥ 0",
      "سالب أو نص مش رقم",
      [`سعر شراء ${g.name}`],
    ),
  ]);
  const insertAt = STATIC_COLUMNS.findIndex((c) => c.key === "openingQty");
  const head = STATIC_COLUMNS.slice(0, insertAt);
  const tail = STATIC_COLUMNS.slice(insertAt);
  return [...head, ...extra, ...tail];
}

export function catalogImportColumns(groups?: SalesGroup[]): CatalogSheetColumn[] {
  const all = groups ?? loadSalesGroups();
  const active = all.filter((g) => g.active !== false);
  const inactive = all.filter((g) => g.active === false);
  return catalogSheetColumns(active.length ? active : all).concat(
    catalogSheetColumns(inactive).filter((c) => c.key.startsWith("tier")),
  );
}

function aliasMap(columns: CatalogSheetColumn[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of columns) {
    map.set(foldCatalogHeader(c.label), c.key);
    map.set(foldCatalogHeader(c.key), c.key);
    for (const a of c.aliases || []) map.set(foldCatalogHeader(a), c.key);
  }
  return map;
}

export function resolveCatalogHeaderKey(
  label: string,
  columns: CatalogSheetColumn[],
  used = new Set<string>(),
): string | null {
  const folded = foldCatalogHeader(label);
  if (!folded) return null;
  const unused = columns.filter((c) => !used.has(c.key));
  const exact = unused.find((c) => foldCatalogHeader(c.label) === folded);
  if (exact) return exact.key;
  const byKey = unused.find((c) => foldCatalogHeader(c.key) === folded);
  if (byKey) return byKey.key;
  const aliased = aliasMap(columns).get(folded);
  if (aliased && unused.some((c) => c.key === aliased)) return aliased;
  const contains = unused.filter((c) => {
    const lab = foldCatalogHeader(c.label);
    return lab && (folded.includes(lab) || lab.includes(folded));
  });
  if (contains.length === 1) return contains[0].key;
  return null;
}

export function isCatalogTotalLine(line: string[]): boolean {
  const texts = line.map(foldCatalogHeader).filter(Boolean);
  if (!texts.length) return true;
  return SKIP_ROW_LABELS.has(texts[0]) || texts[0].startsWith("اجمالي");
}

function yesNo(v: boolean | undefined): string {
  if (v === undefined) return "";
  return v ? YES : NO;
}

function publicUrl(raw?: string): string {
  const t = String(raw || "").trim();
  if (!t || t.startsWith("data:")) return "";
  return t;
}

function joinList(parts: Array<string | undefined | null>): string {
  return parts.map((p) => String(p || "").trim()).filter(Boolean).join(LIST_SEP);
}

function splitList(raw: string): string[] {
  return String(raw || "")
    .split(/\s*\|\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function supplierNameOf(link: ProductSupplierLink): string {
  if (link.supplierName?.trim()) return link.supplierName.trim();
  const s = loadSuppliers([]).find((x) => x.id === link.supplierId);
  return s?.name || link.supplierId;
}

function formatNamedPrices(list?: NamedPrice[]): string {
  return (Array.isArray(list) ? list : [])
    .filter((r) => String(r.label || "").trim() || (Number(r.amount) || 0) > 0)
    .map((r) => {
      const star = r.isDefault ? "*" : "";
      return `${r.label.trim()}=${Number(r.amount) || 0}${star}`;
    })
    .join(LIST_SEP);
}

function formatSaleUnits(p: CatalogProduct): string {
  return resolveSaleUnits(p)
    .map((u) => `${u.unitName}=${u.piecesPerUnit}`)
    .join(LIST_SEP);
}

function formatSideStock(p: CatalogProduct): string {
  if (!p.sideStock) return "";
  const labels = sideLabels(p.sideKind);
  const aLabel = labels.a;
  const bLabel = labels.b;
  return `${aLabel}=${p.sideStock.a || 0} | ${bLabel}=${p.sideStock.b || 0}`;
}

function formatBranchStocks(p: CatalogProduct): string {
  const branches = loadActivityBranches();
  const warehouses = loadWarehouses();
  return (p.branchStocks || [])
    .filter((s) => s.branchId)
    .map((s) => {
      const br = branches.find((b) => b.id === s.branchId);
      const name = br?.name || br?.code || s.branchId;
      const names = resolveStockWarehouseIds(s)
        .map((id) => warehouses.find((w) => w.id === id)?.name || s.warehouseName)
        .filter(Boolean);
      const whLabel = names.length ? names.join(",") : s.warehouseName;
      return whLabel ? `${name}=${s.qty}|${whLabel}` : `${name}=${s.qty}`;
    })
    .join(LIST_SEP);
}

function formatCombo(lines?: AssemblyLine[]): string {
  return (lines || [])
    .filter((l) => l.sku || l.productId)
    .map((l) => `${l.sku || l.productId}:${l.qty}`)
    .join(LIST_SEP);
}

function formatExtraSuppliers(links: ProductSupplierLink[]): string {
  return links
    .map((l) =>
      [supplierNameOf(l), l.productCode || "", l.supplierProductName || "", l.originCountry || "", l.primary ? YES : NO].join("|"),
    )
    .join(" || ");
}

export function formatProductCells(p: CatalogProduct, groups?: SalesGroup[]): Record<string, string> {
  const cols = catalogSheetColumns(groups);
  const cells: Record<string, string> = {};
  for (const c of cols) cells[c.key] = "";

  const links = resolveSupplierLinks(p);
  cells.id = p.id || "";
  cells.sku = p.sku || "";
  cells.warehouseSku = p.warehouseSku || "";
  cells.nameAr = p.nameAr || "";
  cells.nameEn = p.nameEn || "";
  cells.productType = PRODUCT_TYPE_OUT[p.productType || "single"] || "مفرد";
  cells.saleMode = p.saleMode === "assembly" ? "تجميع" : "نهائي";
  for (let i = 0; i < 3; i += 1) {
    const l = links[i];
    const n = (i + 1) as 1 | 2 | 3;
    cells[`supplier${n}Name`] = l ? supplierNameOf(l) : "";
    cells[`supplier${n}Code`] = l?.productCode || "";
    cells[`supplier${n}ProductName`] = l?.supplierProductName || "";
    cells[`supplier${n}Origin`] = l?.originCountry || "";
    cells[`supplier${n}Primary`] = l ? yesNo(l.primary ?? i === 0) : "";
  }
  cells.supplierExtra = links.length > 3 ? formatExtraSuppliers(links.slice(3)) : "";
  cells.barcodes = joinList(p.barcodes);
  cells.barcodeType = p.barcodeType || "";
  cells.saleUnits = formatSaleUnits(p);
  cells.unitPiece = p.unitPiece || "";
  cells.preferredUnit = p.preferredUnit || "";
  cells.piecesPerUnit = p.piecesPerUnit != null ? String(p.piecesPerUnit) : "";
  cells.sideKind = sideKindExportLabel(p.sideKind);
  cells.sideStock = formatSideStock(p);
  cells.brandPath = p.brandPath || p.brand || "";
  cells.categoryPath = p.categoryPath || "";
  cells.originCountry = p.originCountry || "";
  cells.showInSales = yesNo(p.showInSales !== false);
  cells.notForSale = yesNo(!!p.notForSale);
  cells.defaultSalePrice = p.defaultSalePrice != null && p.defaultSalePrice > 0 ? String(p.defaultSalePrice) : p.priceRetail ? String(p.priceRetail) : "";
  cells.lastPurchasePrice = p.lastPurchasePrice != null && p.lastPurchasePrice > 0 ? String(p.lastPurchasePrice) : "";
  cells.lastPurchaseDate = (p.lastPurchaseDate || "").slice(0, 10);
  cells.salePrices = formatNamedPrices(p.salePrices);
  cells.purchasePrices = formatNamedPrices(p.purchasePrices);
  const gList = (groups ?? activeSalesGroups()).filter((g) => g.active !== false);
  for (const g of gList) {
    const sale = getProductTierPrice(p, g);
    const buy = getProductTierPurchasePrice(p, g);
    cells[`tierSale:${g.id}`] = sale > 0 ? String(sale) : "";
    cells[`tierPurchase:${g.id}`] = buy > 0 ? String(buy) : "";
  }
  cells.openingQty = p.openingQty != null ? String(p.openingQty) : "";
  cells.openingUnitCost = p.openingUnitCost != null && p.openingUnitCost > 0 ? String(p.openingUnitCost) : "";
  cells.openingDate = (p.openingDate || "").slice(0, 10);
  cells.openingNote = p.openingNote || "";
  cells.minQtyAlert = p.minQtyAlert != null ? String(p.minQtyAlert) : "";
  cells.branchStocks = formatBranchStocks(p);
  cells.description = p.description || "";
  cells.statement = p.statement || "";
  cells.specs = p.specs || "";
  cells.weight = p.weight || "";
  cells.cartonDetails = p.cartonDetails || "";
  cells.cbm = p.cbm != null && p.cbm > 0 ? String(p.cbm) : "";
  cells.imageUrl = publicUrl(p.imageUrl);
  cells.imageUrl2 = publicUrl(p.imageUrl2);
  cells.pdfUrl = publicUrl(p.pdfUrl);
  cells.model3dUrl = publicUrl(p.model3dUrl);
  cells.color = p.color || "";
  cells.packLengthMm = p.packLengthMm != null && p.packLengthMm > 0 ? String(p.packLengthMm) : "";
  cells.packWidthMm = p.packWidthMm != null && p.packWidthMm > 0 ? String(p.packWidthMm) : "";
  cells.packHeightMm = p.packHeightMm != null && p.packHeightMm > 0 ? String(p.packHeightMm) : "";
  cells.packWeightKg = p.packWeightKg != null && p.packWeightKg > 0 ? String(p.packWeightKg) : "";
  cells.piecesPerCarton = p.piecesPerCarton != null && p.piecesPerCarton > 0 ? String(p.piecesPerCarton) : "";
  cells.stackable = yesNo(p.stackable);
  cells.fragile = yesNo(p.fragile);
  cells.keepUpright = yesNo(p.keepUpright);
  cells.rotationAllowed = yesNo(p.rotationAllowed);
  cells.maxStackHeightMm = p.maxStackHeightMm != null && p.maxStackHeightMm > 0 ? String(p.maxStackHeightMm) : "";
  cells.maxWeightAboveKg = p.maxWeightAboveKg != null && p.maxWeightAboveKg > 0 ? String(p.maxWeightAboveKg) : "";
  cells.allowedOrientations = (p.allowedOrientations || []).join(",");
  cells.measurementSource = p.measurementSource ? MEASUREMENT_SOURCE_LABEL[p.measurementSource] : "";
  cells.measurementConfidence =
    p.measurementConfidence != null ? String(p.measurementConfidence) : "";
  cells.measurementErrorMm = p.measurementErrorMm != null && p.measurementErrorMm > 0 ? String(p.measurementErrorMm) : "";
  cells.comboLines = formatCombo(p.comboLines || (p.productType === "combo" ? p.assemblyLines : undefined));
  return cells;
}

export function catalogProductsToAoA(products: CatalogProduct[], groups?: SalesGroup[]): string[][] {
  const cols = catalogSheetColumns(groups);
  const header = cols.map((c) => c.label);
  const body = products.map((p) => {
    const cells = formatProductCells(p, groups);
    return cols.map((c) => cells[c.key] ?? "");
  });
  return [header, ...body];
}

export function catalogGuideAoA(groups?: SalesGroup[]): string[][] {
  const cols = catalogSheetColumns(groups);
  return [["العمود", "البيانات المقبولة", "المرفوضة"], ...cols.map((c) => [c.label, c.accept, c.reject])];
}

function parseBool(raw: string, errors: string[], label: string): boolean | undefined {
  const f = foldCatalogHeader(raw);
  if (!f) return undefined;
  if (["نعم", "اه", "ايوه", "true", "yes", "y", "1"].includes(f)) return true;
  if (["لا", "false", "no", "n", "0"].includes(f)) return false;
  errors.push(`${label}: القيمة «${raw}» مش نعم/لا`);
  return undefined;
}

function parseNonNeg(raw: string, errors: string[], label: string, opts?: { min?: number; max?: number }): number | undefined {
  const t = arabicDigits(norm(raw));
  if (!t) return undefined;
  const n = Number(t);
  if (!Number.isFinite(n)) {
    errors.push(`${label}: «${raw}» مش رقم`);
    return undefined;
  }
  const min = opts?.min ?? 0;
  if (n < min) {
    errors.push(`${label}: الرقم لازم ≥ ${min}`);
    return undefined;
  }
  if (opts?.max != null && n > opts.max) {
    errors.push(`${label}: الرقم لازم ≤ ${opts.max}`);
    return undefined;
  }
  return n;
}

function excelSerialToIso(n: number): string {
  const utc = Date.UTC(1899, 11, 30) + Math.round(n) * 86400000;
  return new Date(utc).toISOString().slice(0, 10);
}

function parseDate(raw: string, errors: string[], label: string): string | undefined {
  const t = arabicDigits(norm(raw));
  if (!t) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t)) {
    const [a, b, y] = t.split("/");
    const d = Number(a);
    const m = Number(b);
    if (d > 12) return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return `${y}-${String(Number(a)).padStart(2, "0")}-${String(Number(b)).padStart(2, "0")}`;
  }
  const serial = Number(t);
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) return excelSerialToIso(serial);
  errors.push(`${label}: تاريخ غير صالح «${raw}»`);
  return undefined;
}

function parseHttpUrl(raw: string, errors: string[], label: string): string | undefined {
  const t = norm(raw);
  if (!t) return "";
  if (t.startsWith("data:")) {
    errors.push(`${label}: روابط data غير مقبولة في الشيت`);
    return undefined;
  }
  if (/^https?:\/\//i.test(t)) return t;
  errors.push(`${label}: لازم رابط http أو https`);
  return undefined;
}

function parseNamedPrices(raw: string, errors: string[], label: string): NamedPrice[] | undefined {
  const t = norm(raw);
  if (!t) return [];
  const rows: NamedPrice[] = [];
  for (const part of splitList(t)) {
    const star = part.endsWith("*");
    const token = star ? part.slice(0, -1) : part;
    const eq = token.indexOf("=");
    if (eq < 0) {
      errors.push(`${label}: الصيغة اسم=سعر`);
      continue;
    }
    const name = token.slice(0, eq).trim();
    const amount = parseNonNeg(token.slice(eq + 1), errors, label);
    if (amount == null) continue;
    rows.push({ id: newNamedPriceId(), label: name, amount, isDefault: star });
  }
  return normalizeNamedPrices(rows);
}

function parseSaleUnits(raw: string, errors: string[]): ProductSaleUnit[] | undefined {
  const t = norm(raw);
  if (!t) return [];
  const units: ProductSaleUnit[] = [];
  for (const part of splitList(t)) {
    const eq = part.indexOf("=");
    const name = (eq < 0 ? part : part.slice(0, eq)).trim();
    const qtyRaw = eq < 0 ? "1" : part.slice(eq + 1);
    const qty = parseNonNeg(qtyRaw, errors, "وحدات البيع", { min: 1 });
    if (!name || qty == null) {
      if (name && qty == null) errors.push("وحدات البيع: العدد لازم ≥ 1");
      continue;
    }
    units.push({ unitName: name, piecesPerUnit: qty });
  }
  return units;
}

function parseSideKind(raw: string, errors: string[]): ProductSideKind | "" | undefined {
  const f = foldCatalogHeader(raw);
  if (!f) return "";
  const hit = SIDE_KIND_IN[raw.trim()] || SIDE_KIND_IN[f];
  if (hit) return hit;
  const kinds = loadSideKinds();
  const byId = kinds.find((row) => row.id === raw.trim());
  if (byId) return byId.id;
  const byName = kinds.find((row) => {
    const pair = foldCatalogHeader(`${row.labelA}/${row.labelB}`);
    const pairAnd = foldCatalogHeader(`${row.labelA} و ${row.labelB}`);
    const pairSpace = foldCatalogHeader(`${row.labelA} ${row.labelB}`);
    return f === pair || f === pairAnd || f === pairSpace;
  });
  if (byName) return byName.id;
  errors.push(`جوانب: القيمة «${raw}» غير معروفة`);
  return undefined;
}

function parseSideStock(raw: string, errors: string[]): ProductSideStock | undefined {
  const t = norm(raw);
  if (!t) return { a: 0, b: 0 };
  let a = 0;
  let b = 0;
  let saw = false;
  for (const part of splitList(t)) {
    const eq = part.indexOf("=");
    const key = foldCatalogHeader(eq < 0 ? part : part.slice(0, eq));
    const num = parseNonNeg(eq < 0 ? "0" : part.slice(eq + 1), errors, "رصيد الجوانب");
    if (num == null) continue;
    saw = true;
    if (["a", "يمين", "امامي", "أمامي"].includes(key) || key.includes("يمين") || key.includes("امامي")) a = num;
    else if (["b", "شمال", "خلفي"].includes(key) || key.includes("شمال") || key.includes("خلفي")) b = num;
  }
  return saw ? { a, b } : { a: 0, b: 0 };
}

function parseBarcodeType(raw: string, errors: string[]): string | undefined {
  const t = norm(raw);
  if (!t) return "";
  const hit = BARCODE_IN[t.toLowerCase()] || BARCODE_IN[foldCatalogHeader(t)];
  if (hit) return hit;
  errors.push(`نوع الباركود: «${raw}» غير مدعوم`);
  return undefined;
}

function parseProductType(raw: string, errors: string[]): CatalogProduct["productType"] | undefined {
  const f = foldCatalogHeader(raw);
  if (!f) return undefined;
  const hit = PRODUCT_TYPE_IN[raw.trim()] || PRODUCT_TYPE_IN[f];
  if (hit) return hit;
  errors.push(`نوع المنتج: «${raw}» غير معروف`);
  return undefined;
}

function parseSaleMode(raw: string, errors: string[]): CatalogProduct["saleMode"] | undefined {
  const f = foldCatalogHeader(raw);
  if (!f) return undefined;
  const hit = SALE_MODE_IN[raw.trim()] || SALE_MODE_IN[f];
  if (hit) return hit;
  errors.push(`وضع البيع: «${raw}» غير معروف`);
  return undefined;
}

function parseMeasure(raw: string, errors: string[]): ProductMeasurementSource | undefined {
  const t = norm(raw);
  if (!t) return undefined;
  const hit = MEASURE_IN[t] || MEASURE_IN[foldCatalogHeader(t)];
  if (hit) return hit;
  errors.push(`مصدر القياس: «${raw}» غير معروف`);
  return undefined;
}

function parseOrientations(raw: string, warnings: string[]): string[] {
  if (!norm(raw)) return [];
  const allowed = new Set<string>(ORIENTATION_CODES);
  const out: string[] = [];
  for (const part of raw.split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean)) {
    if (allowed.has(part)) out.push(part);
    else warnings.push(`اتجاه غير معروف «${part}» وتجاهلناه`);
  }
  return out;
}

function parseCombo(raw: string, errors: string[]): AssemblyLine[] {
  const t = norm(raw);
  if (!t) return [];
  const lines: AssemblyLine[] = [];
  for (const part of splitList(t)) {
    const sep = part.includes(":") ? ":" : "=";
    const i = part.indexOf(sep);
    if (i < 0) {
      errors.push("مكونات الكومبو: الصيغة SKU:كمية");
      continue;
    }
    const sku = part.slice(0, i).trim();
    const qty = parseNonNeg(part.slice(i + 1), errors, "مكونات الكومبو", { min: 0.0001 });
    if (!sku || qty == null) continue;
    lines.push({ sku, name: sku, qty });
  }
  return lines;
}

function parseSupplierPrimary(raw: string, errors: string[], label: string): boolean | undefined {
  return parseBool(raw, errors, label);
}

function parseExtraSuppliers(raw: string, errors: string[]): CatalogSheetSupplier[] {
  const t = norm(raw);
  if (!t) return [];
  const out: CatalogSheetSupplier[] = [];
  for (const chunk of t.split(/\s*\|\|\s*/)) {
    const f = chunk.split("|").map((s) => s.trim());
    if (!f[0]) continue;
    out.push({
      name: f[0],
      code: f[1] || undefined,
      productName: f[2] || undefined,
      origin: f[3] || undefined,
      primary: f[4] ? parseSupplierPrimary(f[4], errors, "موردون إضافيون") : false,
    });
  }
  return out;
}

function slotPresent(present: Set<string>, n: 1 | 2 | 3): boolean {
  return (
    present.has(`supplier${n}Name`) ||
    present.has(`supplier${n}Code`) ||
    present.has(`supplier${n}ProductName`) ||
    present.has(`supplier${n}Origin`) ||
    present.has(`supplier${n}Primary`)
  );
}

function parseSuppliers(
  cells: Record<string, string>,
  present: Set<string>,
  errors: string[],
): CatalogSheetSupplier[] | undefined {
  const any =
    slotPresent(present, 1) ||
    slotPresent(present, 2) ||
    slotPresent(present, 3) ||
    present.has("supplierExtra");
  if (!any) return undefined;
  const list: CatalogSheetSupplier[] = [];
  for (const n of [1, 2, 3] as const) {
    if (!slotPresent(present, n) && !present.has("supplierExtra")) continue;
    const name = norm(cells[`supplier${n}Name`]);
    if (!name) continue;
    list.push({
      name,
      code: norm(cells[`supplier${n}Code`]) || undefined,
      productName: norm(cells[`supplier${n}ProductName`]) || undefined,
      origin: norm(cells[`supplier${n}Origin`]) || undefined,
      primary: parseSupplierPrimary(cells[`supplier${n}Primary`] || "", errors, `رئيسي ${n}`),
    });
  }
  if (present.has("supplierExtra")) list.push(...parseExtraSuppliers(cells.supplierExtra || "", errors));
  const primaryIdx = list.findIndex((s) => s.primary);
  return list.map((s, i) => ({ ...s, primary: primaryIdx >= 0 ? i === primaryIdx : i === 0 }));
}

function parseTiers(
  cells: Record<string, string>,
  present: Set<string>,
  groups: SalesGroup[],
  errors: string[],
): { sale: Record<string, number | undefined>; purchase: Record<string, number | undefined> } {
  const sale: Record<string, number | undefined> = {};
  const purchase: Record<string, number | undefined> = {};
  for (const g of groups) {
    const sk = `tierSale:${g.id}`;
    const pk = `tierPurchase:${g.id}`;
    if (present.has(sk)) {
      const t = norm(cells[sk]);
      sale[g.id] = t ? parseNonNeg(t, errors, `سعر بيع - ${g.name}`) : undefined;
    }
    if (present.has(pk)) {
      const t = norm(cells[pk]);
      purchase[g.id] = t ? parseNonNeg(t, errors, `سعر شراء - ${g.name}`) : undefined;
    }
  }
  return { sale, purchase };
}

export function parseProductCells(
  cells: Record<string, string>,
  present: Set<string>,
  groups?: SalesGroup[],
): ParseCatalogCellsResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const gList = groups ?? loadSalesGroups();
  const values: CatalogSheetValues = {};
  const has = (k: string) => present.has(k);
  const raw = (k: string) => cells[k] ?? "";

  if (has("id")) values.id = norm(raw("id"));
  if (has("sku")) values.sku = norm(raw("sku"));
  if (has("warehouseSku")) values.warehouseSku = norm(raw("warehouseSku"));
  if (has("nameAr")) values.nameAr = norm(raw("nameAr"));
  if (has("nameEn")) values.nameEn = norm(raw("nameEn"));
  if (has("productType")) values.productType = parseProductType(raw("productType"), errors) ?? (norm(raw("productType")) ? undefined : "single");
  if (has("saleMode")) values.saleMode = parseSaleMode(raw("saleMode"), errors) ?? (norm(raw("saleMode")) ? undefined : "final");

  const suppliers = parseSuppliers(cells, present, errors);
  if (suppliers) values.suppliers = suppliers;

  if (has("barcodes")) {
    values.barcodes = splitList(raw("barcodes")).map((b) => b.replace(/\D/g, "")).filter(Boolean);
  }
  if (has("barcodeType")) values.barcodeType = parseBarcodeType(raw("barcodeType"), errors);
  if (has("saleUnits")) values.saleUnits = parseSaleUnits(raw("saleUnits"), errors);
  if (has("unitPiece")) values.unitPiece = norm(raw("unitPiece"));
  if (has("preferredUnit")) values.preferredUnit = norm(raw("preferredUnit"));
  if (has("piecesPerUnit")) values.piecesPerUnit = parseNonNeg(raw("piecesPerUnit"), errors, "عدد القطع في الوحدة", { min: 1 });
  if (has("sideKind")) values.sideKind = parseSideKind(raw("sideKind"), errors);
  if (has("sideStock")) values.sideStock = parseSideStock(raw("sideStock"), errors);
  if (has("brandPath")) values.brandPath = norm(raw("brandPath"));
  if (has("categoryPath")) values.categoryPath = norm(raw("categoryPath"));
  if (has("originCountry")) values.originCountry = norm(raw("originCountry"));
  if (has("showInSales")) values.showInSales = parseBool(raw("showInSales"), errors, "يظهر في البيع") ?? true;
  if (has("notForSale")) values.notForSale = parseBool(raw("notForSale"), errors, "ليس للبيع") ?? false;
  if (has("defaultSalePrice")) values.defaultSalePrice = parseNonNeg(raw("defaultSalePrice"), errors, "سعر البيع الافتراضي") ?? 0;
  if (has("lastPurchasePrice")) values.lastPurchasePrice = parseNonNeg(raw("lastPurchasePrice"), errors, "آخر سعر شراء") ?? 0;
  if (has("lastPurchaseDate")) values.lastPurchaseDate = parseDate(raw("lastPurchaseDate"), errors, "تاريخ آخر شراء") ?? "";
  if (has("salePrices")) values.salePrices = parseNamedPrices(raw("salePrices"), errors, "أسعار البيع المسماة");
  if (has("purchasePrices")) values.purchasePrices = parseNamedPrices(raw("purchasePrices"), errors, "أسعار الشراء المسماة");
  const tiers = parseTiers(cells, present, gList, errors);
  if (Object.keys(tiers.sale).length) values.tierSale = tiers.sale;
  if (Object.keys(tiers.purchase).length) values.tierPurchase = tiers.purchase;
  if (has("openingQty")) values.openingQty = parseNonNeg(raw("openingQty"), errors, "كمية افتتاحية") ?? 0;
  if (has("openingUnitCost")) values.openingUnitCost = parseNonNeg(raw("openingUnitCost"), errors, "تكلفة الوحدة الافتتاحية") ?? 0;
  if (has("openingDate")) values.openingDate = parseDate(raw("openingDate"), errors, "تاريخ الافتتاح") ?? "";
  if (has("openingNote")) values.openingNote = norm(raw("openingNote"));
  if (has("minQtyAlert")) values.minQtyAlert = parseNonNeg(raw("minQtyAlert"), errors, "حد التنبيه") ?? 0;
  if (has("branchStocks")) values.branchStocksText = norm(raw("branchStocks"));
  if (has("description")) values.description = raw("description");
  if (has("statement")) values.statement = raw("statement");
  if (has("specs")) values.specs = raw("specs");
  if (has("weight")) values.weight = norm(raw("weight"));
  if (has("cartonDetails")) values.cartonDetails = raw("cartonDetails");
  if (has("cbm")) values.cbm = parseNonNeg(raw("cbm"), errors, "CBM") ?? 0;
  if (has("imageUrl")) values.imageUrl = parseHttpUrl(raw("imageUrl"), errors, "رابط الصورة");
  if (has("imageUrl2")) values.imageUrl2 = parseHttpUrl(raw("imageUrl2"), errors, "رابط الصورة 2");
  if (has("pdfUrl")) values.pdfUrl = parseHttpUrl(raw("pdfUrl"), errors, "رابط PDF");
  if (has("model3dUrl")) values.model3dUrl = parseHttpUrl(raw("model3dUrl"), errors, "رابط ثلاثي الأبعاد");
  if (has("color")) values.color = norm(raw("color"));
  if (has("packLengthMm")) values.packLengthMm = parseNonNeg(raw("packLengthMm"), errors, "طول العبوة مم");
  if (has("packWidthMm")) values.packWidthMm = parseNonNeg(raw("packWidthMm"), errors, "عرض العبوة مم");
  if (has("packHeightMm")) values.packHeightMm = parseNonNeg(raw("packHeightMm"), errors, "ارتفاع العبوة مم");
  if (has("packWeightKg")) values.packWeightKg = parseNonNeg(raw("packWeightKg"), errors, "وزن العبوة كجم");
  if (has("piecesPerCarton")) values.piecesPerCarton = parseNonNeg(raw("piecesPerCarton"), errors, "قطع الكرتونة");
  if (has("stackable")) values.stackable = parseBool(raw("stackable"), errors, "قابل للتكديس");
  if (has("fragile")) values.fragile = parseBool(raw("fragile"), errors, "قابل للكسر");
  if (has("keepUpright")) values.keepUpright = parseBool(raw("keepUpright"), errors, "يبقى رأسياً");
  if (has("rotationAllowed")) values.rotationAllowed = parseBool(raw("rotationAllowed"), errors, "الدوران مسموح");
  if (has("maxStackHeightMm")) values.maxStackHeightMm = parseNonNeg(raw("maxStackHeightMm"), errors, "أقصى ارتفاع تكديس مم");
  if (has("maxWeightAboveKg")) values.maxWeightAboveKg = parseNonNeg(raw("maxWeightAboveKg"), errors, "أقصى وزن فوق كجم");
  if (has("allowedOrientations")) values.allowedOrientations = parseOrientations(raw("allowedOrientations"), warnings);
  if (has("measurementSource")) values.measurementSource = parseMeasure(raw("measurementSource"), errors);
  if (has("measurementConfidence")) {
    values.measurementConfidence = parseNonNeg(raw("measurementConfidence"), errors, "نسبة الثقة", { max: 100 });
  }
  if (has("measurementErrorMm")) values.measurementErrorMm = parseNonNeg(raw("measurementErrorMm"), errors, "هامش الخطأ مم");
  if (has("comboLines")) values.comboLines = parseCombo(raw("comboLines"), errors);

  return { values, errors, warnings };
}

export type ParsedCatalogSheet = {
  presentKeys: string[];
  unknownHeaders: string[];
  rows: Array<{ line: number; cells: Record<string, string> }>;
};

export function parseCatalogAoa(aoa: unknown[][], groups?: SalesGroup[]): ParsedCatalogSheet {
  if (!aoa.length) return { presentKeys: [], unknownHeaders: [], rows: [] };
  const columns = catalogImportColumns(groups);
  const headers = (aoa[0] || []).map((h) => norm(h));
  const used = new Set<string>();
  const mapped = headers.map((label) => (label ? resolveCatalogHeaderKey(label, columns, used) : null));
  const presentKeys = mapped.filter((k): k is string => !!k);
  const unknownHeaders = headers.filter((h, i) => h && !mapped[i] && foldCatalogHeader(h) !== foldCatalogHeader("العمود"));
  const rows: ParsedCatalogSheet["rows"] = [];
  for (let i = 1; i < aoa.length; i += 1) {
    const line = (aoa[i] || []).map((v) => String(v ?? "").trim());
    if (line.every((v) => !norm(v))) continue;
    if (isCatalogTotalLine(line)) continue;
    const cells: Record<string, string> = {};
    mapped.forEach((key, c) => {
      if (!key) return;
      cells[key] = line[c] ?? "";
    });
    rows.push({ line: i + 1, cells });
  }
  return { presentKeys: [...new Set(presentKeys)], unknownHeaders, rows };
}

export function keepLocalMedia(existing: string | undefined, incoming: string | undefined, columnPresent: boolean): string | undefined {
  if (!columnPresent) return existing;
  if (incoming === undefined) return existing;
  if (!incoming) {
    if (existing?.startsWith("data:")) return existing;
    return undefined;
  }
  return incoming;
}
