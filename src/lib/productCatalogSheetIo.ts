import * as XLSX from "xlsx";
import { withBrandLinks, type BrandSelection } from "@/components/BrandCascadeSelect";
import { generateNumericBarcode, loadActivityBranches } from "@/lib/activityBranchesStorage";
import {
  categoryPathFromId,
  loadCategoryTree,
  resolveCategoryIdFromPath,
} from "@/lib/categoriesStorage";
import { pinLocalSyncKey } from "@/lib/cloudSync";
import {
  applyProductBranchStocks,
  defaultLocationForBranch,
  resolveProductSku,
  syncCatalogProductToInventory,
} from "@/lib/inventorySync";
import {
  loadCatalog,
  nextCatalogId,
  resolveSaleUnits,
  saveCatalog,
  syncScalarPricesFromLists,
  withSupplierLinks,
  type CatalogProduct,
  type NamedPrice,
  type ProductBranchStock,
  type ProductSupplierLink,
} from "@/lib/productCatalogStorage";
import {
  CATALOG_DATA_SHEET,
  CATALOG_GUIDE_SHEET,
  catalogGuideAoA,
  catalogImportColumns,
  catalogProductsToAoA,
  catalogSheetColumns,
  foldCatalogHeader,
  formatProductCells,
  keepLocalMedia,
  parseCatalogAoa,
  parseProductCells,
  type CatalogSheetSupplier,
  type CatalogSheetValues,
  type ParsedCatalogSheet,
} from "@/lib/productCatalogSheet";
import {
  findBrandByName,
  formatBrandPath,
  loadBrands,
  type BrandTreeNode,
} from "@/lib/productMetaStorage";
import {
  activeSalesGroups,
  ensureDefaultSalesGroups,
  validateAllTierPrices,
  withProductTierPrice,
  withProductTierPurchasePrice,
  type SalesGroup,
} from "@/lib/salesGroupsStorage";
import { receiveStock } from "@/lib/stockMovementsStorage";
import { loadSuppliers, normalizeSupplierCodePrefix, type Supplier } from "@/lib/suppliersStorage";
import { loadWarehouses } from "@/lib/warehouses";

export type CatalogSheetReject = { row: number; sku?: string; message: string };

export type CatalogSheetApplyResult = {
  catalog: CatalogProduct[];
  added: number;
  updated: number;
  rejected: CatalogSheetReject[];
  warnings: string[];
  stockChanged: boolean;
};

function norm(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fold(value: unknown): string {
  return foldCatalogHeader(value);
}

function excelCellText(cell: XLSX.CellObject | undefined): string {
  if (!cell) return "";
  if (cell.t === "n" && cell.v != null && cell.v !== "") return String(cell.v);
  if (cell.t === "b") return cell.v ? "نعم" : "لا";
  if (cell.t === "d" && cell.v instanceof Date) return cell.v.toISOString().slice(0, 10);
  return norm(cell.w ?? cell.v ?? "");
}

function sheetToAoa(sheet: XLSX.WorkSheet): string[][] {
  if (!sheet["!ref"]) return [];
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const aoa: string[][] = [];
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const row: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      row.push(excelCellText(sheet[XLSX.utils.encode_cell({ r, c })]));
    }
    aoa.push(row);
  }
  return aoa;
}

export function workbookToCatalogAoa(wb: XLSX.WorkBook): string[][] {
  const names = wb.SheetNames || [];
  const preferred =
    names.find((n) => fold(n) === fold(CATALOG_DATA_SHEET)) ||
    names.find((n) => fold(n) !== fold(CATALOG_GUIDE_SHEET)) ||
    names[0];
  if (!preferred) return [];
  return sheetToAoa(wb.Sheets[preferred]);
}

export function parseCatalogXlsx(data: ArrayBuffer | Uint8Array): ParsedCatalogSheet {
  const wb = XLSX.read(data, { type: "array", cellDates: true });
  return parseCatalogAoa(workbookToCatalogAoa(wb));
}

export function downloadCatalogXlsx(products: CatalogProduct[], filename = "المنتجات.xlsx") {
  const groups = activeSalesGroups();
  const data = catalogProductsToAoA(products, groups);
  const guide = catalogGuideAoA(groups);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws["!cols"] = catalogSheetColumns(groups).map((c) => ({ wch: Math.min(36, Math.max(14, c.label.length + 4)) }));
  XLSX.utils.book_append_sheet(wb, ws, CATALOG_DATA_SHEET);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(guide), CATALOG_GUIDE_SHEET);
  XLSX.writeFile(wb, filename);
}

function findSupplier(token: string, suppliers: Supplier[]): Supplier | undefined {
  const f = fold(token);
  if (!f) return undefined;
  return (
    suppliers.find((s) => fold(s.name) === f) ||
    suppliers.find((s) => fold(s.id) === f) ||
    suppliers.find((s) => normalizeSupplierCodePrefix(s.codePrefix || "") === normalizeSupplierCodePrefix(token))
  );
}

function resolveSheetSuppliers(rows: CatalogSheetSupplier[]): { links: ProductSupplierLink[]; error?: string } {
  const suppliers = loadSuppliers([]);
  const links: ProductSupplierLink[] = [];
  for (const row of rows) {
    const s = findSupplier(row.name, suppliers);
    if (!s) return { links: [], error: `المورد «${row.name}» مش موجود في صفحة الموردين` };
    const prefix = normalizeSupplierCodePrefix(s.codePrefix || "");
    if (!prefix) return { links: [], error: `المورد «${s.name}» ليس له كود خاص` };
    links.push({
      supplierId: s.id,
      supplierName: s.name,
      codePrefix: prefix,
      productCode: row.code?.trim() || undefined,
      supplierProductName: row.productName,
      originCountry: row.origin,
      primary: row.primary,
      unitIds: s.unitIds?.length ? [...s.unitIds] : undefined,
    });
  }
  return { links };
}

function matchBrandNode(nodes: BrandTreeNode[], name: string): BrandTreeNode | undefined {
  const f = fold(name);
  return nodes.find((n) => fold(n.name) === f);
}

function resolveBrandPath(path: string): BrandSelection {
  const parts = path.split(/\s*←\s*/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return { brandNodeIds: [] };
  const brands = loadBrands([]);
  const root =
    brands.find((b) => fold(b.name) === fold(parts[0])) || findBrandByName(parts[0]);
  if (!root) {
    return { brand: path, brandPath: path, brandNodeIds: [] };
  }
  let nodes = root.children;
  const nodeIds: string[] = [];
  for (const part of parts.slice(1)) {
    const n = matchBrandNode(nodes, part);
    if (!n) break;
    nodeIds.push(n.id);
    nodes = n.children;
  }
  const brandPath = formatBrandPath(root.id, nodeIds, root.name) || path;
  return { brandId: root.id, brandNodeIds: nodeIds, brand: brandPath, brandPath };
}

function resolveCategory(path: string): { categoryId?: string; categoryPath: string; subCategory?: string; subCategory2?: string } {
  const tree = loadCategoryTree();
  const normalized = path.replace(/\s*<-\s*/g, " ← ").replace(/\s*←\s*/g, " ← ").trim();
  const id = resolveCategoryIdFromPath(tree, normalized);
  const parts = normalized.split(" ← ").map((s) => s.trim()).filter(Boolean);
  return {
    categoryId: id,
    categoryPath: id ? categoryPathFromId(tree, id) : normalized,
    subCategory: parts[1],
    subCategory2: parts[2],
  };
}

function resolveBranchStocks(text: string): { stocks: ProductBranchStock[]; error?: string } {
  if (!norm(text)) return { stocks: [] };
  const branches = loadActivityBranches();
  const warehouses = loadWarehouses();
  const stocks: ProductBranchStock[] = [];
  for (const part of text.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean)) {
    const eq = part.indexOf("=");
    if (eq < 0) return { stocks: [], error: `كميات الفروع: الصيغة اسم الفرع=كمية` };
    const left = part.slice(0, eq).trim();
    const right = part.slice(eq + 1).trim();
    const pipe = right.indexOf("|");
    const qtyRaw = pipe >= 0 ? right.slice(0, pipe).trim() : right;
    const whName = pipe >= 0 ? right.slice(pipe + 1).trim() : "";
    const qty = Number(qtyRaw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
    if (!Number.isFinite(qty) || qty < 0) return { stocks: [], error: `كمية فرع غير صالحة «${qtyRaw}»` };
    const br =
      branches.find((b) => fold(b.name) === fold(left)) ||
      branches.find((b) => fold(b.code) === fold(left)) ||
      branches.find((b) => fold(b.id) === fold(left));
    if (!br) return { stocks: [], error: `الفرع «${left}» مش موجود` };
    const whNames = whName ? whName.split(/\s*,\s*/).filter(Boolean) : [];
    const matched = whNames
      .map((token) =>
        warehouses.find(
          (w) =>
            (w.branchId === br.id || br.warehouseIds.includes(w.id)) &&
            (fold(w.name) === fold(token) || fold(w.code) === fold(token) || fold(w.id) === fold(token)),
        ),
      )
      .filter((w): w is NonNullable<typeof w> => Boolean(w));
    const wh = matched[0];
    stocks.push({
      branchId: br.id,
      qty,
      warehouseId: wh?.id,
      warehouseName: wh?.name,
      warehouseIds: matched.length ? matched.map((w) => w.id) : undefined,
    });
  }
  return { stocks };
}

function mergeNamed(existing: NamedPrice[] | undefined, incoming: NamedPrice[] | undefined): NamedPrice[] | undefined {
  if (!incoming) return existing;
  return incoming.map((row) => {
    const prev = (existing || []).find((x) => fold(x.label) === fold(row.label));
    return prev ? { ...row, id: prev.id } : row;
  });
}

function skuKey(v?: string): string {
  return fold(v);
}

function findMatch(
  catalog: CatalogProduct[],
  id: string | undefined,
  sku: string | undefined,
  warehouseSku: string | undefined,
  used: Set<string>,
): CatalogProduct | undefined {
  if (id) {
    const byId = catalog.find((p) => !used.has(p.id) && p.id === id);
    if (byId) return byId;
  }
  const code = skuKey(sku);
  if (code) {
    const bySku = catalog.find(
      (p) => !used.has(p.id) && (skuKey(p.sku) === code || skuKey(p.warehouseSku) === code),
    );
    if (bySku) return bySku;
  }
  const wh = skuKey(warehouseSku);
  if (wh) {
    return catalog.find(
      (p) => !used.has(p.id) && (skuKey(p.warehouseSku) === wh || skuKey(p.sku) === wh),
    );
  }
  return undefined;
}

function blankProduct(id: string): CatalogProduct {
  return {
    id,
    nameAr: "",
    supplierCodes: [],
    barcodes: [],
    unitPiece: "قطعة",
    piecesPerUnit: 1,
    preferredUnit: "قطعة",
    saleMode: "final",
    showInSales: true,
    productType: "single",
    branchIds: [],
    branchStocks: [],
  };
}

function applyValues(
  base: CatalogProduct,
  values: CatalogSheetValues,
  present: Set<string>,
  groups: SalesGroup[],
): { product: CatalogProduct; error?: string } {
  let product: CatalogProduct = { ...base };

  if (present.has("nameAr") && values.nameAr != null) product.nameAr = values.nameAr;
  if (present.has("nameEn")) product.nameEn = values.nameEn || undefined;
  if (present.has("sku") && values.sku != null) product.sku = values.sku || undefined;
  if (present.has("warehouseSku")) product.warehouseSku = values.warehouseSku || undefined;
  if (values.productType) product.productType = values.productType;
  if (values.saleMode) product.saleMode = values.saleMode;

  if (values.suppliers) {
    const resolved = resolveSheetSuppliers(values.suppliers);
    if (resolved.error) return { product, error: resolved.error };
    const withCodes = resolved.links.map((l) => ({
      ...l,
      productCode: l.productCode?.trim() || product.sku || `${l.codePrefix}`,
    }));
    product = withSupplierLinks(product, withCodes);
  }

  if (present.has("barcodes") && values.barcodes) product.barcodes = values.barcodes;
  if (present.has("barcodeType") && values.barcodeType !== undefined) {
    product.barcodeType = values.barcodeType || undefined;
  }
  if (present.has("saleUnits") && values.saleUnits) {
    product.saleUnits = values.saleUnits.length ? values.saleUnits : [{ unitName: "قطعة", piecesPerUnit: 1 }];
  }
  if (present.has("unitPiece")) product.unitPiece = values.unitPiece || product.unitPiece || "قطعة";
  if (present.has("preferredUnit")) product.preferredUnit = values.preferredUnit || undefined;
  if (present.has("piecesPerUnit") && values.piecesPerUnit != null) product.piecesPerUnit = values.piecesPerUnit;
  if (present.has("sideKind")) product.sideKind = values.sideKind ? values.sideKind : undefined;
  if (present.has("sideStock")) product.sideStock = values.sideStock;

  if (present.has("brandPath")) {
    const sel = values.brandPath ? resolveBrandPath(values.brandPath) : { brandNodeIds: [] };
    product = withBrandLinks(product, values.brandPath ? [sel] : [], { pruneEmpty: true });
  }
  if (present.has("categoryPath")) {
    if (values.categoryPath) {
      const cat = resolveCategory(values.categoryPath);
      product.categoryId = cat.categoryId;
      product.categoryPath = cat.categoryPath;
      product.subCategory = cat.subCategory;
      product.subCategory2 = cat.subCategory2;
    } else {
      product.categoryId = undefined;
      product.categoryPath = undefined;
      product.subCategory = undefined;
      product.subCategory2 = undefined;
    }
  }
  if (present.has("originCountry")) product.originCountry = values.originCountry || undefined;
  if (present.has("showInSales") && values.showInSales != null) product.showInSales = values.showInSales;
  if (present.has("notForSale") && values.notForSale != null) product.notForSale = values.notForSale;
  if (present.has("defaultSalePrice") && values.defaultSalePrice != null) {
    product.defaultSalePrice = values.defaultSalePrice;
    product.priceRetail = values.defaultSalePrice;
  }
  if (present.has("lastPurchasePrice") && values.lastPurchasePrice != null) {
    product.lastPurchasePrice = values.lastPurchasePrice;
    product.defaultPurchasePrice = values.lastPurchasePrice;
  }
  if (present.has("lastPurchaseDate")) product.lastPurchaseDate = values.lastPurchaseDate || undefined;
  if (present.has("salePrices") && values.salePrices) {
    product.salePrices = mergeNamed(base.salePrices, values.salePrices);
    product.multiSalePrices = (product.salePrices?.length || 0) > 0;
  }
  if (present.has("purchasePrices") && values.purchasePrices) {
    product.purchasePrices = mergeNamed(base.purchasePrices, values.purchasePrices);
    product.multiPurchasePrices = (product.purchasePrices?.length || 0) > 0;
  }
  if (values.tierSale) {
    for (const g of groups) {
      if (!Object.prototype.hasOwnProperty.call(values.tierSale, g.id)) continue;
      product = withProductTierPrice(product, g, values.tierSale[g.id]);
    }
  }
  if (values.tierPurchase) {
    for (const g of groups) {
      if (!Object.prototype.hasOwnProperty.call(values.tierPurchase, g.id)) continue;
      product = withProductTierPurchasePrice(product, g, values.tierPurchase[g.id]);
    }
  }
  if (present.has("openingQty") && values.openingQty != null) product.openingQty = values.openingQty;
  if (present.has("openingUnitCost") && values.openingUnitCost != null) product.openingUnitCost = values.openingUnitCost;
  if (present.has("openingDate")) product.openingDate = values.openingDate || undefined;
  if (present.has("openingNote")) product.openingNote = values.openingNote || undefined;
  if (present.has("minQtyAlert") && values.minQtyAlert != null) product.minQtyAlert = values.minQtyAlert;
  if (present.has("branchStocks")) {
    const parsed = resolveBranchStocks(values.branchStocksText || "");
    if (parsed.error) return { product, error: parsed.error };
    product.branchStocks = parsed.stocks;
    product.branchIds = parsed.stocks.map((s) => s.branchId);
  }
  if (present.has("description")) product.description = values.description || undefined;
  if (present.has("statement")) product.statement = values.statement || undefined;
  if (present.has("specs")) product.specs = values.specs || undefined;
  if (present.has("weight")) product.weight = values.weight || undefined;
  if (present.has("cartonDetails")) product.cartonDetails = values.cartonDetails || undefined;
  if (present.has("cbm") && values.cbm != null) product.cbm = values.cbm || undefined;
  product.imageUrl = keepLocalMedia(base.imageUrl, values.imageUrl, present.has("imageUrl"));
  product.imageUrl2 = keepLocalMedia(base.imageUrl2, values.imageUrl2, present.has("imageUrl2"));
  product.pdfUrl = keepLocalMedia(base.pdfUrl, values.pdfUrl, present.has("pdfUrl"));
  product.model3dUrl = keepLocalMedia(base.model3dUrl, values.model3dUrl, present.has("model3dUrl"));
  if (present.has("color")) product.color = values.color || undefined;
  if (present.has("packLengthMm")) product.packLengthMm = values.packLengthMm;
  if (present.has("packWidthMm")) product.packWidthMm = values.packWidthMm;
  if (present.has("packHeightMm")) product.packHeightMm = values.packHeightMm;
  if (present.has("packWeightKg")) product.packWeightKg = values.packWeightKg;
  if (present.has("piecesPerCarton")) product.piecesPerCarton = values.piecesPerCarton;
  if (present.has("stackable")) product.stackable = values.stackable;
  if (present.has("fragile")) product.fragile = values.fragile;
  if (present.has("keepUpright")) product.keepUpright = values.keepUpright;
  if (present.has("rotationAllowed")) product.rotationAllowed = values.rotationAllowed;
  if (present.has("maxStackHeightMm")) product.maxStackHeightMm = values.maxStackHeightMm;
  if (present.has("maxWeightAboveKg")) product.maxWeightAboveKg = values.maxWeightAboveKg;
  if (present.has("allowedOrientations")) product.allowedOrientations = values.allowedOrientations;
  if (present.has("measurementSource")) product.measurementSource = values.measurementSource;
  if (present.has("measurementConfidence")) product.measurementConfidence = values.measurementConfidence;
  if (present.has("measurementErrorMm")) product.measurementErrorMm = values.measurementErrorMm;
  if (present.has("comboLines")) product.comboLines = values.comboLines;

  return { product };
}

function normalizeLikeForm(product: CatalogProduct, isNew: boolean): { product: CatalogProduct; error?: string } {
  let next = product;
  if (!next.nameAr?.trim()) return { product: next, error: "اسم المنتج مطلوب" };
  const links = next.supplierLinks?.length ? next.supplierLinks : [];
  if (!links.length) return { product: next, error: "أضف مورداً واحداً على الأقل مع كوده الخاص" };
  if (links.some((l) => !l.codePrefix)) return { product: next, error: "كل مورد لازم يكون له كود خاص" };
  if (!next.sku?.trim()) return { product: next, error: "أدخل كود المنتج" };

  if (!(next.saleUnits?.length)) next.saleUnits = resolveSaleUnits(next);
  next.unitPiece = next.saleUnits[0]?.unitName || next.unitPiece || "قطعة";
  next.piecesPerUnit = next.saleUnits[0]?.piecesPerUnit || next.piecesPerUnit || 1;
  next.warehouseSku = next.warehouseSku?.trim() || next.sku;

  const existingBc = (next.barcodes || []).map((b) => String(b).replace(/\D/g, "")).filter(Boolean);
  if (!existingBc.length) next.barcodes = [generateNumericBarcode(next.sku)];
  else next.barcodes = existingBc;
  next.barcodeType = next.barcodeType || "code128";

  if (next.productType === "combo") {
    next.assemblyLines = next.comboLines;
    next.saleMode = "assembly";
  } else if (!next.comboLines?.length) {
    next.comboLines = undefined;
  }
  if (next.notForSale) next.showInSales = false;
  next = syncScalarPricesFromLists(next);

  const tiersCheck = validateAllTierPrices(next, ensureDefaultSalesGroups().filter((g) => g.active));
  if (!tiersCheck.ok) return { product: next, error: tiersCheck.message };

  if (isNew) next.pendingPlacement = true;
  return { product: next };
}

function applyOpeningOrBranches(product: CatalogProduct, previous: CatalogProduct | undefined, isNew: boolean): CatalogProduct {
  const prevStocks = previous?.branchStocks || [];
  const stocks = (product.branchStocks || []).filter((s) => s.branchId);
  const hasBranchQty = stocks.some((s) => (s.qty || 0) > 0);
  if (hasBranchQty || prevStocks.some((s) => (s.qty || 0) > 0)) {
    return applyProductBranchStocks(product, prevStocks);
  }
  if (!isNew) return product;
  const opening = Math.max(0, Number(product.openingQty) || 0);
  if (opening <= 0) return product;
  const branches = loadActivityBranches();
  const firstBranch = (product.branchIds || [])[0] || branches.find((b) => b.isActive)?.id || branches[0]?.id;
  const loc = firstBranch
    ? defaultLocationForBranch(firstBranch)
    : (() => {
        const w = loadWarehouses()[0];
        return w
          ? { warehouseId: w.id, warehouseCode: w.code, warehouseName: w.name, roomName: "غير محدد", bayName: "غير محدد", columnName: "عمود 1", shelfName: "غير محدد" }
          : null;
      })();
  if (!loc) throw new Error("لا يوجد مخزن لإضافة الكمية — أضف مخزناً أو فرعاً أولاً");
  receiveStock({
    sku: resolveProductSku(product),
    productName: product.nameAr,
    qty: opening,
    refType: "opening",
    refId: `OPEN-${product.id}`,
    warehouseId: loc.warehouseCode || loc.warehouseId,
    warehouseName: loc.warehouseName,
    roomName: "غير محدد",
    bayName: "غير محدد",
    columnName: loc.columnName || "عمود 1",
    shelfName: "غير محدد",
    salePrice: product.priceRetail ?? product.defaultSalePrice,
    category: product.categoryPath || product.subCategory || "غير مصنف",
    unit: product.unitPiece || product.preferredUnit || "قطعة",
    note: "كمية افتتاحية من شيت المنتجات — بانتظار التسكين",
  });
  return { ...product, pendingPlacement: true };
}

function lookupComboName(
  sku: string,
  catalog: CatalogProduct[],
  incoming: CatalogProduct[],
): CatalogProduct | undefined {
  const k = skuKey(sku);
  return (
    incoming.find((p) => skuKey(p.sku) === k || skuKey(p.warehouseSku) === k || skuKey(p.id) === k) ||
    catalog.find((p) => skuKey(p.sku) === k || skuKey(p.warehouseSku) === k || skuKey(p.id) === k)
  );
}

export function applyCatalogSheetRows(
  aoa: unknown[][],
  existing: CatalogProduct[] = loadCatalog([]),
): CatalogSheetApplyResult {
  const groups = ensureDefaultSalesGroups();
  const parsed = parseCatalogAoa(aoa, groups);
  const present = new Set(parsed.presentKeys);
  const rejected: CatalogSheetReject[] = [];
  const warnings = parsed.unknownHeaders
    .filter((h) => fold(h) !== fold("البيانات المقبولة") && fold(h) !== fold("المرفوضة"))
    .map((h) => `عنوان غير معروف وتجاهلناه: ${h}`);

  if (!present.has("sku") && !present.has("nameAr") && !present.has("id")) {
    return {
      catalog: existing,
      added: 0,
      updated: 0,
      rejected: [{ row: 1, message: "ملف المنتجات غير معروف — صدّر الشيت من صفحة جميع المنتجات أولاً" }],
      warnings,
      stockChanged: false,
    };
  }

  const usedIds = new Set<string>();
  const seenSku = new Map<string, number>();
  const seenId = new Map<string, number>();
  const accepted: Array<{
    line: number;
    isNew: boolean;
    previous?: CatalogProduct;
    product: CatalogProduct;
    present: Set<string>;
    values: CatalogSheetValues;
  }> = [];

  for (const row of parsed.rows) {
    const parsedCells = parseProductCells(row.cells, present, groups);
    if (parsedCells.errors.length) {
      rejected.push({
        row: row.line,
        sku: parsedCells.values.sku,
        message: parsedCells.errors[0],
      });
      warnings.push(...parsedCells.warnings.map((w) => `صف ${row.line}: ${w}`));
      continue;
    }
    warnings.push(...parsedCells.warnings.map((w) => `صف ${row.line}: ${w}`));
    const values = parsedCells.values;
    const sku = values.sku ?? (present.has("sku") ? "" : undefined);
    const id = values.id || undefined;

    if (present.has("sku") && !sku) {
      rejected.push({ row: row.line, message: "كود المنتج مطلوب" });
      continue;
    }
    if (present.has("nameAr") && !values.nameAr) {
      rejected.push({ row: row.line, sku, message: "اسم المنتج مطلوب" });
      continue;
    }

    if (id) {
      const prevLine = seenId.get(id);
      if (prevLine) {
        rejected.push({ row: row.line, sku, message: `معرف النظام مكرر مع صف ${prevLine}` });
        continue;
      }
      seenId.set(id, row.line);
    }
    if (sku) {
      const prevLine = seenSku.get(skuKey(sku));
      if (prevLine) {
        rejected.push({ row: row.line, sku, message: `كود المنتج مكرر مع صف ${prevLine}` });
        continue;
      }
      seenSku.set(skuKey(sku), row.line);
    }

    const matched = findMatch(existing, id, sku, values.warehouseSku, usedIds);
    const isNew = !matched;
    if (matched) usedIds.add(matched.id);

    if (!isNew && sku) {
      const clash = existing.find((p) => p.id !== matched.id && (skuKey(p.sku) === skuKey(sku) || skuKey(p.warehouseSku) === skuKey(sku)));
      if (clash) {
        rejected.push({ row: row.line, sku, message: `الكود مستخدم في المنتج «${clash.nameAr}»` });
        continue;
      }
    }
    if (isNew && sku) {
      const clash = existing.find((p) => !usedIds.has(p.id) && (skuKey(p.sku) === skuKey(sku) || skuKey(p.warehouseSku) === skuKey(sku)));
      if (clash) {
        rejected.push({ row: row.line, sku, message: `الكود مستخدم في المنتج «${clash.nameAr}»` });
        continue;
      }
    }
    if (id && isNew) {
      const taken = existing.find((p) => p.id === id);
      if (taken) {
        rejected.push({ row: row.line, sku, message: "معرف النظام يتصادم مع منتج موجود" });
        continue;
      }
    }

    const base = matched ? { ...matched } : blankProduct(id && !existing.some((p) => p.id === id) ? id : nextCatalogId([...existing, ...accepted.map((a) => a.product)]));
    const applied = applyValues(base, values, present, groups);
    if (applied.error) {
      rejected.push({ row: row.line, sku, message: applied.error });
      continue;
    }
    const normalized = normalizeLikeForm(applied.product, isNew);
    if (normalized.error) {
      rejected.push({ row: row.line, sku, message: normalized.error });
      continue;
    }
    accepted.push({
      line: row.line,
      isNew,
      previous: matched,
      product: normalized.product,
      present,
      values,
    });
  }

  for (const row of accepted) {
    if (row.product.productType !== "combo" || !row.present.has("comboLines")) continue;
    const incoming = accepted.map((a) => a.product);
    const nextLines = (row.product.comboLines || []).map((line) => {
      const hit = lookupComboName(line.sku, existing, incoming);
      return hit
        ? { ...line, sku: hit.sku || hit.warehouseSku || hit.id, name: hit.nameAr, productId: hit.id }
        : line;
    });
    const missing = nextLines.find((l) => !lookupComboName(l.sku, existing, incoming));
    if (missing) {
      rejected.push({ row: row.line, sku: row.product.sku, message: `مكون الكومبو «${missing.sku}» مش في الكتالوج` });
      row.product = { ...row.product, comboLines: nextLines };
    } else {
      row.product = { ...row.product, comboLines: nextLines, assemblyLines: nextLines };
    }
  }

  const comboRejected = new Set(rejected.filter((r) => r.message.includes("كومبو")).map((r) => r.row));
  const kept = accepted.filter((a) => !comboRejected.has(a.line));

  const byId = new Map(existing.map((p) => [p.id, p]));
  for (const row of kept) byId.set(row.product.id, row.product);
  let catalog = Array.from(byId.values());
  saveCatalog(catalog);

  let stockChanged = false;
  for (const row of kept) {
    const stocksPresent = row.present.has("branchStocks") || (row.isNew && row.present.has("openingQty"));
    if (!stocksPresent && !row.isNew) {
      syncCatalogProductToInventory(row.product);
      continue;
    }
    try {
      const next = applyOpeningOrBranches(row.product, row.previous, row.isNew);
      if (next !== row.product) stockChanged = true;
      row.product = next;
      byId.set(next.id, next);
      if (!row.isNew) syncCatalogProductToInventory(next);
    } catch (e) {
      rejected.push({
        row: row.line,
        sku: row.product.sku,
        message: e instanceof Error ? e.message : "تعذر توزيع الكميات على الفروع",
      });
    }
  }

  catalog = Array.from(byId.values());
  saveCatalog(catalog);

  pinLocalSyncKey("erp_product_catalog_v1");
  if (stockChanged) {
    pinLocalSyncKey("erp_inventory_v1");
    pinLocalSyncKey("erp_stock_movements_v1");
  }

  return {
    catalog,
    added: kept.filter((k) => k.isNew).length,
    updated: kept.filter((k) => !k.isNew).length,
    rejected,
    warnings,
    stockChanged,
  };
}

export function applyCatalogSheetBuffer(data: ArrayBuffer | Uint8Array): CatalogSheetApplyResult {
  const aoa = workbookToCatalogAoa(XLSX.read(data, { type: "array", cellDates: true }));
  return applyCatalogSheetRows(aoa);
}

/** تصدير صف واحد كسجل خلايا — مفيد للاختبارات */
export function productSheetRecord(p: CatalogProduct, groups?: SalesGroup[]): Record<string, string> {
  return formatProductCells(p, groups);
}

export { catalogImportColumns };
