import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight, Plus, Trash2, ChevronDown, ChevronUp, Edit } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { FormCard } from "@/components/FormCard";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  loadCatalog,
  upsertCatalogProduct,
  DEFAULT_CATALOG,
  nextCatalogId,
  deleteCatalogProduct,
  BARCODE_TYPE_OPTIONS,
  resolveSupplierLinks,
  withSupplierLinks,
  resolveSaleUnits,
  applyCartonShippingFromSaleUnits,
  syncScalarPricesFromLists,
  normalizeNamedPrices,
  normalizeColorVariants,
  withProductMultiPrices,
  resolveStockEntryMode,
  isBranchStockSelected,
  isWarehouseStockSelected,
  toggleBranchStockBranch,
  toggleBranchStockWarehouse,
  setBranchStockQty,
  resolveStockWarehouseIds,
  type CatalogProduct,
  type AssemblyLine,
  type ProductSupplierLink,
  type ProductSaleUnit,
  type ProductBranchStock,
} from "@/lib/productCatalogStorage";
import { ProductShippingFields } from "@/components/container3d/ProductShippingFields";
import { NamedPricesEditor } from "@/components/NamedPricesEditor";
import { ProductColorVariantsEditor } from "@/components/ProductColorVariantsEditor";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  categoryPathFromId,
  categoryCodeSegment,
  composeCategoryCode,
  findCategoryNode,
  loadCategoryTree,
} from "@/lib/categoriesStorage";
import { CategoryCascadeSelect } from "@/components/CategoryCascadeSelect";
import { loadUnits, loadBrands, unitLabelsForIds, type ProductUnit } from "@/lib/productMetaStorage";
import {
  loadSuppliers,
  peekSupplierProductCode,
  type Supplier,
} from "@/lib/suppliersStorage";
import {
  loadSalesGroups,
  ensureDefaultSalesGroups,
  getProductTierPrice,
  getProductTierPurchasePrice,
  withProductTierPrice,
  withProductTierPurchasePrice,
  validateAllTierPrices,
  type SalesGroup,
} from "@/lib/salesGroupsStorage";
import {
  syncCatalogProductToInventory,
  applyProductBranchStocks,
  resolveProductSku,
  defaultLocationForBranch,
} from "@/lib/inventorySync";
import { getUnplacedQty, receiveStock } from "@/lib/stockMovementsStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { SearchableSelect } from "@/components/SearchableSelect";
import { MultiBrandCascadeSelect, resolveBrandLinks, withBrandLinks } from "@/components/BrandCascadeSelect";
import { loadActivityBranches, generateNumericBarcode } from "@/lib/activityBranchesStorage";
import {
  loadSideKinds,
  newSideKindId,
  saveSideKinds,
  sideKindTitle,
  sideLabels,
  type SideKind,
} from "@/lib/sideKindsStorage";
import { formatBrandPath } from "@/lib/productMetaStorage";

function readFileAsDataUrl(file: File, kind: "image" | "pdf"): Promise<string> {
  return new Promise((resolve, reject) => {
    if (kind === "image" && !file.type.startsWith("image/")) {
      reject(new Error("الملف يجب أن يكون صورة"));
      return;
    }
    if (kind === "pdf" && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      reject(new Error("الملف يجب أن يكون PDF"));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error("حجم الملف كبير — الحد الأقصى تقريباً 4 ميجا"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("تعذر قراءة الملف"));
    reader.readAsDataURL(file);
  });
}

function readImageAsDataUrl(file: File): Promise<string> {
  return readFileAsDataUrl(file, "image");
}

function supplierOriginCountry(s?: Pick<Supplier, "country" | "nation"> | null): string {
  return String(s?.country || s?.nation || "").trim();
}

function mergeSupplierUnitsIntoProduct(
  product: CatalogProduct,
  unitIds: string[],
  catalog: ProductUnit[],
): CatalogProduct {
  if (!unitIds.length) return product;
  const existing = resolveSaleUnits(product);
  const names = new Set(existing.map((u) => u.unitName));
  const extra: ProductSaleUnit[] = [];
  for (const id of unitIds) {
    const unit = catalog.find((u) => u.id === id);
    if (!unit || names.has(unit.name)) continue;
    names.add(unit.name);
    extra.push({ unitName: unit.name, piecesPerUnit: Math.max(1, unit.piecesPerUnit || 1) });
  }
  if (!extra.length) return product;
  const saleUnits = [...existing, ...extra];
  return {
    ...product,
    saleUnits,
    preferredUnit: product.preferredUnit || saleUnits[0]?.unitName,
    unitPiece: product.unitPiece || saleUnits[0]?.unitName || product.unitPiece,
  };
}

function branchIdForWarehouse(
  warehouse: { id: string; branchId?: string },
  branches: { id: string; warehouseIds: string[] }[],
): string | undefined {
  if (warehouse.branchId && branches.some((b) => b.id === warehouse.branchId)) return warehouse.branchId;
  return branches.find((b) => b.warehouseIds.includes(warehouse.id))?.id;
}

export default function ProductFormPage() {
  const navigate = useNavigate();
  // كل useMatch في متغيّر مستقل — الدمج بـ || يقصر الدائرة ويغيّر عدد الـ hooks بين المسارات
  const newProductMatch = useMatch({ path: "/products/new", end: true });
  const newCatalogMatch = useMatch({ path: "/warehouse/catalog/new", end: true });
  const editProductMatch = useMatch({ path: "/products/:productId/edit", end: true });
  const editCatalogMatch = useMatch({ path: "/warehouse/catalog/:productId/edit", end: true });
  const isNew = !!newProductMatch || !!newCatalogMatch;
  const editMatch = editProductMatch || editCatalogMatch;
  const productId = editMatch?.params.productId;

  const [ready, setReady] = useState(false);
  const [p, setP] = useState<CatalogProduct | null>(null);
  const [comboPick, setComboPick] = useState("");
  const [supplierPick, setSupplierPick] = useState("");
  const [unitRows, setUnitRows] = useState<ProductUnit[]>(() => loadUnits());
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => loadSuppliers());
  const [showExtraDetails, setShowExtraDetails] = useState(false);
  const [priceStockOpen, setPriceStockOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [sideKinds, setSideKinds] = useState<SideKind[]>(() => loadSideKinds());
  const [sideKindEdit, setSideKindEdit] = useState<{
    mode: "create" | "edit";
    id?: string;
    labelA: string;
    labelB: string;
  } | null>(null);
  /** كميات الفروع قبل التعديل — لحساب الفرق عند الحفظ */
  const [prevBranchStocks, setPrevBranchStocks] = useState<ProductBranchStock[]>([]);

  const brands = useMemo(() => loadBrands(), [ready]);
  const [warehousesAll, setWarehousesAll] = useState(() => loadWarehouses());
  const [activityBranches, setActivityBranches] = useState(() =>
    loadActivityBranches().filter((b) => b.isActive)
  );
  useEffect(() => {
    const reload = () => {
      setWarehousesAll(loadWarehouses());
      setActivityBranches(loadActivityBranches().filter((b) => b.isActive));
    };
    reload();
    const reloadSides = () => setSideKinds(loadSideKinds());
    const reloadUnits = () => {
      setUnitRows(loadUnits());
      setSuppliers(loadSuppliers());
    };
    window.addEventListener("erp-activity-branches-updated", reload);
    window.addEventListener("erp-side-kinds-updated", reloadSides);
    window.addEventListener("erp-units-changed", reloadUnits);
    window.addEventListener("erp-cloud-data-updated", reload);
    window.addEventListener("erp-cloud-data-updated", reloadSides);
    window.addEventListener("erp-cloud-data-updated", reloadUnits);
    return () => {
      window.removeEventListener("erp-activity-branches-updated", reload);
      window.removeEventListener("erp-side-kinds-updated", reloadSides);
      window.removeEventListener("erp-units-changed", reloadUnits);
      window.removeEventListener("erp-cloud-data-updated", reload);
      window.removeEventListener("erp-cloud-data-updated", reloadSides);
      window.removeEventListener("erp-cloud-data-updated", reloadUnits);
    };
  }, [ready]);
  const [salesGroupsTick, setSalesGroupsTick] = useState(0);
  const salesGroups = useMemo(() => {
    void salesGroupsTick;
    return ensureDefaultSalesGroups().filter((g) => g.active);
  }, [salesGroupsTick, ready]);
  const catalogProducts = useMemo(() => loadCatalog(DEFAULT_CATALOG), [ready, p?.comboLines?.length]);

  const supplierLinks = useMemo(() => (p ? resolveSupplierLinks(p) : []), [p]);

  useEffect(() => {
    setSuppliers(loadSuppliers());
  }, [ready, supplierPick]);

  useEffect(() => {
    setUnitRows(loadUnits());
  }, [ready]);

  const saveSideKindDialog = () => {
    if (!p || !sideKindEdit) return;
    const labelA = sideKindEdit.labelA.trim();
    const labelB = sideKindEdit.labelB.trim();
    if (!labelA || !labelB) {
      toast.error("اكتب اسم الجانبين");
      return;
    }
    const rows = loadSideKinds();
    if (sideKindEdit.mode === "create") {
      const id = newSideKindId();
      saveSideKinds([...rows, { id, labelA, labelB }]);
      setP({ ...p, sideKind: id, sideStock: p.sideStock || { a: 0, b: 0 } });
      toast.success(`تمت إضافة «${labelA} و ${labelB}»`);
    } else {
      const id = sideKindEdit.id;
      if (!id) return;
      saveSideKinds(rows.map((row) => (row.id === id ? { ...row, labelA, labelB } : row)));
      toast.success("تم تعديل نوع الجانب");
    }
    setSideKindEdit(null);
  };

  const applyUnit = (unitName: string) => {
    if (!p) return;
    const unit = unitRows.find((u) => u.name === unitName);
    setP({
      ...p,
      unitPiece: unitName,
      preferredUnit: p.preferredUnit || unitName,
      unitId: unit?.id,
      piecesPerUnit: unit?.piecesPerUnit ?? 1,
    });
  };

  const sumComboPrices = (lines: AssemblyLine[]) => {
    let sale = 0;
    let purchase = 0;
    for (const line of lines) {
      const cp = catalogProducts.find((x) => x.id === line.productId || x.sku === line.sku);
      const qty = Math.max(1, line.qty || 1);
      const unitSale = cp?.defaultSalePrice ?? cp?.priceRetail ?? 0;
      const unitBuy = cp?.defaultPurchasePrice ?? cp?.lastPurchasePrice ?? 0;
      sale += unitSale * qty;
      purchase += unitBuy * qty;
    }
    return { sale, purchase };
  };

  const setCombo = (lines: AssemblyLine[], rollupPrices = true) =>
    setP((prev) => {
      if (!prev) return prev;
      const next: CatalogProduct = { ...prev, comboLines: lines, assemblyLines: lines };
      if (rollupPrices && lines.length > 0) {
        const { sale, purchase } = sumComboPrices(lines);
        if (sale > 0) next.defaultSalePrice = Math.round(sale * 100) / 100;
        if (purchase > 0) {
          next.defaultPurchasePrice = Math.round(purchase * 100) / 100;
          next.lastPurchasePrice = next.defaultPurchasePrice;
        }
      }
      return next;
    });

  const addToCombo = (cp: CatalogProduct) => {
    if (!p) return;
    const sku = cp.sku || cp.id;
    if ((p.comboLines ?? []).some((l) => l.productId === cp.id || l.sku === sku)) {
      toast.error("المنتج مضاف بالفعل للتجميع");
      return;
    }
    setCombo([...(p.comboLines ?? []), { productId: cp.id, sku, name: cp.nameAr, qty: 1 }]);
    toast.success(`تمت إضافة «${cp.nameAr}» — أسعار الشراء والبيع تتجمع تلقائياً`);
  };

  const comboSuggestions = useMemo(() => {
    if (!p || p.productType !== "combo") return [] as CatalogProduct[];
    const used = new Set((p.comboLines ?? []).flatMap((l) => [l.productId, l.sku].filter(Boolean) as string[]));
    used.add(p.id);
    if (p.sku) used.add(p.sku);

    const available = catalogProducts.filter(
      (cp) =>
        cp.id !== p.id &&
        !used.has(cp.id) &&
        !(cp.sku && used.has(cp.sku)) &&
        cp.productType !== "combo"
    );

    const score = (cp: CatalogProduct) => {
      let s = 0;
      if (p.categoryId && cp.categoryId === p.categoryId) s += 100;
      if (p.categoryPath && cp.categoryPath === p.categoryPath) s += 80;
      if (p.categoryPath && cp.categoryPath?.startsWith(p.categoryPath.split(" ← ")[0] || "___")) s += 40;
      if (
        (p.brandId && cp.brandId && p.brandId === cp.brandId) ||
        (p.brandPath && cp.brandPath && p.brandPath === cp.brandPath) ||
        (p.brand && cp.brand && p.brand === cp.brand)
      )
        s += 30;
      if (p.supplierId && cp.supplierId === p.supplierId) s += 20;
      if (resolveSupplierLinks(p).some((l) => l.supplierId === cp.supplierId || resolveSupplierLinks(cp).some((x) => x.supplierId === l.supplierId))) s += 15;
      return s;
    };

    return [...available].sort((a, b) => score(b) - score(a) || a.nameAr.localeCompare(b.nameAr, "ar"));
  }, [p, catalogProducts]);

  const relatedSuggestions = comboSuggestions.filter((cp) => {
    if (!p) return false;
    if (p.categoryId && cp.categoryId === p.categoryId) return true;
    if (p.categoryPath && cp.categoryPath === p.categoryPath) return true;
    if (p.brandId && cp.brandId && p.brandId === cp.brandId) return true;
    if (p.brandPath && cp.brandPath && p.brandPath === cp.brandPath) return true;
    if (p.brand && cp.brand && p.brand === cp.brand) return true;
    if (p.supplierId && cp.supplierId === p.supplierId) return true;
    return false;
  });
  const otherSuggestions = comboSuggestions.filter((cp) => !relatedSuggestions.includes(cp));

  useEffect(() => {
    const rows = loadCatalog(DEFAULT_CATALOG);
    if (isNew) {
      setP((prev) => {
        if (prev && !productId) return prev;
        return {
          id: nextCatalogId(rows),
          nameAr: "",
          supplierCodes: [],
          barcodes: [],
          unitPiece: "قطعة",
          piecesPerUnit: 1,
          preferredUnit: "قطعة",
          packKind: "piece",
          saleUnits: [{ unitName: "قطعة", piecesPerUnit: 1 }],
          saleMode: "final",
          showInSales: true,
          assemblyLines: [],
          comboLines: [],
          productType: "single",
          branchIds: [],
          branchStocks: [],
          stockEntryMode: "via_purchase",
        };
      });
      setPrevBranchStocks((prev) => (prev.length ? prev : []));
      setReady(true);
      return;
    }
    if (!productId) return;
    const row = rows.find((r) => r.id === productId);
    if (!row) {
      toast.error("المنتج غير موجود");
      navigate("/products/all", { replace: true });
      return;
    }
    const stocks: ProductBranchStock[] =
      row.branchStocks?.length
        ? row.branchStocks.map((s) => ({ ...s }))
        : (row.branchIds || []).map((id) => ({ branchId: id, qty: 0 }));
    setP({
      ...row,
      supplierCodes: [...(row.supplierCodes || [])],
      supplierLinks: resolveSupplierLinks(row),
      barcodes: [...(row.barcodes || [])],
      assemblyLines: row.assemblyLines ? [...row.assemblyLines] : [],
      comboLines: row.comboLines ? [...row.comboLines] : row.productType === "combo" ? [...(row.assemblyLines || [])] : [],
      piecesPerUnit:
        row.piecesPerUnit ??
        loadUnits().find((u) => u.name === row.unitPiece)?.piecesPerUnit ??
        1,
      branchStocks: stocks,
      branchIds: stocks.map((s) => s.branchId),
    });
    setPrevBranchStocks(stocks.map((s) => ({ ...s })));
    setReady(true);
  }, [isNew, productId, navigate]);

  const addSupplierLink = (supplierId: string) => {
    if (!p) return;
    const freshSuppliers = loadSuppliers();
    setSuppliers(freshSuppliers);
    const sup = freshSuppliers.find((s) => s.id === supplierId);
    if (!sup) return;
    if (!sup.codePrefix?.trim()) {
      toast.error("هذا المورد ليس له كود خاص — أضفه من صفحة الموردين أولاً (مثال: et123)");
      return;
    }
    const current = resolveSupplierLinks(p);
    if (current.some((l) => l.supplierId === supplierId)) {
      toast.error("المورد مضاف بالفعل");
      return;
    }
    let suggested = "";
    try {
      suggested = peekSupplierProductCode(sup.id);
    } catch {
      suggested = "";
    }
    const originCountry = supplierOriginCountry(sup) || undefined;
    const link: ProductSupplierLink = {
      supplierId: sup.id,
      supplierName: sup.name,
      codePrefix: sup.codePrefix.trim().toLowerCase(),
      productCode: p.sku || suggested || undefined,
      originCountry,
      primary: current.length === 0,
      unitIds: [...(sup.unitIds || [])],
    };
    const nextLinks = [...current, link];
    const next = mergeSupplierUnitsIntoProduct(withSupplierLinks(p, nextLinks), link.unitIds || [], unitRows);
    if (!next.originCountry || current.length === 0) {
      next.originCountry = originCountry;
    }
    // اقترح العلامة من علامات المورد إن وُجدت
    if (!next.brandId && !next.brand && sup.brandIds?.length) {
      const b = brands.find((x) => x.id === sup.brandIds![0]);
      if (b) {
        next.brandId = b.id;
        next.brand = b.name;
        next.brandPath = b.name;
        next.brandNodeIds = [];
      }
    }
    setP(next);
    toast.success(`تم إضافة المورد «${sup.name}»`);
    setSupplierPick("");
  };

  const removeSupplierLink = (supplierId: string) => {
    if (!p) return;
    const nextLinks = resolveSupplierLinks(p).filter((l) => l.supplierId !== supplierId);
    const primary = nextLinks[0];
    const originCountry = primary
      ? supplierOriginCountry(suppliers.find((s) => s.id === primary.supplierId)) || primary.originCountry
      : undefined;
    setP({ ...withSupplierLinks(p, nextLinks), originCountry });
  };

  const setPrimarySupplier = (supplierId: string) => {
    if (!p) return;
    const current = resolveSupplierLinks(p);
    const primary = current.find((l) => l.supplierId === supplierId);
    if (!primary) return;
    const rest = current.filter((l) => l.supplierId !== supplierId);
    const originCountry =
      supplierOriginCountry(suppliers.find((s) => s.id === primary.supplierId)) || primary.originCountry;
    setP({ ...withSupplierLinks(p, [primary, ...rest]), originCountry });
    toast.success("تم تعيين المورد الرئيسي");
  };

  const save = async () => {
    if (!p?.nameAr.trim()) {
      toast.error("اسم المنتج مطلوب");
      return;
    }
    let product: CatalogProduct = withSupplierLinks(p, resolveSupplierLinks(p));
    let links = resolveSupplierLinks(product);
    if (!links.length && isNew) {
      toast.error("أضف مورداً واحداً على الأقل مع كوده الخاص");
      return;
    }
    const fallbackPrefix =
      (product.sku || product.warehouseSku || "sup").replace(/[^a-zA-Z0-9]+/g, "").slice(0, 12).toLowerCase() ||
      "sup";
    links = links.map((l) => ({
      ...l,
      codePrefix: (l.codePrefix || fallbackPrefix).trim().toLowerCase() || fallbackPrefix,
    }));
    product = withSupplierLinks(
      product,
      links.map((l) => {
        const sup = suppliers.find((s) => s.id === l.supplierId);
        return {
          ...l,
          originCountry: supplierOriginCountry(sup) || l.originCountry,
          unitIds: [...(sup?.unitIds || [])],
        };
      }),
    );
    links = resolveSupplierLinks(product);
    for (const l of links) {
      product = mergeSupplierUnitsIntoProduct(product, l.unitIds || [], unitRows);
    }
    const primarySup = suppliers.find((s) => s.id === product.supplierLinks?.[0]?.supplierId);
    product.originCountry =
      supplierOriginCountry(primarySup) || product.supplierLinks?.[0]?.originCountry || product.originCountry || undefined;
    if (!(product.saleUnits?.length)) {
      product.saleUnits = resolveSaleUnits(product);
    }
    product = applyCartonShippingFromSaleUnits(product, product.saleUnits, "fill-empty");
    const primaryUnit =
      product.saleUnits.find((u) => u.unitName === product.preferredUnit) || product.saleUnits[0];
    if (primaryUnit) {
      product.preferredUnit = primaryUnit.unitName;
      product.unitPiece = primaryUnit.unitName;
      product.piecesPerUnit = primaryUnit.piecesPerUnit || 1;
    } else {
      product.unitPiece = product.unitPiece || "قطعة";
      product.piecesPerUnit = product.piecesPerUnit || 1;
    }
    if (product.sideKind) {
      const names = (product.saleUnits || []).map((u) => u.unitName);
      if (!product.sideUnit || (names.length && !names.includes(product.sideUnit))) {
        product.sideUnit = product.preferredUnit || names[0] || product.unitPiece;
      }
      if (!product.sideStock) product.sideStock = { a: 0, b: 0 };
    } else {
      product.sideKind = undefined;
      product.sideUnit = undefined;
      product.sideStock = undefined;
    }

    if (categoryCode) {
      const segment = categoryCodeSegment(categoryCode, product.sku);
      if (!segment) {
        if (isNew) {
          toast.error("اكتب كود المنتج بعد كود التصنيف");
          return;
        }
      } else {
        product.sku = composeCategoryCode(categoryCode, segment);
        product.warehouseSku = product.warehouseSku?.trim() || product.sku;
      }
    }
    if (!product.sku?.trim()) {
      if (isNew) {
        toast.error("اختَر التصنيف ثم اكتب كود المنتج");
        return;
      }
      product.sku = product.warehouseSku?.trim() || product.id;
    }
    {
      const tiersCheck = validateAllTierPrices(product, ensureDefaultSalesGroups().filter((g) => g.active));
      if (!tiersCheck.ok) {
        toast.error(tiersCheck.message);
        return;
      }
    }
    // كود المنتج يدوي — أكواد المورد تُحفظ كما أدخلها المستخدم أو تُقترح دون فرض
    const withCodes = links.map((l) => ({
      ...l,
      productCode: l.productCode?.trim() || product.sku || `${l.codePrefix}`,
    }));
    product = withSupplierLinks(product, withCodes);
    product.supplierCodes = withCodes.map((l) => l.productCode || l.codePrefix).filter(Boolean);
    product.warehouseSku = product.warehouseSku?.trim() || product.sku;
    // باركود رقمي تلقائي Code 128
    const existingBc = (product.barcodes || []).map((b) => b.replace(/\D/g, "")).filter(Boolean);
    if (!existingBc.length) {
      product.barcodes = [generateNumericBarcode(product.sku)];
    } else {
      product.barcodes = existingBc;
    }
    product.barcodeType = product.barcodeType || "code128";
    // توحيد مسار العلامة للبحث والعرض في كل النظام (احذف الصفوف الفارغة عند الحفظ فقط)
    {
      const links = resolveBrandLinks(product);
      product = withBrandLinks({ ...product }, links, { pruneEmpty: true }) as CatalogProduct;
      if (product.brandId) {
        product.brandPath = formatBrandPath(product.brandId, product.brandNodeIds, product.brand);
        product.brand = product.brandPath || product.brand;
      }
    }
    if (product.categoryId) {
      product.categoryPath = categoryPathFromId(loadCategoryTree(), product.categoryId);
    }
    if (product.productType === "combo") {
      product.assemblyLines = product.comboLines;
      product.saleMode = "assembly";
    }
    if (product.notForSale) {
      product.showInSales = false;
    }

    if (product.productType === "variant") {
      product = withProductMultiPrices(product, true);
    }
    if (product.multiPurchasePrices) {
      product.purchasePrices = normalizeNamedPrices(product.purchasePrices);
    }
    if (product.multiColor) {
      product.colorVariants = normalizeColorVariants(product.colorVariants);
      if (!product.colorVariants.length) {
        toast.error("أضف لوناً واحداً على الأقل واكتب اسمه");
        return;
      }
      product.color = product.colorVariants.map((row) => row.name).join("، ");
    }
    if (product.multiSalePrices) {
      product.salePrices = normalizeNamedPrices(product.salePrices);
    }
    product = syncScalarPricesFromLists(product);

    // توحيد فروع المخزن + الكميات
    const stocks = (product.branchStocks || [])
      .filter((s) => s.branchId)
      .map((s) => ({
        ...s,
        qty: Math.max(0, Number(s.qty) || 0),
      }));
    product.branchStocks = stocks;
    product.branchIds = [...new Set(stocks.map((s) => s.branchId))];

    const stockMode = resolveStockEntryMode(product);
    product.stockEntryMode = stockMode;
    product.showInSales = product.notForSale ? false : product.showInSales !== false;

    const hasBranch = stocks.length > 0;
    const hasBranchQty = stockMode === "on_hand" && stocks.some((s) => s.qty > 0);
    const opening = stockMode === "on_hand" ? Math.max(0, Number(product.openingQty) || 0) : 0;
    const goToPlacement = isNew && stockMode === "on_hand" && hasBranch && (hasBranchQty || opening > 0);

    if (isNew && stockMode === "on_hand" && !hasBranch) {
      toast.error("اختَر فرع نشاط عشان تسكن الكمية في المخزن");
      return;
    }
    if (isNew && stockMode === "on_hand" && !hasBranchQty && opening <= 0) {
      toast.error("أدخل الكمية على الفرع أو في خانة الكمية الفعلية");
      return;
    }

    try {
      if (goToPlacement && (hasBranchQty || prevBranchStocks.some((s) => (s.qty || 0) > 0))) {
        product = applyProductBranchStocks(product, prevBranchStocks);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر توزيع الكميات على الفروع");
      return;
    }

    try {
      if (isNew) {
        if (stockMode === "via_purchase") {
          product.openingQty = 0;
          product.branchStocks = stocks.map((s) => ({ ...s, qty: 0 }));
          product.pendingPlacement = false;
        } else {
          product.pendingPlacement = true;
          if (opening > 0 && !hasBranchQty) {
            product.openingQty = opening;
          }
        }
        await upsertCatalogProduct(product);

        if (goToPlacement && opening > 0 && !hasBranchQty) {
          try {
            const loc = defaultLocationForBranch(stocks[0].branchId, stocks[0].warehouseId);
            if (!loc) {
              toast.error("تم حفظ المنتج — اربط مخزناً بالفرع عشان تقدر تسكن الكمية");
              navigate("/products/all");
              return;
            }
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
              note: "كمية فعلية — بانتظار التسكين",
            });
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "تم الحفظ لكن تعذّر إضافة الكمية للمخزون");
          }
        }

        toast.success(
          goToPlacement
            ? `تم حفظ «${product.nameAr}» — حدّد مكانه من تسكين المنتجات`
            : `تم حفظ «${product.nameAr}» في المنتجات بدون كمية — أضف الكمية لاحقاً بفاتورة شراء`
        );
      } else {
        product.pendingPlacement = false;
        await upsertCatalogProduct(product);
        try {
          syncCatalogProductToInventory(product);
        } catch {
          /* المخزون مش لازم يوقف حفظ الكرت */
        }
        toast.success("تم حفظ التعديلات");
      }
    } catch (e) {
      const quota = e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22);
      toast.error(
        quota
          ? "المساحة ممتلئة على الجهاز — صغّر الصور أو امسح كاش المتصفح ثم احفظ تاني"
          : e instanceof Error
            ? e.message
            : "تعذر حفظ المنتج",
      );
      return;
    }
    void import("@/lib/cloudSync").then((m) => m.flushCloudSyncNow()).catch(() => {});
    if (
      goToPlacement &&
      (isNew || getUnplacedQty(resolveProductSku(product)) > 0)
    ) {
      navigate(`/warehouse/placement?productId=${encodeURIComponent(product.id)}&tab=manual`);
      return;
    }
    navigate("/products/all");
  };

  if (!ready || !p) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  const setTierSalePrice = (group: SalesGroup, v: string) => {
    const sale = v ? Number(v) : undefined;
    setP(withProductTierPrice(p, group, sale));
  };

  const setTierPurchasePrice = (group: SalesGroup, v: string) => {
    const purchase = v ? Number(v) : undefined;
    setP(withProductTierPurchasePrice(p, group, purchase));
  };

  const categoryCode = p.categoryId
    ? (findCategoryNode(loadCategoryTree(), p.categoryId)?.code || "").trim()
    : "";
  const productCodeSegment = categoryCodeSegment(categoryCode, p.sku);
  const applyProductCode = (segment: string) => {
    const sku = categoryCode
      ? composeCategoryCode(categoryCode, segment)
      : segment.trim();
    const nextSku = !sku || sku === categoryCode ? undefined : sku;
    setP({
      ...p,
      sku: nextSku,
      warehouseSku: !p.warehouseSku || p.warehouseSku === p.sku ? nextSku : p.warehouseSku,
    });
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/products/all">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع للقائمة
        </Link>
      </Button>
      <h1 className="text-2xl font-bold">{isNew ? "منتج جديد" : "تعديل منتج"}</h1>

      {/* ===== البيانات الأساسية ===== */}
      <FormCard title="إضافة منتج">
        <div className="product-form-fields">
          <CategoryCascadeSelect
            value={p.categoryId}
            title="التصنيف"
            hint=""
            onChange={(payload) => {
              const tree = loadCategoryTree();
              const nextPrefix = payload.categoryId
                ? (findCategoryNode(tree, payload.categoryId)?.code || "").trim()
                : "";
              const segment = categoryCodeSegment(categoryCode, p.sku);
              const sku = nextPrefix && segment ? composeCategoryCode(nextPrefix, segment) : segment || undefined;
              setP({
                ...p,
                ...payload,
                sku,
                warehouseSku: !p.warehouseSku || p.warehouseSku === p.sku ? sku : p.warehouseSku,
              });
            }}
          />

          <div className="rounded-lg border p-3 space-y-2">
            <Label>كيفية إضافة الكمية</Label>
            <p className="text-[11px] text-muted-foreground">
              تقدر تغيّر الاختيار لاحقاً من تعديل المنتج. المنتج يظهر في المنتجات بعد الحفظ.
            </p>
            <RadioGroup
              dir="rtl"
              className="grid gap-2"
              value={resolveStockEntryMode(p)}
              onValueChange={(v) =>
                setP({
                  ...p,
                  stockEntryMode: v as "on_hand" | "via_purchase",
                  openingQty: v === "via_purchase" ? 0 : p.openingQty,
                })
              }
            >
              <label className="flex items-start gap-2 rounded-md border p-2 cursor-pointer text-sm">
                <RadioGroupItem value="on_hand" className="mt-0.5" />
                <span>
                  <strong>له كمية فعلية حالياً</strong>
                  <span className="block text-xs text-muted-foreground">
                    اختَر الفرع والكمية، وبعد الحفظ هتروح لتسكين المنتجات وتحدد المكان. بعد التسكين يظهر في الموقع اللي سكّنته.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-md border p-2 cursor-pointer text-sm">
                <RadioGroupItem value="via_purchase" className="mt-0.5" />
                <span>
                  <strong>بدون كمية — الزيادة بفاتورة شراء</strong>
                  <span className="block text-xs text-muted-foreground">
                    يُحفظ المنتج في القائمة، ولما تزود كمية اعمل فاتورة شراء.
                  </span>
                </span>
              </label>
            </RadioGroup>
          </div>

          <div>
            <Label>فروع النشاط</Label>
            <p className="text-[11px] text-muted-foreground mb-1">
              {resolveStockEntryMode(p) === "on_hand"
                ? "اختَر أكثر من فرع وأكثر من مخزن، وحدّد الكمية. بعد الحفظ هتسكن المنتج من صفحة تسكين المنتجات."
                : "اختَر أكثر من فرع وأكثر من مخزن للمنتج. الكمية تُضاف لاحقاً بفاتورة شراء."}
            </p>
            <div className="rounded-md border p-3 max-h-80 overflow-y-auto">
              {activityBranches.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  لا توجد فروع —{" "}
                  <Link to="/warehouse/branches" className="text-primary underline">
                    أضفها من فروع النشاط
                  </Link>
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold">المخازن</p>
                    {warehousesAll.length === 0 ? (
                      <p className="text-xs text-muted-foreground">لا توجد مخازن</p>
                    ) : (
                      warehousesAll.map((w) => {
                        const branchId = branchIdForWarehouse(w, activityBranches);
                        const checked = isWarehouseStockSelected(p.branchStocks, w.id);
                        const stock = (p.branchStocks || []).find((s) =>
                          resolveStockWarehouseIds(s).includes(w.id),
                        );
                        return (
                          <label key={w.id} className="flex flex-wrap items-center gap-2 text-sm">
                            <Checkbox
                              checked={checked}
                              disabled={!branchId}
                              onCheckedChange={(v) => {
                                if (!branchId) return;
                                const next = toggleBranchStockWarehouse(
                                  p.branchStocks,
                                  branchId,
                                  { id: w.id, name: w.name },
                                  v === true,
                                );
                                setP({
                                  ...p,
                                  branchStocks: next,
                                  branchIds: [...new Set(next.map((s) => s.branchId))],
                                });
                              }}
                            />
                            <span className="flex-1 min-w-0">
                              {w.name} : <span className="font-mono text-xs" dir="ltr">{w.code}</span>
                            </span>
                            {!branchId ? (
                              <span className="text-[10px] text-destructive">اربط المخزن بفرع أولاً</span>
                            ) : null}
                            {resolveStockEntryMode(p) === "on_hand" && checked ? (
                              <Input
                                type="number"
                                min={0}
                                className="h-8 w-20"
                                value={stock?.qty ?? 0}
                                onChange={(e) => {
                                  const next = setBranchStockQty(
                                    p.branchStocks,
                                    { branchId: stock?.branchId || branchId, warehouseId: w.id },
                                    Number(e.target.value) || 0,
                                  );
                                  setP({ ...p, branchStocks: next });
                                }}
                              />
                            ) : null}
                          </label>
                        );
                      })
                    )}
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold">فروع النشاط</p>
                    {activityBranches.map((b) => {
                      const checked = isBranchStockSelected(p.branchStocks, b.id);
                      const branchOnly = (p.branchStocks || []).find(
                        (s) => s.branchId === b.id && resolveStockWarehouseIds(s).length === 0,
                      );
                      return (
                        <label key={b.id} className="flex flex-wrap items-center gap-2 text-sm">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(v) => {
                              const next = toggleBranchStockBranch(p.branchStocks, b.id, v === true);
                              setP({
                                ...p,
                                branchStocks: next,
                                branchIds: [...new Set(next.map((s) => s.branchId))],
                              });
                            }}
                          />
                          <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                            {b.code}
                          </span>
                          <span className="min-w-[7rem] flex-1 font-medium">{b.name}</span>
                          {resolveStockEntryMode(p) === "on_hand" && checked && branchOnly ? (
                            <Input
                              type="number"
                              min={0}
                              className="h-8 w-20"
                              value={branchOnly.qty ?? 0}
                              onChange={(e) => {
                                setP({
                                  ...p,
                                  branchStocks: setBranchStockQty(
                                    p.branchStocks,
                                    { branchId: b.id },
                                    Number(e.target.value) || 0,
                                  ),
                                });
                              }}
                            />
                          ) : null}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            {resolveStockEntryMode(p) === "on_hand" && (p.branchStocks || []).some((s) => (s.qty || 0) > 0) ? (
              <p className="text-xs text-muted-foreground mt-1">
                إجمالي الكميات على الفروع والمخازن:{" "}
                <strong>
                  {(p.branchStocks || []).reduce((sum, s) => sum + (Number(s.qty) || 0), 0)}
                </strong>
              </p>
            ) : null}
          </div>

          <div>
            <Label>كود المنتج <span className="text-destructive">*</span></Label>
            {categoryCode ? (
              <>
                <div className="mt-1 flex items-center gap-2" dir="ltr">
                  <span className="shrink-0 rounded-lg border bg-muted px-3 py-2 font-mono text-sm">
                    {categoryCode}
                  </span>
                  <Input
                    dir="ltr"
                    className="font-mono"
                    value={productCodeSegment}
                    onChange={(e) => applyProductCode(e.target.value.trim())}
                    placeholder=""
                    aria-label="كود المنتج"
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground" dir="ltr">
                  الكود الكامل: {composeCategoryCode(categoryCode, productCodeSegment) || categoryCode}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                اختَر التصنيف أولاً. كود التصنيف يفضل ثابتاً في بداية كود المنتج، وأنت تكتب الجزء الأخير فقط.
              </p>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>صورة المنتج</Label>
              <Input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const { persistProductImage } = await import("@/lib/productImageUpload");
                    const url = await persistProductImage(file);
                    setP({ ...p, imageUrl: url });
                    toast.success("تم رفع صورة المنتج");
                  } catch (err) {
                    toast.error((err as Error).message);
                  }
                  e.target.value = "";
                }}
              />
              <Input
                dir="ltr"
                value={p.imageUrl?.startsWith("data:") ? "" : (p.imageUrl ?? "")}
                onChange={(e) => setP({ ...p, imageUrl: e.target.value || undefined })}
                placeholder=""
              />
              {p.imageUrl ? (
                <img src={p.imageUrl} alt="صورة المنتج" className="h-24 w-24 object-cover rounded border" />
              ) : null}
            </div>
            <div className="space-y-2">
              <Label>صورة المنتج 2</Label>
              <Input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const { persistProductImage } = await import("@/lib/productImageUpload");
                    const url = await persistProductImage(file);
                    setP({ ...p, imageUrl2: url });
                    toast.success("تم رفع صورة المنتج 2");
                  } catch (err) {
                    toast.error((err as Error).message);
                  }
                  e.target.value = "";
                }}
              />
              <Input
                dir="ltr"
                value={p.imageUrl2?.startsWith("data:") ? "" : (p.imageUrl2 ?? "")}
                onChange={(e) => setP({ ...p, imageUrl2: e.target.value || undefined })}
                placeholder=""
              />
              {p.imageUrl2 ? (
                <img src={p.imageUrl2} alt="صورة المنتج 2" className="h-24 w-24 object-cover rounded border" />
              ) : null}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <div>
              <Label>اسم المنتج بالعربي <span className="text-destructive">*</span></Label>
              <Input value={p.nameAr} onChange={(e) => setP({ ...p, nameAr: e.target.value })} />
            </div>
            <div>
              <Label>اسم المنتج بالإنجليزي</Label>
              <Input dir="ltr" value={p.nameEn ?? ""} onChange={(e) => setP({ ...p, nameEn: e.target.value || undefined })} />
            </div>
          </div>

          <div>
            <Label>نوع المنتج</Label>
            <RadioGroup
              dir="rtl"
              className="grid gap-2 mt-2 sm:grid-cols-2"
              value={p.productType === "combo" ? "combo" : "single"}
              onValueChange={(v) => {
                setP({
                  ...p,
                  productType: v === "combo" ? "combo" : p.productType === "variant" ? "variant" : "single",
                  saleMode: v === "combo" ? "assembly" : "final",
                  comboLines: v === "combo" ? p.comboLines ?? [] : [],
                });
                if (v === "combo") {
                  toast.info("اختر منتجين أو أكثر — أسعار الشراء والبيع تتجمع تلقائياً ويمكن تعديلها");
                }
              }}
            >
              <label className="flex items-center gap-2 rounded-md border p-2 cursor-pointer text-sm">
                <RadioGroupItem value="single" />
                فردى
              </label>
              <label className="flex items-center gap-2 rounded-md border p-2 cursor-pointer text-sm">
                <RadioGroupItem value="combo" />
                تجميع منتجين أو أكثر
              </label>
            </RadioGroup>
          </div>

          <ProductColorVariantsEditor
            enabled={!!p.multiColor}
            colors={p.colorVariants || []}
            groups={salesGroups.map((g) => ({ id: g.id, name: g.name }))}
            multiPrices={p.productType === "variant"}
            onEnabledChange={(multiColor) => {
              if (!multiColor) {
                setP({ ...p, multiColor });
                return;
              }
              if (p.productType === "variant") {
                setP(withProductMultiPrices({ ...p, multiColor }, true));
                return;
              }
              setP({ ...p, multiColor });
            }}
            onMultiPricesChange={
              p.productType === "combo"
                ? undefined
                : (on) => {
                    setP(withProductMultiPrices(p, on));
                    if (on) toast.info("أدخل أسعار البيع والشراء لكل نوع ولون مع الوصف");
                  }
            }
            onChange={(colorVariants) => setP({ ...p, multiColor: true, colorVariants })}
          >
            {p.productType === "variant" ? (
              <div className="grid lg:grid-cols-2 gap-2">
                <NamedPricesEditor
                  compact
                  title="أسعار البيع"
                  enabled
                  hideEnabledToggle
                  prices={p.salePrices || []}
                  onEnabledChange={() => {}}
                  onChange={(salePrices) =>
                    setP(syncScalarPricesFromLists({ ...p, multiSalePrices: true, salePrices }))
                  }
                />
                <NamedPricesEditor
                  compact
                  title="أسعار الشراء"
                  enabled
                  hideEnabledToggle
                  prices={p.purchasePrices || []}
                  onEnabledChange={() => {}}
                  onChange={(purchasePrices) =>
                    setP(
                      syncScalarPricesFromLists({
                        ...p,
                        multiPurchasePrices: true,
                        purchasePrices,
                      }),
                    )
                  }
                />
              </div>
            ) : null}
          </ProductColorVariantsEditor>

          {/* كود المنتج + العلامة + اسم المورد — نفس الكارت */}
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Label className="text-base font-semibold">
                المورد · العلامة <span className="text-destructive">*</span>
              </Label>
              <span className="text-xs rounded-full bg-background border px-2 py-0.5">
                عدد الموردين: <strong>{supplierLinks.length}</strong>
              </span>
            </div>

            <div>
              <Label>المورد</Label>
              <SearchableSelect
                value={supplierPick}
                onChange={(v) => {
                  setSupplierPick(v);
                  if (v) addSupplierLink(v);
                }}
                options={suppliers
                  .filter((s) => !supplierLinks.some((l) => l.supplierId === s.id))
                  .map((s) => {
                    let nextCode = "";
                    try {
                      if (s.codePrefix) nextCode = peekSupplierProductCode(s.id);
                    } catch {
                      nextCode = "";
                    }
                    const origin = supplierOriginCountry(s);
                    const codeHint = s.codePrefix
                      ? nextCode
                        ? `كود: ${s.codePrefix} · التالي: ${nextCode}`
                        : `كود: ${s.codePrefix}`
                      : "بدون كود — أضفه أولاً من الموردين";
                    return {
                      value: s.id,
                      label: s.name,
                      hint: origin ? `${codeHint} · ${origin}` : codeHint,
                    };
                  })}
                placeholder=""
                emptyText="لا يوجد مورد متاح"
              />
            </div>

            {supplierLinks.length > 0 && (
              <div className="space-y-3">
                {supplierLinks.map((l, idx) => {
                  const sup = suppliers.find((s) => s.id === l.supplierId);
                  const origin = supplierOriginCountry(sup) || l.originCountry || "";
                  return (
                    <div
                      key={l.supplierId}
                      className="rounded-md border bg-background p-3 text-sm space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium flex-1 min-w-[8rem]">
                          اسم المورد:{" "}
                          {l.supplierName || sup?.name || l.supplierId}
                          {(() => {
                            const code = l.codePrefix || sup?.codePrefix;
                            return code ? (
                              <span className="mr-2 font-mono text-xs text-muted-foreground" dir="ltr">
                                ({code})
                              </span>
                            ) : null;
                          })()}
                          {idx === 0 && (
                            <span className="mr-2 text-[10px] text-primary border border-primary/40 rounded px-1">رئيسي</span>
                          )}
                        </span>
                        {idx > 0 && (
                          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPrimarySupplier(l.supplierId)}>
                            جعله رئيسي
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive"
                          onClick={() => removeSupplierLink(l.supplierId)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-2">
                        <div className="sm:col-span-2">
                          <Label className="text-xs">اسم الصنف عند المورد</Label>
                          <Input
                            className="h-9"
                            value={l.supplierProductName ?? ""}
                            onChange={(e) => {
                              const supplierProductName = e.target.value;
                              const next = resolveSupplierLinks(p).map((x) =>
                                x.supplierId === l.supplierId ? { ...x, supplierProductName } : x
                              );
                              setP(withSupplierLinks(p, next));
                            }}
                            placeholder=""
                          />
                        </div>
                        <div>
                          <Label className="text-xs">بادئة كود المورد</Label>
                          <Input
                            dir="ltr"
                            className="font-mono h-9 bg-muted"
                            value={l.codePrefix || ""}
                            readOnly
                            title="كود المورد مقفول — يُعدَّل من صفحة الموردين"
                          />
                        </div>
                        <div>
                          <Label className="text-xs">كود المنتج عند المورد</Label>
                          <Input
                            dir="ltr"
                            className="font-mono h-9"
                            value={l.productCode || (idx === 0 ? p.sku || "" : "")}
                            onChange={(e) => {
                              const productCode = e.target.value.trim();
                              const next = resolveSupplierLinks(p).map((x) =>
                                x.supplierId === l.supplierId ? { ...x, productCode } : x
                              );
                              const updated = withSupplierLinks(p, next);
                              setP(updated);
                            }}
                            placeholder=""
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-xs">بلد المنشأ</Label>
                          <Input
                            className="h-9 bg-muted"
                            value={origin || "غير محدد على المورد"}
                            readOnly
                            title="تأتي من بيانات المورد تلقائياً"
                          />
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs">بيانات للمنتج مع المورد</Label>
                        <Textarea
                          rows={2}
                          value={l.notes ?? ""}
                          onChange={(e) => {
                            const next = resolveSupplierLinks(p).map((x) =>
                              l.supplierId === x.supplierId
                                ? { ...x, notes: e.target.value }
                                : x
                            );
                            setP(withSupplierLinks(p, next));
                          }}
                          placeholder=""
                        />
                      </div>
                      <div>
                        <Label className="text-xs">وحدات المورد</Label>
                        <p className="text-[11px] text-muted-foreground mb-1">
                          وحدات هذا المورد للعرض فقط — الإضافة والتعديل من صفحة المورد.
                        </p>
                        {(() => {
                          const supplierUnitIds =
                            suppliers.find((s) => s.id === l.supplierId)?.unitIds || l.unitIds || [];
                          const labels = unitLabelsForIds(supplierUnitIds, unitRows);
                          if (!labels.length) {
                            return (
                              <p className="text-xs text-muted-foreground rounded-md border bg-muted/20 px-2 py-2">
                                لا توجد وحدات مربوطة بهذا المورد — أضفها من صفحة المورد.
                              </p>
                            );
                          }
                          return (
                            <div className="flex flex-wrap gap-1.5">
                              {labels.map((name) => {
                                const unit = unitRows.find((u) => u.name === name);
                                return (
                                  <span
                                    key={name}
                                    className="inline-flex items-center gap-1 rounded-md border bg-muted/30 px-2 py-1 text-sm"
                                  >
                                    <span className="font-medium">{name}</span>
                                    {unit ? (
                                      <span className="text-[10px] text-muted-foreground">
                                        (= {unit.piecesPerUnit} قطعة)
                                      </span>
                                    ) : null}
                                  </span>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <MultiBrandCascadeSelect
              compact
              brands={brands}
              value={resolveBrandLinks(p)}
              onChange={(links) => setP(withBrandLinks({ ...p }, links) as CatalogProduct)}
              allowedBrandIds={(() => {
                const ids = supplierLinks.flatMap((l) => {
                  const s = suppliers.find((x) => x.id === l.supplierId);
                  return s?.brandIds || [];
                });
                return ids.length ? [...new Set(ids)] : undefined;
              })()}
              title="العلامات التجارية (أكثر من علامة لنفس المنتج)"
            />
          </div>
          {p.sideKind ? (
          <div className="rounded-lg border p-3 space-y-3">
              <div className="rounded-md border border-dashed p-3 space-y-2 bg-muted/20">
                <div className="grid sm:grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">نوع الجانب</Label>
                    <div className="flex gap-1">
                      <Select
                        value={sideKinds.some((row) => row.id === p.sideKind) ? p.sideKind : sideKinds[0]?.id}
                        onValueChange={(v) =>
                          setP({
                            ...p,
                            sideKind: v,
                            sideStock: p.sideStock || { a: 0, b: 0 },
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {sideKinds.map((row) => (
                            <SelectItem key={row.id} value={row.id}>
                              {sideKindTitle(row)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        title="تعديل نوع الجانب"
                        onClick={() => {
                          const current = sideKinds.find((row) => row.id === p.sideKind) || sideKinds[0];
                          if (!current) return;
                          setSideKindEdit({
                            mode: "edit",
                            id: current.id,
                            labelA: current.labelA,
                            labelB: current.labelB,
                          });
                        }}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        title="إضافة نوع جانب"
                        onClick={() => setSideKindEdit({ mode: "create", labelA: "", labelB: "" })}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="sm:col-span-3">
                    <Label className="text-xs">الوحدة المرتبطة</Label>
                    {resolveSaleUnits(p).length ? (
                      <Select
                        value={
                          resolveSaleUnits(p).some((u) => u.unitName === p.sideUnit)
                            ? p.sideUnit
                            : resolveSaleUnits(p)[0]?.unitName
                        }
                        onValueChange={(v) => setP({ ...p, sideUnit: v })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {resolveSaleUnits(p).map((u) => (
                            <SelectItem key={u.unitName} value={u.unitName}>
                              {u.unitName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="text-xs text-muted-foreground">اربط وحدات على المورد أولاً ثم اختر وحدة الجانب.</p>
                    )}
                  </div>
                  <div>
                    <Label className="text-xs">
                      كمية {sideLabels(p.sideKind).a}
                      {p.sideUnit ? ` (${p.sideUnit})` : ""}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      value={p.sideStock?.a ?? ""}
                      onChange={(e) =>
                        setP({
                          ...p,
                          sideStock: {
                            a: Math.max(0, Number(e.target.value) || 0),
                            b: p.sideStock?.b ?? 0,
                          },
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label className="text-xs">
                      كمية {sideLabels(p.sideKind).b}
                      {p.sideUnit ? ` (${p.sideUnit})` : ""}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      value={p.sideStock?.b ?? ""}
                      onChange={(e) =>
                        setP({
                          ...p,
                          sideStock: {
                            a: p.sideStock?.a ?? 0,
                            b: Math.max(0, Number(e.target.value) || 0),
                          },
                        })
                      }
                    />
                  </div>
                  <p className="sm:col-span-3 text-[11px] text-muted-foreground">
                    الكميات بوحدة الجانب المختارة. في الفاتورة يظهر الجانب عند اختيار هذه الوحدة فقط. الجوز يخصم من الجانبين.
                  </p>
                </div>
              </div>
          </div>
          ) : null}

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label>باركود</Label>
              <div className="flex gap-2">
                <Input
                  dir="ltr"
                  className="font-mono"
                  value={p.barcodes[0] ?? ""}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "");
                    setP({
                      ...p,
                      barcodes: digits ? [digits] : [],
                      barcodeType: p.barcodeType || "code128",
                    });
                  }}
                  placeholder=""
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setP({
                      ...p,
                      barcodes: [generateNumericBarcode(p.sku)],
                      barcodeType: p.barcodeType || "code128",
                    })
                  }
                >
                  توليد
                </Button>
              </div>
              <div className="mt-2">
                <Label className="text-xs">نوع الباركود</Label>
                <Select
                  value={p.barcodeType || "code128"}
                  onValueChange={(v) => setP({ ...p, barcodeType: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BARCODE_TYPE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground mt-1">كود المنتج يقبل حروفاً وأرقاماً — الباركود أرقام فقط</p>
            </div>
          </div>


          <div>
            <Label>تنبيه الكمية</Label>
            <Input
              type="number"
              min={0}
              value={p.minQtyAlert ?? ""}
              onChange={(e) => setP({ ...p, minQtyAlert: e.target.value ? Number(e.target.value) : undefined })}
              placeholder=""
            />
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full justify-between"
            onClick={() => setShowExtraDetails((v) => !v)}
          >
            <span>{showExtraDetails ? "إخفاء التفاصيل الإضافية" : "إظهار التفاصيل الإضافية (وصف، وزن، صور…)"}</span>
            {showExtraDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>

          {showExtraDetails && (
          <div className="space-y-4 rounded-lg border p-3">
          <div>
            <Label>وصف المنتج</Label>
            <Textarea rows={2} value={p.description ?? ""} onChange={(e) => setP({ ...p, description: e.target.value || undefined })} />
          </div>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="nfs"
                checked={!!p.notForSale}
                onCheckedChange={(c) => {
                  const on = c === true;
                  setP({
                    ...p,
                    notForSale: on,
                    showInSales: on ? false : p.showInSales,
                  });
                }}
              />
              <Label htmlFor="nfs" className="cursor-pointer font-medium">
                ليس للبيع
              </Label>
            </div>
            <p className="text-xs text-muted-foreground">
              إذا تم تحديده فلن يتم عرض المنتج في شاشة المبيعات لأغراض البيع.
            </p>
            {!p.notForSale && (
              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="sis"
                  checked={p.showInSales}
                  onCheckedChange={(c) => setP({ ...p, showInSales: c === true })}
                />
                <Label htmlFor="sis" className="cursor-pointer font-normal text-sm">
                  يظهر في المبيعات
                </Label>
              </div>
            )}
          </div>

          <div>
            <Label>بيان المنتج</Label>
            <Textarea
              rows={2}
              value={p.statement ?? ""}
              onChange={(e) => setP({ ...p, statement: e.target.value || undefined })}
              placeholder=""
            />
          </div>
          <div>
            <Label>المواصفات</Label>
            <Textarea rows={2} value={p.specs ?? ""} onChange={(e) => setP({ ...p, specs: e.target.value || undefined })} />
          </div>
          <div>
            <Label>وزن المنتج</Label>
            <Input
              value={p.weight ?? ""}
              onChange={(e) => setP({ ...p, weight: e.target.value || undefined })}
              placeholder=""
            />
          </div>

          <div>
            <Label>ملف PDF (رفع)</Label>
            <Input
              type="file"
              accept="application/pdf,.pdf"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const url = await readFileAsDataUrl(file, "pdf");
                  setP({ ...p, pdfUrl: url });
                  toast.success("تم رفع ملف PDF");
                } catch (err) {
                  toast.error((err as Error).message);
                }
                e.target.value = "";
              }}
            />
            {p.pdfUrl ? (
              <p className="text-xs text-muted-foreground mt-1">
                {p.pdfUrl.startsWith("data:") ? "تم رفع ملف PDF" : p.pdfUrl}
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 mr-2 text-destructive"
                  onClick={() => setP({ ...p, pdfUrl: undefined })}
                >
                  حذف
                </Button>
              </p>
            ) : null}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label>تفاصيل الكرتونة</Label>
              <Input
                value={p.cartonDetails ?? ""}
                onChange={(e) => setP({ ...p, cartonDetails: e.target.value || undefined })}
                placeholder=""
              />
            </div>
            <div>
              <Label>CBM (م³)</Label>
              <Input
                type="number"
                min={0}
                step="0.001"
                value={p.cbm ?? ""}
                onChange={(e) => setP({ ...p, cbm: e.target.value ? Number(e.target.value) : undefined })}
              />
            </div>
          </div>
          </div>
          )}
        </div>
      </FormCard>

      {/* ===== بيانات الشحن والتحميل ===== */}
      <ProductShippingFields product={p} onChange={setP} />

      {/* ===== كومبو ===== */}
      {p.productType === "combo" && (
        <FormCard title="تجميع — اختر منتجين أو أكثر مع بعض" className="border-primary/30">
            <p className="text-sm font-bold text-zinc-900">
              اختار المنتجات اللي تتجمع. سعر الشراء وسعر البيع يتضافوا تلقائياً من المكوّنات، وتقدر تعدّلهم بعد كده.
            </p>
            <div>
              <Label>بحث سريع في المنتجات</Label>
              <SearchableSelect
                value={comboPick}
                onChange={(v) => {
                  setComboPick(v);
                  const cp = catalogProducts.find((x) => x.id === v);
                  if (cp) {
                    addToCombo(cp);
                    setComboPick("");
                  }
                }}
                options={comboSuggestions.map((cp) => ({
                  value: cp.id,
                  label: cp.nameAr,
                  hint: [
                    cp.sku,
                    cp.defaultSalePrice != null ? `بيع ${cp.defaultSalePrice}` : null,
                    cp.lastPurchasePrice != null || cp.defaultPurchasePrice != null
                      ? `شراء ${cp.lastPurchasePrice ?? cp.defaultPurchasePrice}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                }))}
                placeholder=""
                emptyText="لا توجد منتجات أخرى متاحة للتجميع"
              />
            </div>

            {(p.comboLines ?? []).length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">مكوّنات التجميع الحالية ({p.comboLines?.length})</p>
                {(p.comboLines ?? []).length < 2 && (
                  <p className="text-xs text-amber-700 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                    أضف منتجاً ثانياً على الأقل عشان يبقى تجميع كامل.
                  </p>
                )}
                {(p.comboLines ?? []).map((line, idx) => {
                  const cp = catalogProducts.find((x) => x.id === line.productId || x.sku === line.sku);
                  const unitSale = cp?.defaultSalePrice ?? cp?.priceRetail ?? 0;
                  const unitBuy = cp?.defaultPurchasePrice ?? cp?.lastPurchasePrice ?? 0;
                  return (
                  <div key={idx} className="flex flex-wrap items-center gap-2 border rounded-md p-2 text-sm bg-muted/30">
                    <span className="flex-1 font-medium truncate min-w-[8rem]">{line.name}</span>
                    <span className="text-xs text-muted-foreground font-mono" dir="ltr">{line.sku}</span>
                    <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                      شراء {unitBuy || "—"} · بيع {unitSale || "—"}
                    </span>
                    <Input
                      type="number"
                      min={1}
                      className="w-20 h-8"
                      value={line.qty}
                      onChange={(e) => {
                        const next = [...(p.comboLines ?? [])];
                        next[idx] = { ...line, qty: Math.max(1, Number(e.target.value) || 1) };
                        setCombo(next);
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => setCombo((p.comboLines ?? []).filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  );
                })}
                {(() => {
                  const { sale, purchase } = sumComboPrices(p.comboLines ?? []);
                  if (!sale && !purchase) return null;
                  return (
                    <div className="rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-sm flex flex-wrap gap-4 justify-between">
                      <span>
                        إجمالي شراء المكوّنات:{" "}
                        <strong>{purchase.toLocaleString("ar-EG")} ج.م</strong>
                      </span>
                      <span>
                        إجمالي بيع المكوّنات:{" "}
                        <strong>{sale.toLocaleString("ar-EG")} ج.م</strong>
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setCombo([...(p.comboLines ?? [])], true)}
                      >
                        تحديث الأسعار الافتراضية من المكوّنات
                      </Button>
                    </div>
                  );
                })()}
              </div>
            )}

            {relatedSuggestions.length > 0 && (
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
                <p className="text-sm font-semibold">مقترح للتجميع (نفس التصنيف / العلامة / المورد)</p>
                <div className="flex flex-wrap gap-2">
                  {relatedSuggestions.slice(0, 24).map((cp) => (
                    <Button
                      key={cp.id}
                      type="button"
                      variant="default"
                      size="sm"
                      className="text-xs h-auto py-1.5"
                      onClick={() => addToCombo(cp)}
                    >
                      <Plus className="h-3 w-3 ml-1" />
                      {cp.nameAr}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {otherSuggestions.length > 0 && (
              <div className="rounded-lg border border-dashed p-3 space-y-2">
                <p className="text-sm font-medium">منتجات أخرى تقدر تجمعها معاه</p>
                <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
                  {otherSuggestions.slice(0, 40).map((cp) => (
                    <Button
                      key={cp.id}
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="text-xs h-auto py-1.5"
                      onClick={() => addToCombo(cp)}
                    >
                      <Plus className="h-3 w-3 ml-1" />
                      {cp.nameAr}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {comboSuggestions.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">
                مفيش منتجات تانية في الكتالوج غير اللي اتجمّعت، أو مفيش منتجات مسجّلة بعد.
              </p>
            )}
        </FormCard>
      )}

      {/* ===== أسعار ومخزون — تبويب قابل للطي ===== */}
      <Collapsible open={priceStockOpen} onOpenChange={setPriceStockOpen}>
        <Card>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 p-6 text-right hover:bg-muted/40 transition-colors rounded-t-lg"
            >
              <div className="text-right space-y-0.5">
                <CardTitle className="text-lg">السعر الافتراضي · مخزون الافتتاح</CardTitle>
                <p className="text-xs text-muted-foreground font-normal">
                  اضغط للفتح أو الإغلاق — مجموعات الأسعار والكميات الافتتاحية
                </p>
              </div>
              {priceStockOpen ? (
                <ChevronUp className="h-5 w-5 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" />
              )}
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="space-y-6 border-t pt-4">
              {/* —— أسعار بيع وشراء (فردي؛ المالتي في كارت الألوان فوق) —— */}
              <div className="rounded-lg border bg-card p-4 space-y-4">
                <p className="text-base font-semibold">أسعار البيع والشراء</p>
                {p.productType === "variant" ? (
                  <p className="text-xs text-muted-foreground">
                    قوائم المالتي ظاهرة فوق مع الألوان. هنا مجموعات الأسعار والكميات.
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    سعر واحد، أو فعّل «سعر شراء و بيع أو مالتي» فوق مع الألوان.
                  </p>
                )}
                {p.productType === "variant" ? null : (
                <div className="grid sm:grid-cols-1 lg:grid-cols-2 gap-3">
                  <NamedPricesEditor
                    title="أسعار البيع"
                    enabled={!!p.multiSalePrices}
                    onEnabledChange={(multiSalePrices) => {
                      const salePrices =
                        multiSalePrices && !(p.salePrices?.length)
                          ? normalizeNamedPrices([
                              {
                                id: `NP-sale-${Date.now().toString(36)}`,
                                label: "افتراضي",
                                amount: Number(p.defaultSalePrice || p.priceRetail || 0) || 0,
                                isDefault: true,
                              },
                            ])
                          : p.salePrices || [];
                      setP({ ...p, multiSalePrices, salePrices });
                    }}
                    prices={p.salePrices || []}
                    onChange={(salePrices) =>
                      setP(syncScalarPricesFromLists({ ...p, multiSalePrices: true, salePrices }))
                    }
                    singleLabel="سعر البيع الافتراضي"
                    singleValue={p.defaultSalePrice ?? ""}
                    onSingleChange={(defaultSalePrice) => setP({ ...p, defaultSalePrice })}
                  />
                  <NamedPricesEditor
                    title="أسعار الشراء"
                    enabled={!!p.multiPurchasePrices}
                    onEnabledChange={(multiPurchasePrices) => {
                      const purchasePrices =
                        multiPurchasePrices && !(p.purchasePrices?.length)
                          ? normalizeNamedPrices([
                              {
                                id: `NP-buy-${Date.now().toString(36)}`,
                                label: "افتراضي",
                                amount:
                                  Number(p.defaultPurchasePrice || p.lastPurchasePrice || 0) || 0,
                                isDefault: true,
                              },
                            ])
                          : p.purchasePrices || [];
                      setP({ ...p, multiPurchasePrices, purchasePrices });
                    }}
                    prices={p.purchasePrices || []}
                    onChange={(purchasePrices) =>
                      setP(
                        syncScalarPricesFromLists({
                          ...p,
                          multiPurchasePrices: true,
                          purchasePrices,
                        })
                      )
                    }
                    singleLabel="سعر الشراء الافتراضي"
                    singleValue={p.defaultPurchasePrice ?? p.lastPurchasePrice ?? ""}
                    onSingleChange={(defaultPurchasePrice) =>
                      setP({ ...p, defaultPurchasePrice, lastPurchasePrice: defaultPurchasePrice })
                    }
                  />
                </div>
                )}

                {!p.multiPurchasePrices && (
                  <div>
                    <Label>آخر سعر شراء (مرجع)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={p.lastPurchasePrice ?? ""}
                      onChange={(e) =>
                        setP({
                          ...p,
                          lastPurchasePrice: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                    />
                  </div>
                )}

                {(p.lastPurchasePrice || p.defaultPurchasePrice) && (
                  <p className="text-xs text-muted-foreground rounded-md border bg-muted/40 px-3 py-2">
                    آخر سعر شراء من المورد:{" "}
                    <strong>
                      {(p.lastPurchasePrice ?? p.defaultPurchasePrice)?.toLocaleString("ar-EG")} ج.م
                    </strong>
                    {p.lastPurchaseDate ? ` — بتاريخ ${p.lastPurchaseDate}` : ""}
                  </p>
                )}

                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-sm font-semibold">مجموعات الأسعار</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSalesGroupsTick((t) => t + 1)}
                      >
                        تحديث القائمة
                      </Button>
                      <Button type="button" variant="secondary" size="sm" asChild>
                        <Link to="/products/sales-groups" onClick={() => setSalesGroupsTick((t) => t + 1)}>
                          إضافة أو تعديل مجموعات الأسعار
                        </Link>
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    لكل مجموعة: سعر شراء وسعر بيع — تدخلهم بأي ترتيب. لو البيع أقل من الشراء عند الحفظ السيستم يرفض.
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {salesGroups.map((g) => {
                      const sale = getProductTierPrice(p, g);
                      const purchase = getProductTierPurchasePrice(p, g);
                      const invalid = purchase > 0 && sale > 0 && sale + 0.001 < purchase;
                      return (
                        <div
                          key={g.id}
                          className={`rounded-md border p-2 space-y-2 ${
                            invalid ? "border-destructive bg-destructive/5" : "bg-background"
                          }`}
                        >
                          <Label className="font-semibold">{g.name}</Label>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-[10px] text-muted-foreground">سعر الشراء</Label>
                              <Input
                                type="number"
                                min={0}
                                value={purchase > 0 ? purchase : ""}
                                onChange={(e) => setTierPurchasePrice(g, e.target.value)}
                                placeholder=""
                              />
                            </div>
                            <div>
                              <Label className="text-[10px] text-muted-foreground">سعر البيع</Label>
                              <Input
                                type="number"
                                min={0}
                                value={sale > 0 ? sale : ""}
                                onChange={(e) => setTierSalePrice(g, e.target.value)}
                                placeholder=""
                                className={invalid ? "border-destructive" : undefined}
                              />
                            </div>
                          </div>
                          {invalid ? (
                            <p className="text-[11px] font-semibold text-destructive">
                              السعر أقل من سعر الشراء اللي هو {purchase.toLocaleString("ar-EG")} ج.م
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                  {salesGroups.length === 0 && (
                    <p className="text-xs text-amber-700">
                      لا توجد مجموعات أسعار — أضفها من رابط «إضافة أو تعديل مجموعات الأسعار».
                    </p>
                  )}
                </div>
              </div>

              {/* —— القسم الأصلي: مخزون الافتتاح —— */}
              {resolveStockEntryMode(p) === "on_hand" ? (
              <div className="rounded-lg border bg-card p-4 space-y-3">
                <p className="text-base font-semibold">كمية فعلية بدون فاتورة شراء</p>
                <p className="text-xs text-muted-foreground">
                  الكمية بتستنى التسكين. بعد الحفظ هتروح لصفحة تسكين المنتجات وتحدد الغرفة والباكية والرف.
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <Label>الكمية الافتتاحية</Label>
                    <Input
                      type="number"
                      min={0}
                      value={p.openingQty ?? ""}
                      onChange={(e) =>
                        setP({ ...p, openingQty: e.target.value ? Number(e.target.value) : undefined })
                      }
                    />
                  </div>
                  <div>
                    <Label>تكلفة الوحدة</Label>
                    <Input
                      type="number"
                      min={0}
                      value={p.openingUnitCost ?? ""}
                      onChange={(e) =>
                        setP({
                          ...p,
                          openingUnitCost: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label>الإجمالي</Label>
                    <Input
                      readOnly
                      className="bg-muted font-medium"
                      value={((p.openingQty ?? 0) * (p.openingUnitCost ?? 0)).toLocaleString("ar-EG")}
                    />
                  </div>
                  <div>
                    <Label>التاريخ</Label>
                    <Input
                      type="date"
                      value={p.openingDate ?? ""}
                      onChange={(e) => setP({ ...p, openingDate: e.target.value || undefined })}
                    />
                  </div>
                </div>
                <div>
                  <Label>ملاحظة</Label>
                  <Textarea
                    rows={2}
                    value={p.openingNote ?? ""}
                    onChange={(e) => setP({ ...p, openingNote: e.target.value || undefined })}
                  />
                </div>
              </div>

              ) : (
                <div className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
                  المنتج محفوظ بدون كمية. لزيادة الكمية اعمل <strong className="text-foreground">فاتورة شراء</strong>.
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <div className="sticky bottom-0 z-20 -mx-1 sm:mx-0 flex flex-wrap gap-2 bg-background/95 backdrop-blur border-t p-3 mt-2">
        <Button type="button" onClick={save}>
          {isNew ? "حفظ" : "حفظ التعديلات"}
        </Button>
        <Button variant="outline" asChild>
          <Link to="/products/all">إلغاء</Link>
        </Button>
        {!isNew && p?.id ? (
          <Button
            type="button"
            variant="destructive"
            onClick={() => setDeleteConfirmOpen(true)}
          >
            <Trash2 className="h-4 w-4 ml-1" />
            حذف المنتج
          </Button>
        ) : null}
      </div>

      <DeleteConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title="تأكيد حذف المنتج"
        description={`هل أنت متأكد من حذف المنتج «${p?.nameAr || ""}»؟ لا يمكن التراجع عن الحذف.`}
        onConfirm={() => {
          if (!p?.id) return;
          try {
            const ok = deleteCatalogProduct(p.id);
            if (ok) {
              toast.success(`تم حذف «${p.nameAr}»`);
              navigate("/products/all");
            } else {
              toast.error("تعذر حذف المنتج");
            }
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "تعذر حذف المنتج");
          }
          setDeleteConfirmOpen(false);
        }}
      />

      <Dialog open={!!sideKindEdit} onOpenChange={(v) => !v && setSideKindEdit(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {sideKindEdit?.mode === "create" ? "نوع جانب جديد" : "تعديل نوع الجانب"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            الاسم يظهر في المنتج وفي فاتورة البيع. التعديل يغيّر الاسم في كل المنتجات التي تستخدم هذا النوع.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>الجانب الأول</Label>
              <Input
                value={sideKindEdit?.labelA || ""}
                onChange={(e) => sideKindEdit && setSideKindEdit({ ...sideKindEdit, labelA: e.target.value })}
                placeholder=""
              />
            </div>
            <div>
              <Label>الجانب الثاني</Label>
              <Input
                value={sideKindEdit?.labelB || ""}
                onChange={(e) => sideKindEdit && setSideKindEdit({ ...sideKindEdit, labelB: e.target.value })}
                placeholder=""
                onKeyDown={(e) => e.key === "Enter" && saveSideKindDialog()}
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {sideKindEdit?.mode === "edit" && sideKindEdit.id && !["left_right", "front_back"].includes(sideKindEdit.id) ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  const id = sideKindEdit.id;
                  if (!id || !p) return;
                  const next = loadSideKinds().filter((row) => row.id !== id);
                  saveSideKinds(next);
                  if (p.sideKind === id) {
                    setP({ ...p, sideKind: next[0]?.id || "left_right" });
                  }
                  setSideKindEdit(null);
                  toast.success("تم حذف نوع الجانب");
                }}
              >
                حذف
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setSideKindEdit(null)}>
                إلغاء
              </Button>
              <Button type="button" onClick={saveSideKindDialog}>
                حفظ
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
