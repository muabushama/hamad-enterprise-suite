import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight, Plus, Trash2, Layers, ChevronDown, ChevronUp, Edit, Link2 } from "lucide-react";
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
  saveCatalog,
  DEFAULT_CATALOG,
  nextCatalogId,
  deleteCatalogProduct,
  PRODUCT_UNITS,
  BARCODE_TYPE_OPTIONS,
  resolveSupplierLinks,
  withSupplierLinks,
  resolveSaleUnits,
  syncScalarPricesFromLists,
  normalizeNamedPrices,
  type CatalogProduct,
  type AssemblyLine,
  type ProductSupplierLink,
  type ProductSaleUnit,
  type ProductBranchStock,
} from "@/lib/productCatalogStorage";
import { ProductShippingFields } from "@/components/container3d/ProductShippingFields";
import { NamedPricesEditor } from "@/components/NamedPricesEditor";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  categoryPathFromId,
  loadCategoryTree,
} from "@/lib/categoriesStorage";
import { CategoryCascadeSelect } from "@/components/CategoryCascadeSelect";
import { loadUnits, saveUnits, loadBrands, metaId, formatInnerUnitsLabel, type ProductUnit } from "@/lib/productMetaStorage";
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
  validateTierSaleVsPurchase,
  validateAllTierPrices,
  type SalesGroup,
} from "@/lib/salesGroupsStorage";
import {
  syncCatalogProductToInventory,
  applyProductBranchStocks,
  resolveProductSku,
  defaultLocationForBranch,
} from "@/lib/inventorySync";
import { receiveStock } from "@/lib/stockMovementsStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { SearchableSelect } from "@/components/SearchableSelect";
import { OriginCountrySelect } from "@/components/OriginCountrySelect";
import { MultiBrandCascadeSelect, resolveBrandLinks, withBrandLinks } from "@/components/BrandCascadeSelect";
import { loadActivityBranches, generateNumericBarcode } from "@/lib/activityBranchesStorage";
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
  const [unitAddPick, setUnitAddPick] = useState("");
  const [unitRows, setUnitRows] = useState<ProductUnit[]>(() => loadUnits());
  const [unitEdit, setUnitEdit] = useState<{
    mode: "edit" | "create";
    /** اسم الوحدة على المنتج قبل التعديل */
    oldName?: string;
    name: string;
    piecesPerUnit: string;
    unitId?: string;
  } | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => loadSuppliers());
  const [showExtraDetails, setShowExtraDetails] = useState(false);
  const [priceStockOpen, setPriceStockOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  /** كميات الفروع قبل التعديل — لحساب الفرق عند الحفظ */
  const [prevBranchStocks, setPrevBranchStocks] = useState<ProductBranchStock[]>([]);

  const brands = useMemo(() => loadBrands(), [ready]);
  const warehousesAll = useMemo(() => loadWarehouses(), [ready]);
  const activityBranches = useMemo(() => loadActivityBranches().filter((b) => b.isActive), [ready]);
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

  /** وحدات مخصّصة لهذا المنتج فقط — لا تُحفظ في قسم عام */
  const saveUnitDialog = () => {
    if (!p || !unitEdit) return;
    const name = unitEdit.name.trim();
    if (!name) {
      toast.error("أدخل اسم الوحدة");
      return;
    }
    const pieces = Math.max(1, Number(unitEdit.piecesPerUnit) || 1);
    const sale = resolveSaleUnits(p);

    if (unitEdit.mode === "create") {
      if (sale.some((u) => u.unitName.trim() === name)) {
        toast.error("هذه الوحدة مضافة على المنتج بالفعل");
        return;
      }
      const next = [...sale, { unitName: name, piecesPerUnit: pieces }];
      setP({
        ...p,
        saleUnits: next,
        unitPiece: next[0].unitName,
        piecesPerUnit: next[0].piecesPerUnit,
        preferredUnit: p.preferredUnit || next[0].unitName,
      });
      setUnitEdit(null);
      toast.success(`تمت إضافة وحدة «${name}» لهذا المنتج فقط`);
      return;
    }

    const oldName = unitEdit.oldName || name;
    if (sale.some((u) => u.unitName !== oldName && u.unitName.trim() === name)) {
      toast.error("اسم الوحدة مستخدم على هذا المنتج");
      return;
    }
    const next = sale.map((u) =>
      u.unitName === oldName ? { unitName: name, piecesPerUnit: pieces } : u
    );
    setP({
      ...p,
      saleUnits: next,
      unitPiece: p.unitPiece === oldName ? name : p.unitPiece,
      preferredUnit: p.preferredUnit === oldName ? name : p.preferredUnit,
      piecesPerUnit: next[0]?.piecesPerUnit || pieces,
    });
    setUnitEdit(null);
    toast.success("تم تعديل وحدة المنتج");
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
          saleMode: "final",
          showInSales: true,
          assemblyLines: [],
          comboLines: [],
          productType: "single",
          branchIds: [],
          branchStocks: [],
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
    const link: ProductSupplierLink = {
      supplierId: sup.id,
      supplierName: sup.name,
      codePrefix: sup.codePrefix.trim().toLowerCase(),
      productCode: p.sku || suggested || undefined,
      primary: current.length === 0,
    };
    const nextLinks = [...current, link];
    const next = withSupplierLinks(p, nextLinks);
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
    const next = resolveSupplierLinks(p).filter((l) => l.supplierId !== supplierId);
    setP(withSupplierLinks(p, next));
  };

  const setPrimarySupplier = (supplierId: string) => {
    if (!p) return;
    const current = resolveSupplierLinks(p);
    const primary = current.find((l) => l.supplierId === supplierId);
    if (!primary) return;
    const rest = current.filter((l) => l.supplierId !== supplierId);
    setP(withSupplierLinks(p, [primary, ...rest]));
    toast.success("تم تعيين المورد الرئيسي");
  };

  const save = () => {
    if (!p?.nameAr.trim()) {
      toast.error("اسم المنتج مطلوب");
      return;
    }
    let product: CatalogProduct = withSupplierLinks(p, resolveSupplierLinks(p));
    const links = resolveSupplierLinks(product);
    if (!links.length) {
      toast.error("أضف مورداً واحداً على الأقل مع كوده الخاص");
      return;
    }
    for (const l of links) {
      if (!l.codePrefix) {
        toast.error("كل مورد لازم يكون له كود خاص");
        return;
      }
    }
    if (!(product.saleUnits?.length)) {
      product.saleUnits = resolveSaleUnits(product);
    }
    product.unitPiece = product.saleUnits[0]?.unitName || product.unitPiece || "قطعة";
    product.piecesPerUnit = product.saleUnits[0]?.piecesPerUnit || product.piecesPerUnit || 1;

    if (!product.sku?.trim()) {
      toast.error("أدخل كود المنتج يدوياً (من المورد)");
      return;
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

    if (product.multiPurchasePrices) {
      product.purchasePrices = normalizeNamedPrices(product.purchasePrices);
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
    product.branchIds = stocks.map((s) => s.branchId);

    const hasBranchQty = stocks.some((s) => s.qty > 0);
    try {
      if (hasBranchQty || prevBranchStocks.some((s) => (s.qty || 0) > 0)) {
        product = applyProductBranchStocks(product, prevBranchStocks);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر توزيع الكميات على الفروع");
      return;
    }

    const rows = loadCatalog(DEFAULT_CATALOG);
    if (isNew) {
      const opening = Math.max(0, Number(product.openingQty) || 0);
      product.pendingPlacement = true;
      saveCatalog([product, ...rows.filter((x) => x.id !== product.id)]);

      if (hasBranchQty) {
        toast.success(
          `تم الحفظ وتوزيع الكميات على ${stocks.filter((s) => s.qty > 0).length} فرع — راجع تسكين المنتجات`
        );
        navigate("/warehouse/placement");
        return;
      }

      // كمية افتتاحية بدون فروع: أضفها موقتاً «غير محدد» وظهّرها في التسكين
      if (opening > 0) {
        try {
          const branches = loadActivityBranches();
          const firstBranch =
            (product.branchIds || [])[0] ||
            branches.find((b) => b.isActive)?.id ||
            branches[0]?.id;
          const loc = firstBranch
            ? defaultLocationForBranch(firstBranch)
            : (() => {
                const w = loadWarehouses()[0];
                return w
                  ? {
                      warehouseId: w.id,
                      warehouseCode: w.code,
                      warehouseName: w.name,
                    }
                  : null;
              })();
          if (!loc) {
            toast.error("لا يوجد مخزن لإضافة الكمية — أضف مخزناً أو فرعاً أولاً");
            navigate("/warehouse/placement");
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
            columnName: "عمود 1",
            shelfName: "غير محدد",
            salePrice: product.priceRetail ?? product.defaultSalePrice,
            category: product.categoryPath || product.subCategory || "غير مصنف",
            unit: product.unitPiece || product.preferredUnit || "قطعة",
            note: "كمية افتتاحية — بانتظار التسكين",
          });
          toast.success(
            `تم الحفظ بكمية ${opening.toLocaleString("ar-EG")} — حدّد الموقع من تسكين المنتجات`
          );
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "تم الحفظ لكن تعذّر إضافة الكمية للمخزون");
        }
        navigate("/warehouse/placement");
        return;
      }

      toast.success(
        product.sku
          ? `تم الحفظ بالكود ${product.sku} — اعمل إذن استلام ثم التسكين`
          : "تم الحفظ — اعمل إذن استلام في المخزن ثم التسكين"
      );
      navigate(`/warehouse/receipts?productId=${encodeURIComponent(product.id)}`);
      return;
    } else {
      saveCatalog(rows.map((x) => (x.id === product.id ? product : x)));
      syncCatalogProductToInventory(product);
      toast.success(
        hasBranchQty || prevBranchStocks.length
          ? "تم الحفظ ومزامنة الكميات مع فروع المخزن والمخزون"
          : "تم الحفظ ومزامنة بيانات المنتج"
      );
    }
    navigate("/products/all");
  };

  if (!ready || !p) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  const setTierSalePrice = (group: SalesGroup, v: string) => {
    const sale = v ? Number(v) : undefined;
    const next = withProductTierPrice(p, group, sale);
    const check = validateTierSaleVsPurchase(next, group, sale);
    if (!check.ok) {
      toast.error(check.message);
      return;
    }
    setP(next);
  };

  const setTierPurchasePrice = (group: SalesGroup, v: string) => {
    const purchase = v ? Number(v) : undefined;
    const next = withProductTierPurchasePrice(p, group, purchase);
    const check = validateTierSaleVsPurchase(next, group);
    if (!check.ok) {
      toast.error(check.message);
      return;
    }
    setP(next);
  };

  const unitOptions = unitRows.length
    ? unitRows
    : PRODUCT_UNITS.map((name) => ({ id: name, name, piecesPerUnit: 1 } as ProductUnit));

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
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <div>
              <Label>اسم المنتج بالعربي <span className="text-destructive">*</span></Label>
              <Input value={p.nameAr} onChange={(e) => setP({ ...p, nameAr: e.target.value })} placeholder="اسم المنتج بالعربية" />
            </div>
            <div>
              <Label>اسم المنتج بالإنجليزي</Label>
              <Input dir="ltr" value={p.nameEn ?? ""} onChange={(e) => setP({ ...p, nameEn: e.target.value || undefined })} placeholder="Product name" />
            </div>
          </div>

          <div>
            <Label>سعر شراء و بيع أو مالتي</Label>
            <RadioGroup
              dir="rtl"
              className="grid gap-2 mt-2 sm:grid-cols-3"
              value={p.productType ?? "single"}
              onValueChange={(v) => {
                const productType = v as CatalogProduct["productType"];
                const enableMulti = productType === "variant";
                setP({
                  ...p,
                  productType,
                  saleMode: productType === "combo" ? "assembly" : "final",
                  comboLines: productType === "combo" ? p.comboLines ?? [] : [],
                  multiSalePrices: enableMulti ? true : p.multiSalePrices,
                  multiPurchasePrices: enableMulti ? true : p.multiPurchasePrices,
                });
                if (productType === "combo") {
                  toast.info("اختر منتجين أو أكثر — أسعار الشراء والبيع تتجمع تلقائياً ويمكن تعديلها");
                } else if (productType === "variant") {
                  toast.info("فعّل قوائم الأسعار لكل نوع ولون مع الوصف");
                  setPriceStockOpen(true);
                }
              }}
            >
              <label className="flex items-center gap-2 rounded-md border p-2 cursor-pointer text-sm">
                <RadioGroupItem value="single" />
                فردى
              </label>
              <label className="flex items-center gap-2 rounded-md border p-2 cursor-pointer text-sm">
                <RadioGroupItem value="variant" />
                سعر شراء و بيع أو مالتي
              </label>
              <label className="flex items-center gap-2 rounded-md border p-2 cursor-pointer text-sm">
                <RadioGroupItem value="combo" />
                تجميع منتجين أو أكثر
              </label>
            </RadioGroup>
          </div>

          {/* كود المنتج + العلامة + اسم المورد — نفس الكارت */}
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Label className="text-base font-semibold">
                كود المنتج · العلامة · المورد <span className="text-destructive">*</span>
              </Label>
              <span className="text-xs rounded-full bg-background border px-2 py-0.5">
                عدد الموردين: <strong>{supplierLinks.length}</strong>
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>كود المنتج <span className="text-destructive">*</span></Label>
                <Input
                  dir="ltr"
                  className="font-mono text-sm"
                  value={p.sku ?? ""}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setP({
                      ...p,
                      sku: v || undefined,
                      warehouseSku: p.warehouseSku || v || undefined,
                    });
                  }}
                  placeholder="يدوي"
                />
              </div>
              <div>
                <Label>بلد المنشأ</Label>
                <OriginCountrySelect
                  value={p.originCountry}
                  onChange={(originCountry) => setP({ ...p, originCountry })}
                  placeholder="ابحث عن بلد المنشأ… مثال: ص ← الصين"
                />
              </div>
              <div className="sm:col-span-2">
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
            </div>

            <div className="border-t border-primary/15 pt-3 space-y-3">
              <p className="text-xs text-muted-foreground">
                عند إضافة مورد: اسم الصنف عنده، كوده، وبلد المنشأ (اختياري)
              </p>
              {supplierLinks.length > 0 && (
                <div className="space-y-3">
                  {supplierLinks.map((l, idx) => (
                    <div
                      key={l.supplierId}
                      className="rounded-md border bg-background p-3 text-sm space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium flex-1 min-w-[8rem]">
                          اسم المورد:{" "}
                          {l.supplierName || suppliers.find((s) => s.id === l.supplierId)?.name || l.supplierId}
                          {(() => {
                            const code =
                              l.codePrefix ||
                              suppliers.find((s) => s.id === l.supplierId)?.codePrefix;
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
                            placeholder="اسم الصنف كما يظهر عند المورد"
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
                              if (idx === 0 && productCode) {
                                setP({ ...updated, sku: productCode });
                              } else {
                                setP(updated);
                              }
                            }}
                            placeholder="مثال: mr1230005"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-xs">بلد المنشأ (اختياري)</Label>
                          <OriginCountrySelect
                            value={l.originCountry}
                            onChange={(originCountry) => {
                              const next = resolveSupplierLinks(p).map((x) =>
                                x.supplierId === l.supplierId ? { ...x, originCountry } : x
                              );
                              const updated = withSupplierLinks(p, next);
                              if (idx === 0 && originCountry && !p.originCountry) {
                                setP({ ...updated, originCountry });
                              } else {
                                setP(updated);
                              }
                            }}
                            placeholder="ابحث عن البلد… مثال: ص"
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
                              x.supplierId === l.supplierId
                                ? { ...x, notes: e.target.value }
                                : x
                            );
                            setP(withSupplierLinks(p, next));
                          }}
                          placeholder="ملاحظات / بيانات خاصة بهذا المورد"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div>
                <Label>إضافة مورد</Label>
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
                      return {
                        value: s.id,
                        label: s.name,
                        hint: s.codePrefix
                          ? nextCode
                            ? `كود: ${s.codePrefix} · التالي: ${nextCode}`
                            : `كود: ${s.codePrefix}`
                          : "بدون كود — أضفه أولاً من الموردين",
                      };
                    })}
                  placeholder="ابحث واختر مورداً…"
                  emptyText="لا يوجد مورد متاح"
                />
              </div>
            </div>
          </div>
          <div className="rounded-lg border p-3 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Label className="text-base font-semibold">وحدات هذا المنتج</Label>
              <span className="text-xs text-muted-foreground">مخصّصة للمنتج فقط — مش مشتركة</span>
            </div>
            {resolveSaleUnits(p).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {resolveSaleUnits(p).map((u) => (
                  <div
                    key={u.unitName}
                    className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-sm"
                  >
                    <span className="font-medium">{u.unitName}</span>
                    <span className="text-xs text-muted-foreground">(= {u.piecesPerUnit} قطعة)</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      title="تعديل وحدة المنتج"
                      onClick={() =>
                        setUnitEdit({
                          mode: "edit",
                          oldName: u.unitName,
                          name: u.unitName,
                          piecesPerUnit: String(u.piecesPerUnit || 1),
                        })
                      }
                    >
                      <Edit className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-destructive"
                      title="إزالة من هذا المنتج"
                      onClick={() => {
                        const next = resolveSaleUnits(p).filter((x) => x.unitName !== u.unitName);
                        setP({
                          ...p,
                          saleUnits: next,
                          unitPiece: next[0]?.unitName || "قطعة",
                          piecesPerUnit: next[0]?.piecesPerUnit || 1,
                          preferredUnit: next.some((x) => x.unitName === p.preferredUnit)
                            ? p.preferredUnit
                            : next[0]?.unitName,
                        });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="flex flex-col justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() =>
                    setUnitEdit({
                      mode: "create",
                      name: "",
                      piecesPerUnit: "1",
                    })
                  }
                >
                  <Plus className="h-4 w-4 ml-1" />
                  وحدة جديدة لهذا المنتج
                </Button>
              </div>
              <div>
                <Label>الوحدة المفضلة</Label>
                <Select
                  value={p.preferredUnit || resolveSaleUnits(p)[0]?.unitName || p.unitPiece}
                  onValueChange={(v) => setP({ ...p, preferredUnit: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {resolveSaleUnits(p).map((unit) => (
                      <SelectItem key={`pref-${unit.unitName}`} value={unit.unitName}>
                        {unit.unitName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="rounded-md border border-dashed p-3 space-y-2 bg-muted/20">
              <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                <Checkbox
                  checked={!!p.sideKind}
                  onCheckedChange={(v) => {
                    if (!v) {
                      setP({ ...p, sideKind: undefined, sideStock: undefined });
                      return;
                    }
                    const kind = p.sideKind || "left_right";
                    const a = p.sideStock?.a ?? Math.max(0, Number(p.openingQty) || 0);
                    const b = p.sideStock?.b ?? Math.max(0, Number(p.openingQty) || 0);
                    setP({ ...p, sideKind: kind, sideStock: { a, b } });
                  }}
                />
                جوز يمين/شمال أو أمامي/خلفي — بيع فردي
              </label>
              {p.sideKind ? (
                <div className="grid sm:grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">نوع الجانب</Label>
                    <Select
                      value={p.sideKind}
                      onValueChange={(v) =>
                        setP({
                          ...p,
                          sideKind: v as "left_right" | "front_back",
                          sideStock: p.sideStock || { a: 0, b: 0 },
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="left_right">يمين و شمال</SelectItem>
                        <SelectItem value="front_back">أمامي و خلفي</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">
                      {p.sideKind === "front_back" ? "كمية أمامي" : "كمية يمين"}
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
                      {p.sideKind === "front_back" ? "كمية خلفي" : "كمية شمال"}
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
                    لو بعت يمين يبان المتبقي شمال (والعكس). نفس الفكرة للأمامي/الخلفي. الجوز يخصم من الاتنين.
                  </p>
                </div>
              ) : null}
            </div>
          </div>


          <div className="space-y-1">
            <p className="text-sm font-medium">التصنيف التابع له المنتج</p>
            <CategoryCascadeSelect
              value={p.categoryId}
              onChange={(payload) => setP({ ...p, ...payload })}
            />
          </div>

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
                  placeholder="يُولَّد تلقائياً عند الحفظ"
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
            <div>
              <Label>فروع المخزن والكميات (تعدد)</Label>
              <p className="text-[11px] text-muted-foreground mb-1">
                فعّل الفرع وأدخل الكمية — تُضاف للمخزن موقتاً بانتظار التسكين من «تسكين المنتجات».
              </p>
              <div className="rounded-md border p-2 max-h-64 overflow-y-auto space-y-2">
                {activityBranches.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    لا توجد فروع —{" "}
                    <Link to="/products/branches" className="text-primary underline">
                      أضفها من فروع المخزن
                    </Link>
                  </p>
                ) : (
                  activityBranches.map((b) => {
                    const stock = (p.branchStocks || []).find((s) => s.branchId === b.id);
                    const checked = !!stock;
                    const whOptions = warehousesAll.filter(
                      (w) => w.branchId === b.id || b.warehouseIds.includes(w.id)
                    );
                    return (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center gap-2 text-sm border-b border-border/40 pb-2 last:border-0 last:pb-0"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => {
                            const cur = [...(p.branchStocks || [])];
                            if (v) {
                              if (!cur.some((s) => s.branchId === b.id)) {
                                cur.push({
                                  branchId: b.id,
                                  qty: 0,
                                  warehouseId: whOptions[0]?.id,
                                  warehouseName: whOptions[0]?.name,
                                });
                              }
                            } else {
                              const next = cur.filter((s) => s.branchId !== b.id);
                              setP({
                                ...p,
                                branchStocks: next,
                                branchIds: next.map((s) => s.branchId),
                              });
                              return;
                            }
                            setP({
                              ...p,
                              branchStocks: cur,
                              branchIds: cur.map((s) => s.branchId),
                            });
                          }}
                        />
                        <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                          {b.code}
                        </span>
                        <span className="min-w-[7rem] flex-1 font-medium">{b.name}</span>
                        {checked ? (
                          <>
                            <div className="flex items-center gap-1">
                              <Label className="text-[10px] text-muted-foreground shrink-0">الكمية</Label>
                              <Input
                                type="number"
                                min={0}
                                className="h-8 w-24"
                                value={stock?.qty ?? 0}
                                onChange={(e) => {
                                  const qty = Math.max(0, Number(e.target.value) || 0);
                                  const cur = (p.branchStocks || []).map((s) =>
                                    s.branchId === b.id ? { ...s, qty } : s
                                  );
                                  setP({ ...p, branchStocks: cur });
                                }}
                              />
                            </div>
                            {whOptions.length > 0 ? (
                              <Select
                                value={stock?.warehouseId || whOptions[0]?.id || "none"}
                                onValueChange={(wid) => {
                                  const wh = whOptions.find((w) => w.id === wid);
                                  const cur = (p.branchStocks || []).map((s) =>
                                    s.branchId === b.id
                                      ? {
                                          ...s,
                                          warehouseId: wh?.id,
                                          warehouseName: wh?.name,
                                        }
                                      : s
                                  );
                                  setP({ ...p, branchStocks: cur });
                                }}
                              >
                                <SelectTrigger className="h-8 w-[10rem]">
                                  <SelectValue placeholder="المخزن" />
                                </SelectTrigger>
                                <SelectContent>
                                  {whOptions.map((w) => (
                                    <SelectItem key={w.id} value={w.id}>
                                      {w.code} · {w.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <span className="text-[10px] text-destructive">لا مخزن في الفرع</span>
                            )}
                          </>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
              {(p.branchStocks || []).some((s) => (s.qty || 0) > 0) ? (
                <p className="text-xs text-muted-foreground mt-1">
                  إجمالي الكميات على الفروع:{" "}
                  <strong>
                    {(p.branchStocks || []).reduce((sum, s) => sum + (Number(s.qty) || 0), 0)}
                  </strong>
                </p>
              ) : null}
            </div>
          </div>


          <div>
            <Label>تنبيه الكمية</Label>
            <Input
              type="number"
              min={0}
              value={p.minQtyAlert ?? ""}
              onChange={(e) => setP({ ...p, minQtyAlert: e.target.value ? Number(e.target.value) : undefined })}
              placeholder="تنبيه عند انخفاض الكمية عن"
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
                placeholder="أو الصق رابط الصورة"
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
                placeholder="أو الصق رابط الصورة 2"
              />
              {p.imageUrl2 ? (
                <img src={p.imageUrl2} alt="صورة المنتج 2" className="h-24 w-24 object-cover rounded border" />
              ) : null}
            </div>
          </div>

          <div>
            <Label>بيان المنتج</Label>
            <Textarea
              rows={2}
              value={p.statement ?? ""}
              onChange={(e) => setP({ ...p, statement: e.target.value || undefined })}
              placeholder="بيان المنتج"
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
              placeholder="مثال: 1.5 كجم"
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
                placeholder="مثال: 20 قطعة / كرتونة"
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
                placeholder="اكتب اسم المنتج أو الكود…"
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
              {/* —— أسعار بيع وشراء (فردي أو متعدد) —— */}
              <div className="rounded-lg border bg-card p-4 space-y-4">
                <p className="text-base font-semibold">أسعار البيع والشراء</p>
                <p className="text-xs text-muted-foreground">
                  فعّل «سعر شراء و بيع أو مالتي» لإدخال أسعار لكل نوع ولكل لون مع الوصف. عيّن الافتراضي بنجمة.
                </p>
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
                    لكل مجموعة: سعر شراء وسعر بيع. لو سعر البيع أقل من الشراء السيستم يرفض.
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
                                placeholder="شراء"
                              />
                            </div>
                            <div>
                              <Label className="text-[10px] text-muted-foreground">سعر البيع</Label>
                              <Input
                                type="number"
                                min={0}
                                value={sale > 0 ? sale : ""}
                                onChange={(e) => setTierSalePrice(g, e.target.value)}
                                placeholder="بيع"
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
              <div className="rounded-lg border bg-card p-4 space-y-3">
                <p className="text-base font-semibold">إضافة مخزون الافتتاح</p>
                <p className="text-xs text-muted-foreground">
                  الكمية الافتتاحية وتكلفة الوحدة. التسكين الفعلي من{" "}
                  <Link to="/warehouse/placement" className="text-primary underline">
                    تسكين المنتجات
                  </Link>
                  .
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

              {isNew && (
                <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm text-muted-foreground">
                  بعد الحفظ، اذهب إلى <strong className="text-foreground">المخازن → تسكين المنتجات</strong> لتحديد الموقع والكمية والسعر الفعلي.
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <div className="flex gap-2 flex-wrap">
        <Button onClick={save}>حفظ</Button>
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

      <Dialog open={!!unitEdit} onOpenChange={(v) => !v && setUnitEdit(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {unitEdit?.mode === "create" ? "وحدة جديدة" : "تعديل الوحدة"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            الوحدة تُحفظ على <strong>هذا المنتج فقط</strong> ولا تظهر في منتجات أخرى.
          </p>
          <div className="space-y-3 py-1">
            <div>
              <Label>اسم الوحدة</Label>
              <Input
                value={unitEdit?.name || ""}
                onChange={(e) =>
                  unitEdit && setUnitEdit({ ...unitEdit, name: e.target.value })
                }
                placeholder="مثال: دستة"
                onKeyDown={(e) => e.key === "Enter" && saveUnitDialog()}
              />
            </div>
            <div>
              <Label>تحتوي على كام قطعة؟</Label>
              <Input
                type="number"
                min={1}
                value={unitEdit?.piecesPerUnit || "1"}
                onChange={(e) =>
                  unitEdit && setUnitEdit({ ...unitEdit, piecesPerUnit: e.target.value })
                }
                placeholder="مثال: 12"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setUnitEdit(null)}>
              إلغاء
            </Button>
            <Button type="button" onClick={saveUnitDialog}>
              حفظ ومزامنة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
