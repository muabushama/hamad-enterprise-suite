import { loadCatalog, saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import {
  loadLoadingShipments,
  saveLoadingShipments,
  type LoadingShipment,
} from "@/lib/container/loadPlanStorage";

export const DEMO_SHIPMENT_ID = "CLS-DEMO";
const DEMO_PREFIX = "DEMO-CL-";

/**
 * منتجات تجريبية للمودويول فقط — أبعاد وأوزان حقيقية متنوعة
 * تُظهر التكديس والهشاشة ومنع الدوران وتقليل عدد الحاويات.
 */
const DEMO_PRODUCTS: Array<Partial<CatalogProduct> & { id: string; nameAr: string }> = [
  {
    id: `${DEMO_PREFIX}1`,
    nameAr: "كرتونة سيراميك 60×60",
    sku: "DEMO-CER-6060",
    packLengthMm: 1220,
    packWidthMm: 620,
    packHeightMm: 320,
    packWeightKg: 34,
    piecesPerCarton: 4,
    stackable: true,
    maxStackHeightMm: 2200,
    maxWeightAboveKg: 900,
    fragile: false,
    keepUpright: false,
    rotationAllowed: true,
    color: "#f97316",
    measurementSource: "supplier",
    measurementConfidence: 96,
  },
  {
    id: `${DEMO_PREFIX}2`,
    nameAr: "غسالة أوتوماتيك 8 كجم",
    sku: "DEMO-WM-8",
    packLengthMm: 660,
    packWidthMm: 640,
    packHeightMm: 900,
    packWeightKg: 72,
    stackable: true,
    maxStackHeightMm: 1900,
    maxWeightAboveKg: 90,
    fragile: false,
    keepUpright: true,
    rotationAllowed: true,
    allowedOrientations: ["LWH", "WLH"],
    color: "#0ea5e9",
    measurementSource: "manual",
    measurementConfidence: 92,
  },
  {
    id: `${DEMO_PREFIX}3`,
    nameAr: "شاشة LED 55 بوصة",
    sku: "DEMO-TV-55",
    packLengthMm: 1360,
    packWidthMm: 210,
    packHeightMm: 820,
    packWeightKg: 21,
    stackable: false,
    fragile: true,
    keepUpright: true,
    rotationAllowed: false,
    color: "#8b5cf6",
    measurementSource: "cad",
    measurementConfidence: 99,
  },
  {
    id: `${DEMO_PREFIX}4`,
    nameAr: "كرتونة مواسير PVC",
    sku: "DEMO-PVC-40",
    packLengthMm: 2000,
    packWidthMm: 300,
    packHeightMm: 300,
    packWeightKg: 26,
    stackable: true,
    maxStackHeightMm: 2400,
    maxWeightAboveKg: 400,
    fragile: false,
    keepUpright: false,
    rotationAllowed: true,
    color: "#22c55e",
    measurementSource: "manual",
    measurementConfidence: 88,
  },
  {
    id: `${DEMO_PREFIX}5`,
    nameAr: "طبلية أدوات صحية",
    sku: "DEMO-SAN-PLT",
    packLengthMm: 1200,
    packWidthMm: 1000,
    packHeightMm: 1150,
    packWeightKg: 310,
    stackable: false,
    fragile: true,
    keepUpright: true,
    rotationAllowed: true,
    allowedOrientations: ["LWH", "WLH"],
    color: "#eab308",
    measurementSource: "ai_image",
    measurementConfidence: 84,
    measurementErrorMm: 25,
  },
  {
    id: `${DEMO_PREFIX}6`,
    nameAr: "كرتونة إكسسوارات صغيرة",
    sku: "DEMO-ACC-S",
    packLengthMm: 400,
    packWidthMm: 300,
    packHeightMm: 250,
    packWeightKg: 9,
    piecesPerCarton: 24,
    stackable: true,
    maxStackHeightMm: 2400,
    maxWeightAboveKg: 220,
    fragile: false,
    keepUpright: false,
    rotationAllowed: true,
    color: "#ec4899",
    measurementSource: "manual",
    measurementConfidence: 95,
  },
];

const DEMO_QTY: Record<string, number> = {
  [`${DEMO_PREFIX}1`]: 240,
  [`${DEMO_PREFIX}2`]: 96,
  [`${DEMO_PREFIX}3`]: 60,
  [`${DEMO_PREFIX}4`]: 120,
  [`${DEMO_PREFIX}5`]: 18,
  [`${DEMO_PREFIX}6`]: 380,
};

export function demoProductsInstalled(): boolean {
  return loadCatalog().some((p) => p.id.startsWith(DEMO_PREFIX));
}

/** يضيف منتجات المودويول التجريبية للكتالوج ويبني شحنة تجريبية */
export function installContainerDemoData(): LoadingShipment {
  const catalog = loadCatalog();
  const existing = new Set(catalog.map((p) => p.id));
  const additions: CatalogProduct[] = [];

  for (const demo of DEMO_PRODUCTS) {
    if (existing.has(demo.id)) continue;
    additions.push({
      supplierCodes: [],
      barcodes: [],
      unitPiece: "قطعة",
      saleMode: "final",
      showInSales: false,
      openingQty: 0,
      categoryPath: "بيانات تجريبية ← تحميل حاويات",
      ...demo,
      weight: String(demo.packWeightKg ?? ""),
    } as CatalogProduct);
  }

  if (additions.length) saveCatalog([...catalog, ...additions]);

  const shipment: LoadingShipment = {
    id: DEMO_SHIPMENT_ID,
    name: "شحنة تجريبية — أصناف متنوعة",
    createdAt: new Date().toISOString(),
    source: "manual",
    notes:
      "شحنة توضيحية تحتوي أصناف ثقيلة وهشة وطويلة وممنوعة الدوران — لاختبار التكديس واختيار الحاوية وتقليل العدد.",
    lines: DEMO_PRODUCTS.map((p) => ({
      productId: p.id,
      sku: p.sku || p.id,
      name: p.nameAr,
      qty: DEMO_QTY[p.id] ?? 10,
    })),
  };

  const rows = loadLoadingShipments().filter((s) => s.id !== DEMO_SHIPMENT_ID);
  saveLoadingShipments([shipment, ...rows]);
  return shipment;
}
