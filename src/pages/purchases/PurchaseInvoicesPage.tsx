import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { InvoiceFormOverview, DEFERRED_WAREHOUSE_LABEL } from "@/components/InvoiceFormOverview";
import { resolveProductWarehouseName } from "@/lib/productWarehouse";
import { useInvoiceSuggestions, type InvoiceLine, type InvoiceSuggestion } from "@/hooks/useInvoiceSuggestions";
import { buildPartyLedger, partyLiveBalance } from "@/lib/partyLedger";
import { activeSalesGroupNames } from "@/lib/salesGroupsStorage";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowRight, Eye, Edit, Trash2, CheckCircle2, Wallet, Plus, X, RotateCcw, ChevronDown, ChevronUp, Printer, MapPin, Warehouse } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { PurchaseInvoiceReviewDialog } from "@/components/PurchaseInvoiceReviewDialog";
import { Badge } from "@/components/ui/badge";
import { createPurchaseInvoiceJournal, createPurchaseReturnJournal, upsertSupplierPaymentJournal, createSupplierAdvanceJournal, repostPurchaseInvoiceJournal, voidInvoiceWithRelatedPayments, JOURNAL_UPDATED_EVENT } from "@/lib/journalEntries";
import { supplierInvoiceAccountDisplay } from "@/lib/partyBalanceDisplay";
import { dispenseStock, reverseStockByRef } from "@/lib/stockMovementsStorage";
import { lineAmountFromPiecePrice } from "@/lib/unitPricing";
import { downloadExcelTable } from "@/lib/excelExport";
import {
  loadCatalog,
  saveCatalog,
  DEFAULT_CATALOG,
  nextCatalogId,
  resolveSupplierLinks,
  primarySupplierLink,
  withSupplierLinks,
  resolveSaleUnits,
  BARCODE_TYPE_OPTIONS,
  normalizeNamedPrices,
  ensureSingleDefaultNamedPrices,
  syncScalarPricesFromLists,
  getDefaultNamedPrice,
  getDefaultPurchaseAmount,
  getDefaultSaleAmount,
  type CatalogProduct,
  type ProductSaleUnit,
  type AssemblyLine,
} from "@/lib/productCatalogStorage";
import { NamedPricesEditor } from "@/components/NamedPricesEditor";
import { loadSuppliers, adjustSupplierWallet } from "@/lib/suppliersStorage";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import {
  needsOverpaymentDecision,
  splitPayment,
  type OverpaymentChoice,
} from "@/lib/overpaymentDecision";
import { listPurchaseParties, findPurchaseParty, purchasePartyOpening } from "@/lib/partyOptions";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { MapLocationPicker } from "@/components/MapLocationPicker";
import { loadInventory, DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import {
  loadWarehouses,
  isSideBay,
  sideLocationFields,
  bayKindLabel,
} from "@/lib/warehouses";
import { filterWarehousesByScope } from "@/lib/accessScope";
import { useAuth } from "@/hooks/useAuth";
import { useErpRecords } from "@/lib/db/queries";
import { persistBusinessRecord, readBusinessRaw } from "@/lib/erpStore";
import { MultiBrandCascadeSelect, resolveBrandLinks, withBrandLinks } from "@/components/BrandCascadeSelect";
import { CategoryCascadeSelect } from "@/components/CategoryCascadeSelect";
import { OriginCountrySelect } from "@/components/OriginCountrySelect";
import { loadCategoryTree, productMatchesCategory, categoryPathFromId } from "@/lib/categoriesStorage";
import { findBrandByName, loadBrands, loadUnits, formatInnerUnitsLabel } from "@/lib/productMetaStorage";
import {
  loadSalesGroups,
  ensureDefaultSalesGroups,
  getProductTierPrice,
  getProductTierPurchasePrice,
  withProductTierPrice,
  withProductTierPurchasePrice,
  type SalesGroup,
} from "@/lib/salesGroupsStorage";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import {
  loadPurchaseInvoiceRows,
  addPurchaseReturnRow,
  savePurchaseInvoiceRows,
  upsertPurchaseInvoiceDoc,
  purchaseInvoiceKindOf,
  resolvePurchaseInvoiceCurrency,
  purchaseInvoiceMoneyView,
  formatInvoiceAmount,
  invoiceCurrencyTag,
  type PurchaseInvoiceRow,
  type StoredPurchaseItem,
} from "@/lib/purchaseInvoicesStorage";
import {
  getExchangeRate,
  toEGP,
  currencySelectOptions,
  formatFxHint,
  findCurrency,
  egpToInvoiceAmount,
  invoiceAmountToEgp,
} from "@/lib/currencyRatesStorage";
import { unitChoicesForProduct } from "@/lib/invoiceFormUtils";

type ItemLine = StoredPurchaseItem & { id: string };

function fmt(n: number) {
  return Math.round(n).toLocaleString("en-US");
}
function parseAmount(s: string) {
  return Number(String(s).replace(/,/g, "")) || 0;
}
function lid() {
  return `PL-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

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

/** تطبيق حقول المنتج الإضافية من سطر الشراء على منتج الكتالوج */
function applyExtraProductFields(
  row: CatalogProduct,
  it: StoredPurchaseItem,
  invoiceCurrency = "EGP",
): CatalogProduct {
  let next: CatalogProduct = { ...row };
  if (it.nameEn !== undefined) next.nameEn = it.nameEn || undefined;
  if (it.barcode !== undefined) {
    const bc = (it.barcode || "").trim();
    next.barcodes = bc ? [bc] : next.barcodes?.length ? next.barcodes : [];
  }
  if (it.barcodeType) next.barcodeType = it.barcodeType;
  if (it.categoryId !== undefined) {
    next.categoryId = it.categoryId || undefined;
    next.categoryPath =
      it.categoryPath ||
      (it.categoryId ? categoryPathFromId(loadCategoryTree(), it.categoryId) : undefined);
  }
  if (it.saleUnits?.length) {
    next.saleUnits = it.saleUnits;
    next.unitPiece = it.unitPiece || it.saleUnits[0]?.unitName || next.unitPiece;
    next.piecesPerUnit = it.piecesPerUnit ?? it.saleUnits[0]?.piecesPerUnit ?? next.piecesPerUnit;
    next.preferredUnit = it.preferredUnit || it.saleUnits[0]?.unitName || next.preferredUnit;
  } else {
    if (it.unitPiece) next.unitPiece = it.unitPiece;
    if (it.piecesPerUnit != null) next.piecesPerUnit = it.piecesPerUnit;
    if (it.preferredUnit) next.preferredUnit = it.preferredUnit;
    if (it.unit) next.unitPiece = next.unitPiece || it.unit;
  }
  if (it.minQtyAlert != null) next.minQtyAlert = it.minQtyAlert;
  if (it.description !== undefined) next.description = it.description || undefined;
  if (it.productStatement !== undefined) next.statement = it.productStatement || undefined;
  if (it.specs !== undefined) next.specs = it.specs || undefined;
  if (it.weight !== undefined) next.weight = it.weight || undefined;
  if (it.imageUrl !== undefined) next.imageUrl = it.imageUrl || undefined;
  if (it.imageUrl2 !== undefined) next.imageUrl2 = it.imageUrl2 || undefined;
  if (it.pdfUrl !== undefined) next.pdfUrl = it.pdfUrl || undefined;
  if (it.showInSales != null) next.showInSales = it.showInSales;
  if (it.notForSale != null) {
    next.notForSale = it.notForSale;
    if (it.notForSale) next.showInSales = false;
  }
  if (it.productType) {
    next.productType = it.productType;
    next.saleMode = it.productType === "combo" ? "assembly" : "final";
  }
  if (it.comboLines) {
    next.comboLines = it.comboLines;
    next.assemblyLines = it.comboLines;
  }
  if (it.multiSalePrices != null) next.multiSalePrices = it.multiSalePrices;
  if (it.multiPurchasePrices != null) next.multiPurchasePrices = it.multiPurchasePrices;
  if (it.salePrices?.length) {
    next.salePrices = normalizeNamedPrices(namedPricesToCatalogEgp(it.salePrices, invoiceCurrency) || it.salePrices);
  }
  if (it.purchasePrices?.length) {
    next.purchasePrices = normalizeNamedPrices(
      namedPricesToCatalogEgp(it.purchasePrices, invoiceCurrency) || it.purchasePrices,
    );
  }
  const defaultSale =
    it.defaultSalePrice ?? (it.salePrice != null && it.salePrice > 0 ? it.salePrice : undefined);
  if (defaultSale != null) {
    const egpSale = moneyToCatalogEgp(defaultSale, invoiceCurrency) ?? defaultSale;
    next.defaultSalePrice = egpSale;
    next.priceRetail = egpSale;
  }
  const defaultPurchase =
    it.defaultPurchasePrice ?? (it.unitPrice != null && it.unitPrice > 0 ? it.unitPrice : undefined);
  if (defaultPurchase != null) {
    const egpBuy = moneyToCatalogEgp(defaultPurchase, invoiceCurrency) ?? defaultPurchase;
    next.defaultPurchasePrice = egpBuy;
    next.lastPurchasePrice = egpBuy;
  }
  if (it.tierPrices && Object.keys(it.tierPrices).length) {
    next.tierPrices = {
      ...(next.tierPrices || {}),
      ...(recordToCatalogEgp(it.tierPrices, invoiceCurrency) || it.tierPrices),
    };
  }
  if (it.tierPurchasePrices && Object.keys(it.tierPurchasePrices).length) {
    next.tierPurchasePrices = {
      ...(next.tierPurchasePrices || {}),
      ...(recordToCatalogEgp(it.tierPurchasePrices, invoiceCurrency) || it.tierPurchasePrices),
    };
  }
  return syncScalarPricesFromLists(next);
}

const emptyForm = {
  supplierId: "",
  supplier: "",
  supplierIds: [] as string[],
  currency: "USD",
  amount: "",
  tax: "",
  shippingType: "FOB",
  statement: "",
  /** خصم إجمالي بنفس عملة الفاتورة */
  discount: "",
  date: new Date().toISOString().split("T")[0],
  invoiceKind: "import" as "local" | "import",
  branchId: "",
  branchName: "",
  mapsUrl: "",
};

export type PurchaseInvoiceKind = "local" | "import";

export function purchaseKindFromPath(pathname: string): PurchaseInvoiceKind {
  if (pathname.includes("/purchases/invoices/import")) return "import";
  return "local";
}

export function purchaseInvoicesListPath(kind: PurchaseInvoiceKind) {
  return `/purchases/invoices/${kind}`;
}

export function purchaseInvoiceNewPath(kind: PurchaseInvoiceKind) {
  return `/purchases/invoices/${kind}/new`;
}

export function purchaseInvoiceEditPath(kind: PurchaseInvoiceKind, id: string) {
  return `/purchases/invoices/${kind}/${encodeURIComponent(id)}/edit`;
}

export function purchaseKindLabel(kind: PurchaseInvoiceKind) {
  return kind === "local" ? "فاتورة شراء مصرية" : "فاتورة شراء استيرادية";
}

/** روابط قديمة بدون نوع → النوع المحفوظ في الفاتورة */
export function PurchaseInvoiceKindRedirect() {
  const { invoiceId } = useParams<{ invoiceId?: string }>();
  const row = loadPurchaseInvoiceRows().find((r) => r.id === invoiceId);
  const kind: PurchaseInvoiceKind = row ? purchaseInvoiceKindOf(row) : "local";
  if (!invoiceId) return <Navigate to={purchaseInvoicesListPath("local")} replace />;
  return <Navigate to={purchaseInvoiceEditPath(kind, invoiceId)} replace />;
}

function deferredPlacement(): Pick<
  StoredPurchaseItem,
  "warehouseName" | "bayName" | "shelfName" | "roomName" | "columnName"
> {
  return {
    warehouseName: "",
    bayName: "غير محدد",
    shelfName: "غير محدد",
    roomName: "غير محدد",
    columnName: "",
  };
}

function persistSupplierLink(params: {
  productId: string;
  supplierId: string;
  supplierName?: string;
  productCode: string;
  codePrefix?: string;
}) {
  const catalog = loadCatalog(DEFAULT_CATALOG);
  const p = catalog.find((x) => x.id === params.productId);
  if (!p) return;
  const links = resolveSupplierLinks(p);
  const idx = links.findIndex((l) => l.supplierId === params.supplierId);
  if (idx >= 0) {
    links[idx] = { ...links[idx], productCode: params.productCode };
  } else {
    links.push({
      supplierId: params.supplierId,
      supplierName: params.supplierName,
      codePrefix: params.codePrefix || "",
      productCode: params.productCode,
    });
  }
  saveCatalog(catalog.map((x) => (x.id === params.productId ? withSupplierLinks(x, links) : x)));
}

function askSupplierProductCode(productName: string, supplierName: string, existing?: string): string | null {
  if (existing?.trim()) return existing.trim();
  const code = window.prompt(
    `الصنف «${productName}» موجود في المخزن.\nأدخل كود المنتج عند المورد «${supplierName}» لربطه فوراً:`
  );
  if (!code?.trim()) return null;
  return code.trim();
}

/** سعر مكتوب فعلاً — الصفر قيمة مقصودة، والفاضي/NaN هو اللي يرجع للافتراضي */
function hasPriceValue(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return false;
  return Number.isFinite(Number(value));
}

function purchaseUnitsOf(l: { saleUnits?: ProductSaleUnit[]; productId?: string }) {
  if (l.saleUnits?.length) return l.saleUnits;
  if (!l.productId) return undefined;
  const cat = loadCatalog(DEFAULT_CATALOG).find((p) => p.id === l.productId);
  return cat ? resolveSaleUnits(cat) : undefined;
}

function purchaseLineAmount(l: { qty: number; unitPrice: number; unit?: string; saleUnits?: ProductSaleUnit[]; productId?: string }) {
  return lineAmountFromPiecePrice(l.qty, l.unitPrice, l.unit || "قطعة", purchaseUnitsOf(l));
}

function itemToInvoiceLine(l: ItemLine): InvoiceLine {
  const saleUnits = purchaseUnitsOf(l);
  return {
    id: l.id,
    sku: l.sku,
    productId: l.productId,
    name: l.name,
    category: l.categoryPath || "",
    serial: "",
    qty: l.qty,
    unit: l.unit || "قطعة",
    saleUnits,
    availableUnits: saleUnits?.length ? saleUnits.map((u) => u.unitName) : undefined,
    price: l.unitPrice,
    costPerPiece: l.defaultPurchasePrice || l.unitPrice,
    note: l.supplierNotes || "",
    supplierCode: l.supplierProductCode,
    warehouse:
      (l.warehouseName && l.warehouseName !== DEFERRED_WAREHOUSE_LABEL ? l.warehouseName : "") ||
      resolveProductWarehouseName({ sku: l.sku, productId: l.productId }) ||
      "",
    brand: l.brand,
    originCountry: l.originCountry,
    imageUrl: l.imageUrl,
    imageUrl2: l.imageUrl2,
    discount: 0,
    purchasePriceOptions: l.purchasePrices,
    selectedPurchasePriceId: l.selectedPurchasePriceId,
    purchasePriceLabel: l.purchasePrices?.find((p) => p.id === l.selectedPurchasePriceId)?.label,
    salePriceOptions: l.salePrices,
    selectedSalePriceId: l.selectedSalePriceId,
    priceHints: {
      defaultSale: l.defaultSalePrice,
      wholesale: undefined,
      halfWholesale: undefined,
      retail: l.salePrice,
    },
  };
}

function moneyToCatalogEgp(n: number | undefined, currency: string): number | undefined {
  if (n == null || !Number(n)) return n;
  return invoiceAmountToEgp(Number(n), currency) || Number(n);
}

function namedPricesToCatalogEgp(
  rows: { id: string; label: string; amount: number; isDefault?: boolean; color?: string; description?: string }[] | undefined,
  currency: string,
) {
  if (!rows?.length || (currency || "EGP").toUpperCase() === "EGP") return rows;
  return rows.map((r) => ({ ...r, amount: invoiceAmountToEgp(r.amount, currency) }));
}

function recordToCatalogEgp(rec: Record<string, number> | undefined, currency: string) {
  if (!rec || (currency || "EGP").toUpperCase() === "EGP") return rec;
  const next: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec)) next[k] = invoiceAmountToEgp(v, currency);
  return next;
}

/** تحديث/إنشاء منتجات الكتالوج من أسطر فاتورة الشراء → تظهر في شجرة المنتجات */
function syncCatalogFromPurchaseLines(
  items: StoredPurchaseItem[],
  invoiceCurrency = "EGP",
): StoredPurchaseItem[] {
  let catalog = loadCatalog(DEFAULT_CATALOG);
  let changed = false;
  const today = new Date().toISOString().slice(0, 10);

  const findExisting = (it: StoredPurchaseItem): CatalogProduct | undefined => {
    if (it.productId) {
      const byId = catalog.find((p) => p.id === it.productId);
      if (byId) return byId;
    }
    const codes = [it.sku, it.supplierProductCode]
      .map((c) => String(c || "").trim().toLowerCase())
      .filter(Boolean);
    if (!codes.length) return undefined;
    return catalog.find((p) => {
      const pSku = (p.warehouseSku || p.sku || "").trim().toLowerCase();
      const pSku2 = (p.sku || "").trim().toLowerCase();
      if (codes.includes(pSku) || codes.includes(pSku2)) return true;
      return resolveSupplierLinks(p).some(
        (l) => l.productCode && codes.includes(l.productCode.trim().toLowerCase())
      );
    });
  };

  const patchProduct = (row: CatalogProduct, it: StoredPurchaseItem): CatalogProduct => {
    let next = { ...row };
    const links = resolveSupplierLinks(next);
    if (it.lineSupplierId) {
      const idx = links.findIndex((l) => l.supplierId === it.lineSupplierId);
      if (idx >= 0) {
        links[idx] = {
          ...links[idx],
          productCode: it.supplierProductCode || links[idx].productCode,
          supplierProductName: it.supplierProductName || links[idx].supplierProductName,
          originCountry: it.originCountry || links[idx].originCountry,
          codePrefix: it.codePrefix || links[idx].codePrefix,
          supplierName: it.lineSupplierName || links[idx].supplierName,
          notes: it.supplierNotes !== undefined ? it.supplierNotes || undefined : links[idx].notes,
        };
      } else {
        links.push({
          supplierId: it.lineSupplierId,
          supplierName: it.lineSupplierName,
          codePrefix: it.codePrefix || "",
          productCode: it.supplierProductCode,
          supplierProductName: it.supplierProductName,
          originCountry: it.originCountry,
          notes: it.supplierNotes || undefined,
        });
      }
      next = withSupplierLinks(next, links);
    }
    const fromLine = resolveBrandLinks(it);
    const fromRow = resolveBrandLinks(next);
    const mergedBrands = [...fromLine];
    for (const b of fromRow) {
      if (!b.brandId) continue;
      if (!mergedBrands.some((m) => m.brandId === b.brandId && (m.brandPath || "") === (b.brandPath || ""))) {
        mergedBrands.push(b);
      }
    }
    next = {
      ...next,
      nameAr: it.name?.trim() || next.nameAr,
      sku: next.sku || it.sku || it.supplierProductCode || next.id,
      warehouseSku: next.warehouseSku || it.sku || it.supplierProductCode,
      lastPurchasePrice: moneyToCatalogEgp(it.unitPrice, invoiceCurrency) || next.lastPurchasePrice,
      lastPurchaseDate: today,
      cartonDetails: it.cartonDetails || next.cartonDetails,
      cbm: it.cbm ?? next.cbm,
      brand: it.brand || next.brand,
      brandPath: it.brandPath || it.brand || next.brandPath,
      brandId: it.brandId || next.brandId,
      brandNodeIds: it.brandNodeIds?.length ? it.brandNodeIds : next.brandNodeIds,
      brandLinks: mergedBrands.length ? mergedBrands : fromLine.length ? fromLine : fromRow,
      originCountry: it.originCountry || next.originCountry,
      showInSales: next.showInSales !== false,
    };
    next = applyExtraProductFields(next, it, invoiceCurrency);
    const bay = it.bayName || "غير محدد";
    const shelf = it.shelfName || "غير محدد";
    if (
      !bay.trim() ||
      !shelf.trim() ||
      bay === "غير محدد" ||
      shelf === "غير محدد" ||
      bay === "شرطة" ||
      shelf === "شرطة"
    ) {
      next = { ...next, pendingPlacement: true };
    }
    return next;
  };

  const outItems: StoredPurchaseItem[] = [];
  for (const it of items) {
    if (!it.name?.trim()) {
      outItems.push(it);
      continue;
    }
    const existing = findExisting(it);
    if (existing) {
      const patched = patchProduct(existing, it);
      catalog = catalog.map((p) => (p.id === existing.id ? patched : p));
      changed = true;
      outItems.push({ ...it, productId: existing.id, sku: it.sku || patched.sku || patched.warehouseSku });
    } else {
      const id = nextCatalogId(catalog);
      const sku = (it.sku || it.supplierProductCode || id).trim();
      let created: CatalogProduct = {
        id,
        nameAr: it.name.trim(),
        sku,
        warehouseSku: sku,
        supplierCodes: [],
        barcodes: it.barcode?.trim() ? [it.barcode.trim()] : [],
        barcodeType: it.barcodeType || "code128",
        unitPiece: it.unitPiece || it.unit || "قطعة",
        piecesPerUnit: it.piecesPerUnit || 1,
        preferredUnit: it.preferredUnit || it.unitPiece || it.unit || "قطعة",
        saleUnits: it.saleUnits,
        saleMode: it.productType === "combo" ? "assembly" : "final",
        showInSales: it.notForSale ? false : it.showInSales !== false,
        notForSale: it.notForSale,
        pendingPlacement: true,
        lastPurchasePrice: moneyToCatalogEgp(it.unitPrice, invoiceCurrency) || undefined,
        lastPurchaseDate: today,
        cartonDetails: it.cartonDetails,
        cbm: it.cbm,
        brand: it.brand,
        brandPath: it.brandPath || it.brand,
        brandId: it.brandId,
        brandNodeIds: it.brandNodeIds,
        brandLinks: resolveBrandLinks(it),
        originCountry: it.originCountry,
      };
      created = applyExtraProductFields(created, it, invoiceCurrency);
      if (it.lineSupplierId) {
        created = withSupplierLinks(created, [
          {
            supplierId: it.lineSupplierId,
            supplierName: it.lineSupplierName,
            codePrefix: it.codePrefix || "",
            productCode: it.supplierProductCode || sku,
            supplierProductName: it.supplierProductName,
            originCountry: it.originCountry,
            notes: it.supplierNotes || undefined,
            primary: true,
          },
        ]);
      }
      catalog = [created, ...catalog];
      changed = true;
      outItems.push({ ...it, productId: id, sku });
    }
  }

  if (changed) saveCatalog(catalog);
  return outItems;
}

function fillLineFromProduct(
  p: CatalogProduct,
  supplierId: string,
  suppliers: { id: string; name: string; codePrefix?: string }[],
  invoiceCurrency = "EGP",
): Partial<StoredPurchaseItem> {
  const link = resolveSupplierLinks(p).find((l) => l.supplierId === supplierId);
  const sup = suppliers.find((s) => s.id === supplierId);
  const saleUnits = resolveSaleUnits(p);
  const fx = (n?: number) => egpToInvoiceAmount(Number(n) || 0, invoiceCurrency);
  const mapNamed = (rows?: { id: string; label: string; amount: number; isDefault?: boolean; color?: string; description?: string }[]) =>
    rows?.map((r) => ({ ...r, amount: fx(r.amount) }));
  const mapRecord = (rec?: Record<string, number>) => {
    if (!rec) return rec;
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries(rec)) next[k] = fx(v);
    return next;
  };
  const egpPurchase = getDefaultPurchaseAmount(p) || p.lastPurchasePrice || p.defaultPurchasePrice || 0;
  const egpSale = getDefaultSaleAmount(p) || p.priceRetail || p.defaultSalePrice || 0;
  return {
    productId: p.id,
    sku: p.warehouseSku || p.sku || p.id,
    name: p.nameAr,
    lineSupplierId: supplierId,
    lineSupplierName: sup?.name || link?.supplierName,
    codePrefix: link?.codePrefix || (sup as { codePrefix?: string })?.codePrefix || "",
    supplierProductCode: link?.productCode || "",
    supplierProductName: link?.supplierProductName || "",
    supplierNotes: link?.notes || "",
    brand: p.brand,
    brandPath: p.brandPath || p.brand,
    brandId: p.brandId || (p.brand ? findBrandByName(p.brand)?.id : undefined),
    brandNodeIds: p.brandNodeIds || [],
    brandLinks: resolveBrandLinks(p),
    unit: p.preferredUnit || p.unitPiece || saleUnits[0]?.unitName || "قطعة",
    originCountry: link?.originCountry || p.originCountry,
    cartonDetails: p.cartonDetails,
    cbm: p.cbm,
    unitPrice: fx(egpPurchase),
    salePrice: fx(egpSale),
    nameEn: p.nameEn || "",
    barcode: p.barcodes?.[0] || "",
    barcodeType: p.barcodeType || "code128",
    categoryId: p.categoryId,
    categoryPath: p.categoryPath,
    saleUnits,
    unitPiece: p.unitPiece || saleUnits[0]?.unitName || "قطعة",
    piecesPerUnit: p.piecesPerUnit ?? saleUnits[0]?.piecesPerUnit ?? 1,
    preferredUnit: p.preferredUnit || saleUnits[0]?.unitName || p.unitPiece,
    minQtyAlert: p.minQtyAlert,
    description: p.description || "",
    productStatement: p.statement || "",
    specs: p.specs || "",
    weight: p.weight || "",
    imageUrl: p.imageUrl,
    imageUrl2: p.imageUrl2,
    pdfUrl: p.pdfUrl,
    showInSales: p.showInSales !== false,
    notForSale: !!p.notForSale,
    productType: p.productType || "single",
    comboLines: p.comboLines || p.assemblyLines || [],
    defaultSalePrice: fx(getDefaultSaleAmount(p) || p.defaultSalePrice || p.priceRetail),
    defaultPurchasePrice: fx(getDefaultPurchaseAmount(p) || p.defaultPurchasePrice || p.lastPurchasePrice),
    tierPrices: mapRecord(p.tierPrices),
    tierPurchasePrices: mapRecord(p.tierPurchasePrices),
    multiPurchasePrices: !!p.multiPurchasePrices,
    multiSalePrices: !!p.multiSalePrices,
    purchasePrices: p.purchasePrices ? mapNamed(normalizeNamedPrices(p.purchasePrices)) : undefined,
    salePrices: p.salePrices ? mapNamed(normalizeNamedPrices(p.salePrices)) : undefined,
    selectedPurchasePriceId: getDefaultNamedPrice(p.purchasePrices)?.id,
    selectedSalePriceId: getDefaultNamedPrice(p.salePrices)?.id,
  };
}

export default function PurchaseInvoicesPage() {
  const { isAdmin, accessScope } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { invoiceId: routeInvoiceId } = useParams<{ invoiceId?: string }>();
  const sectionKind = purchaseKindFromPath(location.pathname);
  const isNewRoute = /\/purchases\/invoices\/(?:local|import)\/new$/.test(location.pathname);
  const isFormRoute = isNewRoute || Boolean(routeInvoiceId);

  const invoicesQuery = useErpRecords<PurchaseInvoiceRow>("erp_purchase_invoice_rows_v1", { select: "detail" });
  const [invoices, setInvoices] = useState<PurchaseInvoiceRow[]>(() => loadPurchaseInvoiceRows());
  const invoicesHydrated = useRef(false);
  const applyingCloudInvoices = useRef(false);
  const saveLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PurchaseInvoiceRow | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [lines, setLines] = useState<ItemLine[]>([]);
  const [picker, setPicker] = useState("");
  /** مورد السطر الحالي عند البحث عن منتج */
  const [pickerSupplierId, setPickerSupplierId] = useState("");
  const [pickerCategoryId, setPickerCategoryId] = useState<string | undefined>();
  const [pickerCategoryPath, setPickerCategoryPath] = useState<string | undefined>();
  /** المنتج المختار من قائمة التصنيف */
  const [pickerProductKey, setPickerProductKey] = useState("");
  const [draft, setDraft] = useState<InvoiceLine | null>(null);
  const [filterBrand, setFilterBrand] = useState("");
  const [filterOrigin, setFilterOrigin] = useState("");
  const saleTypes = useMemo(() => activeSalesGroupNames(), []);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<PurchaseInvoiceRow | null>(null);
  const [reviewInv, setReviewInv] = useState<PurchaseInvoiceRow | null>(null);
  const [payRow, setPayRow] = useState<PurchaseInvoiceRow | null>(null);
  const [payForm, setPayForm] = useState({ amount: "", payFrom: "bank" as "cash" | "bank" });
  const [overpayAsk, setOverpayAsk] = useState<{ paid: number; due: number } | null>(null);
  const [returnRow, setReturnRow] = useState<PurchaseInvoiceRow | null>(null);
  const [returnForm, setReturnForm] = useState({ amount: "", tax: "", statement: "" });
  const [returnLines, setReturnLines] = useState<ItemLine[]>([]);
  const [extraOpenIds, setExtraOpenIds] = useState<Record<string, boolean>>({});
  const [unitAddByLine, setUnitAddByLine] = useState<Record<string, string>>({});
  const [comboPickByLine, setComboPickByLine] = useState<Record<string, string>>({});
  const [journalTick, setJournalTick] = useState(0);

  useEffect(() => {
    const bump = () => setJournalTick((t) => t + 1);
    window.addEventListener(JOURNAL_UPDATED_EVENT, bump);
    return () => window.removeEventListener(JOURNAL_UPDATED_EVENT, bump);
  }, []);

  const suppliers = useMemo(() => listPurchaseParties(), []);
  const warehouses = useMemo(
    () => filterWarehousesByScope(loadWarehouses(), accessScope, isAdmin),
    [accessScope, isAdmin],
  );
  const brands = useMemo(() => loadBrands(), []);
  const unitOptions = useMemo(() => loadUnits(), []);
  const salesGroups = useMemo(() => {
    ensureDefaultSalesGroups();
    return loadSalesGroups().filter((g) => g.active);
  }, []);
  const catalogAll = useMemo(() => loadCatalog(DEFAULT_CATALOG), [open, lines.length]);

  const patchLine = (lineId: string, patch: Partial<ItemLine>) => {
    setLines((prev) => prev.map((x) => (x.id === lineId ? { ...x, ...patch } : x)));
  };

  useEffect(() => {
    const refresh = () => {
      applyingCloudInvoices.current = true;
      setInvoices(loadPurchaseInvoiceRows());
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, []);

  useEffect(() => {
    if (!invoicesQuery.data?.rows) return;
    applyingCloudInvoices.current = true;
    setInvoices(invoicesQuery.data.rows);
  }, [invoicesQuery.data]);

  useEffect(() => {
    if (!invoicesHydrated.current) {
      invoicesHydrated.current = true;
      return;
    }
    if (applyingCloudInvoices.current) {
      applyingCloudInvoices.current = false;
      return;
    }
    if (readBusinessRaw("erp_purchase_invoice_rows_v1") === JSON.stringify(invoices)) return;
    savePurchaseInvoiceRows(invoices);
  }, [invoices]);

  const suggestions = useMemo(() => {
    const q = picker.trim().toLowerCase();
    const hasCategory = Boolean(pickerCategoryId);
    if (q.length < 1 && !hasCategory) return [];
    const tree = loadCategoryTree();
    const sid = pickerSupplierId || form.supplierId;
    const catalog = loadCatalog(DEFAULT_CATALOG)
      .filter((p) => {
        if (!productMatchesCategory(p, pickerCategoryId, tree)) return false;
        if (!sid) return true;
        return resolveSupplierLinks(p).some((l) => l.supplierId === sid);
      })
      .map((p) => {
        const link = sid
          ? resolveSupplierLinks(p).find((l) => l.supplierId === sid)
          : resolveSupplierLinks(p)[0];
        return {
          productId: p.id as string | undefined,
          sku: p.warehouseSku || p.sku || p.id,
          name: p.nameAr,
          category: p.categoryPath || "غير مصنف",
          unitPrice: p.lastPurchasePrice || p.defaultPurchasePrice || 0,
          supplierProductCode: link?.productCode || "",
          codePrefix: link?.codePrefix || "",
          brand: p.brandPath || p.brand || "",
          unit: p.unitPiece || "قطعة",
          product: p as CatalogProduct | null,
        };
      });
    const existing = loadInventory(DEFAULT_INVENTORY)
      .filter((i) => {
        if (!hasCategory) return true;
        const linked = loadCatalog(DEFAULT_CATALOG).find(
          (p) =>
            (p.warehouseSku || p.sku || p.id) === (i.productCode || i.id) ||
            p.sku === i.productCode ||
            p.nameAr === i.name
        );
        return linked ? productMatchesCategory(linked, pickerCategoryId, tree) : false;
      })
      .map((i) => ({
        productId: undefined as string | undefined,
        sku: i.productCode || i.id,
        name: i.name,
        category: i.category,
        unitPrice: i.salePrice || 0,
        supplierProductCode: "",
        codePrefix: "",
        brand: "",
        unit: i.unit || "قطعة",
        product: null as CatalogProduct | null,
      }));
    return [...catalog, ...existing]
      .filter(
        (i, index, all) =>
          all.findIndex(
            (x) => x.sku === i.sku && (x.supplierProductCode || "") === (i.supplierProductCode || "")
          ) === index
      )
      .filter((i) => {
        if (!q) return hasCategory;
        const blob = [i.name, i.sku, i.category, i.supplierProductCode, i.codePrefix, i.brand]
          .join(" ")
          .toLowerCase();
        return blob.includes(q);
      })
      .slice(0, hasCategory && !q ? 40 : 12);
  }, [picker, pickerSupplierId, form.supplierId, pickerCategoryId]);

  const invoiceSuppliers = useMemo(() => {
    const ids = form.supplierIds.length
      ? form.supplierIds
      : form.supplierId
        ? [form.supplierId]
        : [];
    return suppliers.filter((s) => ids.includes(s.id));
  }, [form.supplierIds, form.supplierId, suppliers]);

  const linesSubtotalForeign = useMemo(() => lines.reduce((s, l) => s + purchaseLineAmount(l), 0), [lines]);
  const invoiceCurrency = resolvePurchaseInvoiceCurrency(form.invoiceKind, form.currency);
  const invoiceCurLabel = invoiceCurrencyTag(invoiceCurrency);
  const exchangeRate = getExchangeRate(invoiceCurrency, "central");
  const linesSubtotalEGP = toEGP(linesSubtotalForeign, invoiceCurrency, "central");
  const discountForeign = Math.max(0, parseAmount(form.discount));
  const discountEGP = toEGP(discountForeign, invoiceCurrency, "central");
  const linesNetForeign = Math.max(0, linesSubtotalForeign - discountForeign);
  const linesNetEGP = Math.max(0, linesSubtotalEGP - discountEGP);
  const currencyOptions = useMemo(() => currencySelectOptions(true), [open]);

  const applyInvoiceSupplier = (sid: string, name: string) => {
    setPickerSupplierId(sid);
    setForm((f) => {
      const ids = f.supplierIds.length ? f.supplierIds : f.supplierId ? [f.supplierId] : [];
      const nextIds = ids.includes(sid) ? ids : [...ids, sid];
      return {
        ...f,
        supplierId: sid,
        supplier: name || f.supplier,
        supplierIds: nextIds.length ? nextIds : [sid],
      };
    });
  };

  const supplierFromCatalogProduct = (productId?: string, sku?: string) => {
    const cat = loadCatalog(DEFAULT_CATALOG).find(
      (p) => p.id === productId || p.sku === sku || p.warehouseSku === sku,
    );
    if (!cat) return null;
    const link = primarySupplierLink(cat);
    if (!link?.supplierId) return null;
    const name = suppliers.find((s) => s.id === link.supplierId)?.name || link.supplierName || "";
    return { id: link.supplierId, name, productCode: link.productCode || "" };
  };

  const addSuggestionToLines = (i: (typeof suggestions)[number]) => {
    const fromProduct = i.product ? supplierFromCatalogProduct(i.product.id, i.sku) : null;
    if (fromProduct) applyInvoiceSupplier(fromProduct.id, fromProduct.name);
    const sid = fromProduct?.id || pickerSupplierId || form.supplierId || invoiceSuppliers[0]?.id || "";
    if (!sid) {
      toast.error("المنتج غير مربوط بمورد — اربط مورداً على المنتج أو اختر المورد أولاً");
      return;
    }
    const supplierName = suppliers.find((s) => s.id === sid)?.name || fromProduct?.name || "";
    const fromCat = i.product
      ? fillLineFromProduct(i.product, sid, suppliers, invoiceCurrency)
      : {
          sku: i.sku,
          name: i.name,
          unitPrice: i.unitPrice,
          unit: i.unit,
          brand: i.brand,
          lineSupplierId: sid,
          lineSupplierName: supplierName,
          supplierProductCode: i.supplierProductCode,
          codePrefix: i.codePrefix,
        };
    const existingInWarehouse = Boolean(i.product || i.sku);
    const needsLink = existingInWarehouse && sid && !String(fromCat.supplierProductCode || "").trim();
    let supplierProductCode = fromCat.supplierProductCode || "";
    if (needsLink) {
      const asked = askSupplierProductCode(fromCat.name || i.name, supplierName, supplierProductCode);
      if (!asked) {
        toast.error("يجب إدخال كود المنتج عند المورد لربط الصنف");
        return;
      }
      supplierProductCode = asked;
      if (i.product?.id) {
        persistSupplierLink({
          productId: i.product.id,
          supplierId: sid,
          supplierName,
          productCode: asked,
          codePrefix: fromCat.codePrefix,
        });
      }
    }
    setLines((p) => [
      ...p,
      {
        ...fromCat,
        id: lid(),
        name: fromCat.name || i.name,
        qty: 1,
        unitPrice: hasPriceValue(fromCat.unitPrice) ? Number(fromCat.unitPrice) : i.unitPrice ?? 0,
        supplierProductCode,
        ...deferredPlacement(),
      },
    ]);
    setPicker("");
    setPickerProductKey("");
    toast.success(`تمت إضافة «${fromCat.name || i.name}»`);
  };

  const openEdit = (row: PurchaseInvoiceRow) => {
    setEditItem(row);
    const supplierIds =
      row.supplierIds?.length
        ? row.supplierIds
        : row.supplierId
          ? [row.supplierId]
          : [];
    const editKind = purchaseInvoiceKindOf(row);
    setForm({
      supplierId: row.supplierId || supplierIds[0] || "",
      supplier: row.supplier,
      supplierIds,
      currency: resolvePurchaseInvoiceCurrency(editKind, row.currency),
      amount: String(parseAmount(row.amountForeign)),
      tax: row.tax ? String(row.tax) : "",
      shippingType: row.shippingType,
      statement: row.statement || "",
      discount: row.discount ? String(row.discount) : "",
      date: row.date || new Date().toISOString().split("T")[0],
      invoiceKind: editKind,
      branchId: row.branchId || "",
      branchName: row.branchName || "",
      mapsUrl: row.mapsUrl || "",
    });
    setLines((row.items || []).map((it) => ({ ...it, id: lid() })));
    setPicker("");
    setPickerSupplierId(row.supplierId || supplierIds[0] || "");
    setPickerCategoryId(undefined);
    setPickerCategoryPath(undefined);
    setPickerProductKey("");
    setDraft(null);
    setOpen(true);
  };

  const confirmInvoice = (row: PurchaseInvoiceRow) => {
    if (row.confirmed) { toast.info("الفاتورة معتمدة بالفعل"); return; }
    void (async () => {
      try {
        const { postPurchaseInvoice } = await import("@/lib/db/write");
        await postPurchaseInvoice(row.id, row);
        setInvoices((prev) => prev.map((inv) => (inv.id === row.id ? { ...inv, confirmed: true } : inv)));
        toast.success("تم اعتماد الفاتورة وتسميع القيود — المخزون بعد اعتماد إذن الاستلام");
      } catch (err) {
        toast.error((err as Error).message);
      }
    })();
  };

  const openReturn = (row: PurchaseInvoiceRow) => {
    setReturnRow(row);
    setReturnForm({
      amount: String(row.subtotalEGP || 0),
      tax: String(row.tax || 0),
      statement: `مرتجع مشتريات عن فاتورة ${row.id}`,
    });
    setReturnLines((row.items || []).map((it) => ({ ...it, id: lid() })));
  };

  const columns = [
    { key: "id", label: "رقم الفاتورة" },
    { key: "supplier", label: "المورد" },
    {
      key: "currency",
      label: "العملة",
      render: (_: unknown, row: PurchaseInvoiceRow) => purchaseInvoiceMoneyView(row).currency,
    },
    {
      key: "exchangeRate",
      label: "سعر الصرف",
      render: (_: unknown, row: PurchaseInvoiceRow) => {
        const v = purchaseInvoiceMoneyView(row);
        return v.showFx
          ? `${(row.exchangeRate ?? getExchangeRate(v.currency)).toFixed(2)} ج.م`
          : "—";
      },
    },
    {
      key: "amountForeign",
      label: "مبلغ الفاتورة",
      render: (_: unknown, row: PurchaseInvoiceRow) => {
        const v = purchaseInvoiceMoneyView(row);
        return formatInvoiceAmount(v.invoiceAmount, v.currency);
      },
    },
    {
      key: "amountEGP",
      label: "بالجنيه المصري",
      render: (_: unknown, row: PurchaseInvoiceRow) => {
        const v = purchaseInvoiceMoneyView(row);
        return v.showFx ? formatInvoiceAmount(v.egpAmount, "EGP") : "—";
      },
    },
    { key: "shippingType", label: "نوع الشحن" },
    { key: "date", label: "التاريخ" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions", label: "إجراءات", render: (_: unknown, row: PurchaseInvoiceRow) => (
        <div className="flex gap-1 flex-wrap">
          {!row.confirmed && (
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-success" title="اعتماد وتسميع القيود" onClick={(e) => { e.stopPropagation(); confirmInvoice(row); }}><CheckCircle2 className="h-4 w-4" /></Button>
          )}
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-warning" title="سداد للمورد" onClick={(e) => { e.stopPropagation(); setPayRow(row); setPayForm({ amount: "", payFrom: "bank" }); }}><Wallet className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" title="مرتجع للمورد" onClick={(e) => { e.stopPropagation(); openReturn(row); }}><RotateCcw className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="تسكين" asChild>
            <Link to={`/warehouse/placement`} onClick={(e) => e.stopPropagation()}><MapPin className="h-4 w-4" /></Link>
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="للمخزن" asChild>
            <Link to={`/warehouse/receipts?fromInvoice=${encodeURIComponent(row.id)}`} onClick={(e) => e.stopPropagation()}><Warehouse className="h-4 w-4" /></Link>
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" title="مراجعة" onClick={(e) => { e.stopPropagation(); setReviewInv(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" title="طباعة" onClick={(e) => { e.stopPropagation(); setReviewInv(row); }}><Printer className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" title="تعديل" onClick={(e) => { e.stopPropagation(); navigate(purchaseInvoiceEditPath(row.invoiceKind || (row.shippingType ? "import" : "local"), row.id)); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" title="حذف" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    try {
    const primaryId = form.supplierId || form.supplierIds[0];
    const supplier = suppliers.find((s) => s.id === primaryId);
    if (!supplier) {
      toast.error("اختر مورداً رئيسياً واحداً على الأقل للسداد والتسميع");
      return;
    }
    const supplierIds = form.supplierIds.length ? form.supplierIds : [supplier.id];
    for (const l of lines) {
      if (!l.name.trim()) {
        toast.error("أكمل اسم الصنف في كل الأسطر");
        return;
      }
      if (!l.lineSupplierId) {
        toast.error(`حدد مورد الصنف للسطر: ${l.name || "بدون اسم"}`);
        return;
      }
    }
    const currency = resolvePurchaseInvoiceCurrency(form.invoiceKind, form.currency);
    const rate = currency === "EGP" ? 1 : getExchangeRate(currency, "central");
    if (currency !== "EGP" && !findCurrency(currency)) {
      toast.error(`عرّف سعر صرف ${currency} من «أسعار العملات» أولاً`);
      return;
    }
    const foreign = parseAmount(form.amount);
    const fromLines = lines.length > 0;
    const foreignSubtotal = fromLines ? linesSubtotalForeign : foreign;
    const discountF = Math.min(foreignSubtotal, Math.max(0, parseAmount(form.discount)));
    const foreignTotal = Math.max(0, foreignSubtotal - discountF);
    const subtotalEGP = fromLines ? linesSubtotalEGP : toEGP(foreign, currency, "central");
    const discountEGPVal = fromLines
      ? toEGP(discountF, currency, "central")
      : toEGP(discountF, currency, "central");
    const netEGP = Math.max(0, subtotalEGP - discountEGPVal);
    if (!subtotalEGP) { toast.error("أدخل المبلغ أو أضف أصنافاً"); return; }
    const tax = 0;
    const items: StoredPurchaseItem[] = lines.map(({ id: _id, ...line }) => ({
      ...line,
      sku: (line.sku || "").trim() || line.productId || undefined,
      lineSupplierId: line.lineSupplierId || supplier.id,
      lineSupplierName:
        line.lineSupplierName ||
        suppliers.find((s) => s.id === (line.lineSupplierId || supplier.id))?.name ||
        supplier.name,
    }));
    const amountForeignStr =
      currency === "EGP"
        ? fmt(foreignTotal)
        : foreignTotal.toLocaleString("en-US", { maximumFractionDigits: 4 });
    // تسميع/إنشاء المنتجات في الكتالوج وشجرة المنتجات قبل حفظ الفاتورة
    const syncedItems = syncCatalogFromPurchaseLines(items, currency);

    const journalFx = {
      currency,
      exchangeRate: rate,
      amountForeign: currency === "EGP" ? undefined : foreignTotal,
    };

    const extraMeta = {
      invoiceKind: form.invoiceKind,
      branchId: form.branchId || undefined,
      branchName: form.branchName || undefined,
      mapsUrl: form.mapsUrl || undefined,
      shippingType: form.invoiceKind === "local" ? "" : form.shippingType,
    };

    if (editItem) {
      const updated: PurchaseInvoiceRow = {
        ...editItem,
        supplierId: supplier.id,
        supplier: supplier.name,
        supplierIds,
        currency,
        exchangeRate: rate,
        amountForeign: amountForeignStr,
        subtotalEGP,
        discount: discountF,
        discountEGP: discountEGPVal,
        tax,
        amountEGP: fmt(netEGP + tax),
        statement: form.statement,
        items: syncedItems,
        ...extraMeta,
      };
      try {
        if (editItem.confirmed) {
          repostPurchaseInvoiceJournal({
            invoiceId: editItem.id,
            supplier: { id: supplier.id, name: supplier.name },
            subtotal: subtotalEGP,
            discount: discountEGPVal,
            tax,
            date: editItem.date,
            statement: form.statement || `فاتورة شراء ${editItem.id}`,
            ...journalFx,
            invoiceKind: form.invoiceKind,
          });
        }
        void persistBusinessRecord("erp_purchase_invoice_rows_v1", updated as unknown as Record<string, unknown>).catch((err) =>
          toast.error(err instanceof Error ? err.message : String(err)),
        );
        setInvoices(invoices.map((inv) => (inv.id === editItem.id ? updated : inv)));
        upsertPurchaseInvoiceDoc(updated);
      } catch (err) {
        toast.error((err as Error).message);
        return;
      }
      toast.success(editItem.confirmed ? "تم تعديل الفاتورة المعتمدة وتحديث القيود" : "تم حفظ مسودة فاتورة الشراء — الاعتماد من القائمة");
    } else {
      const newId = `PO-${String(invoices.length + 1).padStart(3, "0")}-${Date.now().toString().slice(-4)}`;
      const newInv: PurchaseInvoiceRow = {
        id: newId,
        supplierId: supplier.id,
        supplier: supplier.name,
        supplierIds,
        currency,
        exchangeRate: rate,
        amountForeign: amountForeignStr,
        subtotalEGP,
        discount: discountF,
        discountEGP: discountEGPVal,
        tax,
        amountEGP: fmt(netEGP + tax),
        date: form.date || new Date().toISOString().split("T")[0],
        status: "unpaid",
        confirmed: false,
        statement: form.statement,
        items: syncedItems,
        ...extraMeta,
      };
      void persistBusinessRecord("erp_purchase_invoice_rows_v1", newInv as unknown as Record<string, unknown>).catch((err) =>
        toast.error(err instanceof Error ? err.message : String(err)),
      );
      setInvoices([newInv, ...invoices]);
      upsertPurchaseInvoiceDoc(newInv);
      toast.success("تم حفظ فاتورة الشراء كمسودة — اضغط اعتماد في القائمة لتسميع القيود");
    }
    setOpen(false);
    setEditItem(null);
    setLines([]);
    setDraft(null);
    setForm({ ...emptyForm });
    setPicker("");
    setPickerSupplierId("");
    setPickerCategoryId(undefined);
    setPickerCategoryPath(undefined);
    setPickerProductKey("");
    if (isFormRoute) navigate(purchaseInvoicesListPath(sectionKind));
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const payMath = (row: PurchaseInvoiceRow, amount: number) => {
    const total = Math.max(
      0,
      row.subtotalEGP - (Number(row.discountEGP) || Number(row.discount) || 0)
    );
    const prevPaid = Number(row.paidAmount) || (row.status === "paid" ? total : 0);
    const due = Math.max(0, total - prevPaid);
    return { total, prevPaid, due, ...splitPayment(amount, due) };
  };

  const runPay = (choice: OverpaymentChoice) => {
    if (!payRow) return;
    const amount = Number(payForm.amount);
    const { total, prevPaid, applied, overpay } = payMath(payRow, amount);
    // الفائض كان بيتقص صامتاً — دلوقتي يا يتسجّل رصيداً مقدّماً عند المورد يا يُهمَل بقرار المستخدم
    const credited = choice === "wallet" ? overpay : 0;
    const newPaid = prevPaid + applied;
    try {
      upsertSupplierPaymentJournal({
        supplier: { id: payRow.supplierId, name: payRow.supplier },
        amount: newPaid,
        payFrom: payForm.payFrom,
        reference: `PAY-${payRow.id}`,
        statement: `سداد فاتورة ${payRow.id}`,
      });
      if (credited > 0) {
        createSupplierAdvanceJournal({
          supplier: { id: payRow.supplierId, name: payRow.supplier },
          amount: credited,
          payFrom: payForm.payFrom,
          statement: `فائض سداد فاتورة ${payRow.id}`,
        });
      }
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    if (credited > 0) adjustSupplierWallet(payRow.supplierId, credited);
    const status = newPaid + 0.001 >= total ? "paid" : "partial";
    setInvoices(
      invoices.map((inv) =>
        inv.id === payRow.id ? { ...inv, status, paidAmount: newPaid } : inv
      )
    );
    toast.success(
      credited > 0
        ? `تم السداد — ${applied.toLocaleString("ar-EG")} على الفاتورة و ${credited.toLocaleString("ar-EG")} رصيد مقدّم عند المورد`
        : "تم تسجيل سداد المورد وخصمه من الخزينة/البنك"
    );
    setOverpayAsk(null);
    setPayRow(null);
  };

  const doPay = () => {
    if (!payRow) return;
    const amount = Number(payForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) { toast.error("أدخل مبلغ السداد"); return; }
    const { due } = payMath(payRow, amount);
    if (needsOverpaymentDecision(amount, due)) {
      setOverpayAsk({ paid: amount, due });
      return;
    }
    runPay("wallet");
  };

  const doReturn = () => {
    if (!returnRow) return;
    const amount = Number(returnForm.amount);
    const tax = 0;
    if (!Number.isFinite(amount) || amount <= 0) { toast.error("أدخل مبلغ المرتجع"); return; }
    const id = `PR-${String(invoices.length + 1).padStart(3, "0")}-${Date.now().toString().slice(-4)}`;
    try {
      createPurchaseReturnJournal({
        returnId: id,
        supplier: { id: returnRow.supplierId, name: returnRow.supplier },
        amount,
        tax,
        statement: returnForm.statement || `مرتجع مشتريات عن فاتورة ${returnRow.id}`,
      });
      for (const it of returnLines) {
        if (it.sku && it.qty > 0) {
          dispenseStock({
            sku: it.sku,
            productName: it.name,
            qty: it.qty,
            refType: "purchase_return",
            refId: id,
            note: returnRow.supplier,
          });
        }
      }
      addPurchaseReturnRow({
        id,
        invoiceId: returnRow.id,
        supplierId: returnRow.supplierId,
        supplier: returnRow.supplier,
        amount,
        tax,
        date: new Date().toISOString().split("T")[0],
        statement: returnForm.statement,
        items: returnLines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, unitPrice: l.unitPrice })),
      });
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    const total = returnRow.subtotalEGP;
    const status = amount >= total ? "returned" : returnRow.status;
    setInvoices(invoices.map((inv) => (inv.id === returnRow.id ? { ...inv, status } : inv)));
    toast.success("تم تسجيل مردود المشتريات وتخفيض حساب المورد والمخزون");
    setReturnRow(null);
    setReturnLines([]);
  };

  const closeForm = () => {
    setOpen(false);
    setEditItem(null);
    setLines([]);
    setDraft(null);
    setPicker("");
    setForm({ ...emptyForm });
    if (isFormRoute) navigate(purchaseInvoicesListPath(sectionKind));
  };

  const openAdd = () => {
    navigate(purchaseInvoiceNewPath(sectionKind));
  };

  useEffect(() => {
    if (isNewRoute) {
      setEditItem(null);
      setForm({
        ...emptyForm,
        date: new Date().toISOString().split("T")[0],
        invoiceKind: sectionKind,
        shippingType: sectionKind === "local" ? "" : "FOB",
        currency: sectionKind === "local" ? "EGP" : emptyForm.currency,
      });
      setLines([]);
      setDraft(null);
      setPicker("");
      setPickerSupplierId("");
      setPickerCategoryId(undefined);
      setPickerCategoryPath(undefined);
      setPickerProductKey("");
      setOpen(true);
      return;
    }
    if (routeInvoiceId) {
      const row = invoices.find((r) => r.id === routeInvoiceId);
      if (!row) {
        toast.error("الفاتورة غير موجودة");
        navigate(purchaseInvoicesListPath(sectionKind));
        return;
      }
      openEdit(row);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNewRoute, routeInvoiceId]);

  const posSuggestions = useInvoiceSuggestions(picker, saleTypes[0] || "جملة", pickerCategoryId, {
    browseAll: true,
    brand: filterBrand,
    origin: filterOrigin,
    limit: 80,
    supplierId: pickerSupplierId || form.supplierId,
    purchaseMode: true,
  });

  const supplierAccount = useMemo(() => {
    const sid = form.supplierId || form.supplierIds[0];
    if (!sid) return null;
    try {
      const live = partyLiveBalance("supplier", sid, purchasePartyOpening(sid));
      const ledger = buildPartyLedger("supplier", sid, 0);
      const lastPay = [...ledger.rows].reverse().find((r) => r.refType === "payment" || r.credit > 0);
      const sides = supplierInvoiceAccountDisplay(live);
      return {
        owedToCustomer: sides.owedToCustomer,
        owedByCustomer: sides.owedByCustomer,
        lastPaymentDate: lastPay?.date,
        lastPaymentAmount: lastPay ? lastPay.debit || lastPay.credit : undefined,
        previousBalance: live,
        owedAtInvoiceDate: form.date,
        owedAtInvoiceAmount: live,
      };
    } catch {
      return null;
    }
  }, [form.supplierId, form.supplierIds, form.date, journalTick]);

  const ensureLinkForLine = (line: InvoiceLine, sidOverride?: string): string | null => {
    const sid = sidOverride || pickerSupplierId || form.supplierId || form.supplierIds[0] || "";
    const supplierName = suppliers.find((s) => s.id === sid)?.name || "";
    if (!sid || !line.productId) return line.supplierCode || "";
    const cat = loadCatalog(DEFAULT_CATALOG).find((p) => p.id === line.productId);
    const existing = cat
      ? resolveSupplierLinks(cat).find((l) => l.supplierId === sid)?.productCode
      : line.supplierCode;
    if (existing?.trim()) return existing.trim();
    const asked = askSupplierProductCode(line.name, supplierName, line.supplierCode);
    if (!asked) {
      toast.error("يجب إدخال كود المنتج عند المورد لربط الصنف");
      return null;
    }
    persistSupplierLink({
      productId: line.productId,
      supplierId: sid,
      supplierName,
      productCode: asked,
    });
    return asked;
  };

  const addPosLine = (line: InvoiceLine) => {
    const fromProduct = supplierFromCatalogProduct(line.productId, line.sku);
    if (fromProduct) applyInvoiceSupplier(fromProduct.id, fromProduct.name);
    const sid = fromProduct?.id || pickerSupplierId || form.supplierId || form.supplierIds[0] || "";
    if (!sid) {
      toast.error("المنتج غير مربوط بمورد — اربط مورداً على المنتج أو اختر المورد أولاً");
      return;
    }
    const code = ensureLinkForLine(line, sid);
    if (code == null) return;
    const cat = line.productId
      ? loadCatalog(DEFAULT_CATALOG).find((p) => p.id === line.productId)
      : undefined;
    const filled = cat ? fillLineFromProduct(cat, sid, suppliers, invoiceCurrency) : {};
    const item: ItemLine = {
      ...filled,
      id: line.id || lid(),
      name: line.name,
      qty: line.qty || 1,
      // السعر اللي كتبه المستخدم أولوية على سعر الكتالوج — والصفر سعر مقصود مش قيمة فاضية
      unitPrice: hasPriceValue(line.price) ? Number(line.price) : filled.unitPrice ?? 0,
      sku: line.sku || filled.sku,
      productId: line.productId || filled.productId,
      unit: line.unit || filled.unit,
      supplierProductCode: code,
      supplierNotes: line.note || filled.supplierNotes,
      lineSupplierId: sid,
      lineSupplierName: suppliers.find((s) => s.id === sid)?.name,
      selectedPurchasePriceId: line.selectedPurchasePriceId || filled.selectedPurchasePriceId,
      purchasePrices: line.purchasePriceOptions || filled.purchasePrices,
      ...deferredPlacement(),
      warehouseName:
        resolveProductWarehouseName({
          sku: line.sku || filled.sku,
          productId: line.productId || filled.productId,
        }) || "",
    };
    setLines((prev) => {
      const without = prev.filter((x) => x.id !== item.id);
      return [...without, item];
    });
    setDraft(itemToInvoiceLine(item));
    setPicker("");
    toast.success(`تمت إضافة «${item.name}»`);
  };

  const pickPosProduct = (s: InvoiceSuggestion) => {
    const fromProduct = supplierFromCatalogProduct(s.line.productId, s.line.sku);
    if (fromProduct) applyInvoiceSupplier(fromProduct.id, fromProduct.name);
    const sid = fromProduct?.id || pickerSupplierId || form.supplierId || form.supplierIds[0] || "";
    const catalog = loadCatalog(DEFAULT_CATALOG);
    const cat = catalog.find(
      (p) =>
        p.id === s.line.productId ||
        p.sku === s.line.sku ||
        p.warehouseSku === s.line.sku,
    );
    const filled = cat && sid ? fillLineFromProduct(cat, sid, suppliers, invoiceCurrency) : {};
    const tempItem: ItemLine = {
      ...filled,
      id: lid(),
      name: s.line.name || filled.name || "",
      qty: s.line.qty || 1,
      unitPrice: hasPriceValue(filled.unitPrice)
        ? Number(filled.unitPrice)
        : egpToInvoiceAmount(Number(s.line.price) || 0, invoiceCurrency),
      sku: s.line.sku || filled.sku,
      productId: s.line.productId || filled.productId,
      unit: s.line.unit || filled.unit,
      supplierProductCode:
        filled.supplierProductCode || fromProduct?.productCode || s.line.supplierCode || "",
      supplierNotes: s.line.note || filled.supplierNotes,
      lineSupplierId: sid,
      lineSupplierName: suppliers.find((x) => x.id === sid)?.name || fromProduct?.name,
      selectedPurchasePriceId: s.line.selectedPurchasePriceId || filled.selectedPurchasePriceId,
      purchasePrices: s.line.purchasePriceOptions || filled.purchasePrices,
      ...deferredPlacement(),
      warehouseName:
        resolveProductWarehouseName({
          sku: s.line.sku || filled.sku,
          productId: s.line.productId || filled.productId,
        }) || "",
    };
    setDraft(itemToInvoiceLine(tempItem));
    setPicker("");
  };

  const addDraftPurchaseLine = () => {
    if (!draft?.name?.trim()) {
      toast.error("اختر منتجاً أولاً");
      return;
    }
    addPosLine(draft);
    setDraft(null);
  };

  const editPurchaseLine = (id: string) => {
    const hit = lines.find((l) => l.id === id);
    if (!hit) return;
    setLines(lines.filter((l) => l.id !== id));
    setDraft(itemToInvoiceLine(hit));
    toast.info("عدّل الصنف ثم اضغط إضافة");
  };

  if (open && isFormRoute) {
    return (
      <div className="space-y-4 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={closeForm}>
              <ArrowRight className="h-4 w-4" />
              رجوع للقائمة
            </Button>
            <div>
              <h1 className="text-xl font-bold">
                {editItem ? `تعديل ${purchaseKindLabel(form.invoiceKind)}` : `${purchaseKindLabel(sectionKind)} جديدة`}
              </h1>
              <p className="text-xs text-muted-foreground">
                {purchaseKindLabel(form.invoiceKind)} — المورد والعملة{form.invoiceKind === "import" ? " والشحن" : ""} وأسعار الشراء
              </p>
            </div>
          </div>
          <Button onClick={handleSave} loading={saving} disabled={saving}>{editItem ? "حفظ التعديلات" : "إضافة الفاتورة"}</Button>
        </div>
        <div className="grid sm:grid-cols-3 gap-3 rounded-lg border p-3">
          <div>
            <Label>نوع الفاتورة</Label>
            <p className="flex h-10 items-center text-sm font-medium">
              {purchaseKindLabel(form.invoiceKind)}
            </p>
            <p className="text-[11px] text-muted-foreground">يُختار من قسم المشتريات والاستيراد</p>
          </div>
          <div>
            <Label>فرع النشاط</Label>
            <Select
              value={form.branchId || "none"}
              onValueChange={(v) => {
                const br = loadActivityBranches().find((b) => b.id === v);
                setForm({ ...form, branchId: v === "none" ? "" : v, branchName: br?.name || "" });
              }}
            >
              <SelectTrigger><SelectValue placeholder="اختر الفرع" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {loadActivityBranches().map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-3">
            <MapLocationPicker value={form.mapsUrl} onChange={(url) => setForm({ ...form, mapsUrl: url })} />
          </div>
        </div>
        <InvoiceFormOverview
          invoiceId={editItem?.id || "يُنشأ عند الحفظ"}
          date={form.date}
          onDateChange={(v) => setForm({ ...form, date: v })}
          customerId={form.supplierId}
          onCustomerChange={(id) => {
            const s = suppliers.find((x) => x.id === id);
            setForm({
              ...form,
              supplierId: id,
              supplier: s?.name || "",
              supplierIds: id ? [id] : [],
              currency: resolvePurchaseInvoiceCurrency(form.invoiceKind, s?.currency || form.currency),
            });
            setPickerSupplierId(id);
          }}
          customerOptions={suppliers.map((s) => ({
            value: s.id,
            label: s.name,
            hint: s.codePrefix || "",
          }))}
          customerAccount={supplierAccount}
          branch=""
          onBranchChange={() => undefined}
          warehouse={
            draft?.warehouse ||
            resolveProductWarehouseName({ sku: draft?.sku, productId: draft?.productId }) ||
            ""
          }
          onWarehouseChange={() => undefined}
          salesperson=""
          onSalespersonChange={() => undefined}
          saleType={saleTypes[0] || "جملة"}
          saleTypeOptions={saleTypes.length ? saleTypes : ["جملة"]}
          onSaleTypeChange={() => undefined}
          categoryId={pickerCategoryId}
          categoryPath={pickerCategoryPath}
          onCategoryChange={({ categoryId, categoryPath }) => {
            setPickerCategoryId(categoryId);
            setPickerCategoryPath(categoryPath);
            setPicker("");
          }}
          filterBrand={filterBrand}
          onFilterBrandChange={setFilterBrand}
          filterOrigin={filterOrigin}
          onFilterOriginChange={setFilterOrigin}
          picker={picker}
          onPickerChange={setPicker}
          suggestions={posSuggestions}
          onSelectSuggestion={pickPosProduct}
          onQuickPickProduct={pickPosProduct}
          draft={draft}
          onDraftNameChange={(v) => setDraft((d) => (d ? { ...d, name: v } : d))}
          onDraftSkuChange={(v) => {
            const hit = posSuggestions.find(
              (s) =>
                s.line.sku?.toLowerCase() === v.trim().toLowerCase() ||
                s.line.productId?.toLowerCase() === v.trim().toLowerCase()
            );
            if (hit) pickPosProduct(hit);
            else setDraft((d) => (d ? { ...d, sku: v } : d));
          }}
          onQtyChange={(v) => setDraft((d) => (d ? { ...d, qty: v } : d))}
          onPriceChange={(v) => setDraft((d) => (d ? { ...d, price: v } : d))}
          onUnitChange={(v) =>
            setDraft((d) =>
              d
                ? {
                    ...d,
                    unit: v,
                    saleUnits: d.saleUnits?.length ? d.saleUnits : purchaseUnitsOf(d),
                  }
                : d,
            )
          }
          onNoteChange={(v) => setDraft((d) => (d ? { ...d, note: v } : d))}
          onLineDiscountChange={(v) => setDraft((d) => (d ? { ...d, discount: v } : d))}
          onLineDiscountPctChange={(v) => setDraft((d) => (d ? { ...d, discountPct: v } : d))}
          onSupplierCodeChange={(v) => setDraft((d) => (d ? { ...d, supplierCode: v } : d))}
          onDraftWarehouseChange={() => undefined}
          unitChoices={unitChoicesForProduct(draft)}
          onAddLine={addDraftPurchaseLine}
          invoiceDiscount={parseAmount(form.discount)}
          onInvoiceDiscountChange={(v) => setForm({ ...form, discount: String(v || "") })}
          linesGross={linesSubtotalForeign}
          linesDiscountTotal={0}
          grandTotal={linesNetForeign}
          lines={lines.map(itemToInvoiceLine)}
          onRemoveLine={(id) => setLines((p) => p.filter((x) => x.id !== id))}
          onEditLine={editPurchaseLine}
          statement={form.statement}
          onStatementChange={(v) => setForm({ ...form, statement: v })}
          hideWarehouse
          partyLabel="المورد"
          mode="purchase"
          currency={invoiceCurrency}
          currencyOptions={
            form.invoiceKind === "local"
              ? [{ value: "EGP", label: "جنيه مصري (EGP)" }]
              : currencyOptions
          }
          onCurrencyChange={(v) => {
            if (form.invoiceKind === "local") return;
            setForm({ ...form, currency: v });
          }}
          shippingType={form.shippingType}
          shippingTypeOptions={form.invoiceKind === "local" ? [] : ["FOB", "CIF", "EX WORK"]}
          onShippingTypeChange={(v) => setForm({ ...form, shippingType: v })}
          exchangeRate={exchangeRate}
          grandTotalEgp={linesNetEGP}
          lastPurchasePrice={
            draft?.productId
              ? loadCatalog(DEFAULT_CATALOG).find((p) => p.id === draft.productId)?.lastPurchasePrice
              : undefined
          }
          onSelectPurchasePrice={(priceId) => {
            const opts = draft?.purchasePriceOptions || [];
            const hit = opts.find((x) => x.id === priceId);
            if (!hit || !draft) return;
            setDraft({
              ...draft,
              selectedPurchasePriceId: hit.id,
              purchasePriceLabel: hit.label,
              price: hit.amount,
              costPerPiece: hit.amount,
            });
          }}
          productsPanelTitle={
            form.supplierId
              ? `منتجات المورد${form.supplier ? ` — ${form.supplier}` : ""}`
              : "اختر مورداً لعرض منتجاته"
          }
          onPatchLine={(id, patch) => {
            setLines((prev) =>
              prev.map((l) =>
                l.id === id
                  ? {
                      ...l,
                      qty: patch.qty ?? l.qty,
                      unitPrice: patch.price ?? l.unitPrice,
                      supplierNotes: patch.note ?? l.supplierNotes,
                      supplierProductCode: patch.supplierCode ?? l.supplierProductCode,
                    }
                  : l
              )
            );
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={sectionKind === "local" ? "فواتير شراء مصرية" : "فواتير شراء استيرادية"}
        subtitle="احفظ كمسودة ثم اعتمد من القائمة لتسميع القيود — المخزون بعد إذن الاستلام"
        actionLabel={sectionKind === "local" ? "فاتورة شراء مصرية جديدة" : "فاتورة شراء استيرادية جديدة"}
        onAction={() => {
          setForm({
            ...emptyForm,
            invoiceKind: sectionKind,
            shippingType: sectionKind === "local" ? "" : "FOB",
            currency: sectionKind === "local" ? "EGP" : emptyForm.currency,
          });
          openAdd();
        }}
        onPrint={() =>
          printTable({
            title: sectionKind === "local" ? "فواتير شراء مصرية" : "فواتير شراء استيرادية",
            columns,
            data: invoices.filter((i) => purchaseInvoiceKindOf(i) === sectionKind),
          })
        }
      />
      <div className="flex justify-end -mt-4 mb-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const catalog = loadCatalog(DEFAULT_CATALOG);
            const rows: (string | number)[][] = [];
            for (const inv of invoices.filter((i) => purchaseInvoiceKindOf(i) === sectionKind)) {
              for (const it of inv.items || []) {
                const prod = catalog.find(
                  (p) => p.sku === it.sku || p.warehouseSku === it.sku || p.id === it.sku
                );
                const supplierCode =
                  it.supplierProductCode ||
                  prod?.supplierLinks?.find((l) => l.primary)?.productCode ||
                  prod?.supplierLinks?.[0]?.productCode ||
                  it.sku ||
                  "";
                rows.push([
                  inv.id,
                  inv.supplier,
                  supplierCode,
                  it.name,
                  it.qty,
                  it.cartonDetails || prod?.cartonDetails || "",
                  it.cbm ?? prod?.cbm ?? "",
                  inv.shippingType || "",
                  inv.date,
                ]);
              }
            }
            downloadExcelTable({
              filename: `purchase-invoices-${new Date().toISOString().slice(0, 10)}`,
              sheetName: "فواتير الشراء",
              columns: [
                "رقم الفاتورة",
                "المورد",
                "كود المنتج للمورد",
                "اسم المنتج",
                "الكمية",
                "تفاصيل الكرتونة",
                "CBM",
                "نوع الشحن",
                "التاريخ",
              ],
              rows,
            });
            toast.success("تم تصدير Excel");
          }}
        >
          تصدير Excel
        </Button>
      </div>
      <DataTable
        columns={columns}
        data={invoices.filter((i) => purchaseInvoiceKindOf(i) === sectionKind)}
        onRowClick={(row) => setReviewInv(row)}
      />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setEditItem(null); setLines([]); } }}>
        <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? `تعديل ${purchaseKindLabel(form.invoiceKind)}` : `${purchaseKindLabel(sectionKind)} جديدة`}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
              <Label className="text-base font-semibold">الموردون في الفاتورة (تعدد)</Label>
              <p className="text-[11px] text-muted-foreground">
                نفس المنتج ممكن ييجي من أكتر من مورد بأكواد مختلفة. المورد الرئيسي يُستخدم للسداد والتسميع المحاسبي.
              </p>
              <div className="rounded-md border bg-background p-2 max-h-36 overflow-y-auto space-y-1">
                {suppliers.map((s) => {
                  const checked = form.supplierIds.includes(s.id) || form.supplierId === s.id;
                  return (
                    <label key={s.id} className="flex items-center gap-2 text-sm cursor-pointer py-0.5">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) => {
                          const set = new Set(form.supplierIds.length ? form.supplierIds : form.supplierId ? [form.supplierId] : []);
                          if (v) set.add(s.id);
                          else set.delete(s.id);
                          const ids = Array.from(set);
                          const primary = ids.includes(form.supplierId) ? form.supplierId : ids[0] || "";
                          const prim = suppliers.find((x) => x.id === primary);
                          setForm({
                            ...form,
                            supplierIds: ids,
                            supplierId: primary,
                            supplier: prim?.name || "",
                            currency: resolvePurchaseInvoiceCurrency(
                              form.invoiceKind,
                              prim?.currency || form.currency,
                            ),
                          });
                          setPickerSupplierId(primary);
                        }}
                      />
                      <span className="flex-1">{s.name}</span>
                      <span className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                        {s.codePrefix || "—"}
                      </span>
                      {form.supplierId === s.id ? (
                        <Badge variant="default" className="text-[10px]">رئيسي</Badge>
                      ) : checked ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[10px]"
                          onClick={(e) => {
                            e.preventDefault();
                            setForm({
                              ...form,
                              supplierId: s.id,
                              supplier: s.name,
                              currency: resolvePurchaseInvoiceCurrency(
                                form.invoiceKind,
                                s.currency || form.currency,
                              ),
                            });
                            setPickerSupplierId(s.id);
                          }}
                        >
                          جعله رئيسي
                        </Button>
                      ) : null}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
            <div><Label>العملة</Label>
                {form.invoiceKind === "local" ? (
                  <p className="text-sm font-medium h-10 flex items-center">جنيه مصري (ج.م)</p>
                ) : (
                <Select value={invoiceCurrency} onValueChange={v => setForm({ ...form, currency: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {currencyOptions.map((c) => (
                      <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
              </Select>
                )}
                {invoiceCurrency !== "EGP" && (
                  <p className="text-xs text-muted-foreground mt-1">
                    سعر الصرف الحالي: <strong className="text-foreground">{exchangeRate.toFixed(2)} ج.م</strong> لكل 1 {invoiceCurrency}
                    {" · "}
                    <Link to="/purchases/currency" className="text-primary underline">تعديل الأسعار</Link>
                  </p>
                )}
            </div>
            <div><Label>نوع الشحن</Label>
                {form.invoiceKind === "local" ? (
                  <p className="text-sm text-muted-foreground h-10 flex items-center">لا ينطبق على الفاتورة المصرية</p>
                ) : (
                <Select value={form.shippingType} onValueChange={v => setForm({ ...form, shippingType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="FOB">FOB</SelectItem><SelectItem value="CIF">CIF</SelectItem><SelectItem value="EX WORK">EX WORK</SelectItem></SelectContent>
              </Select>
                )}
            </div>
            </div>

            {/* خصم إجمالي — قبل جدول الأصناف */}
            <div className="rounded-lg border border-border bg-muted/20 p-3 grid sm:grid-cols-3 gap-3 items-end">
              <div>
                <Label>الخصم الاجمالي ({invoiceCurrency})</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.discount}
                  onChange={(e) => setForm({ ...form, discount: e.target.value })}
                  placeholder="مثال: 1000"
                />
                <p className="text-[11px] text-muted-foreground mt-1">
                  يخصم من إجمالي الفاتورة قبل التسميع
                </p>
              </div>
              <div className="sm:col-span-2 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">إجمالي الأصناف</span>
                  <span className="font-semibold">
                    {fmt(lines.length ? linesSubtotalForeign : parseAmount(form.amount))} {invoiceCurLabel}
                  </span>
                </div>
                {discountForeign > 0 && (
                  <div className="flex justify-between text-destructive">
                    <span>الخصم</span>
                    <span>− {fmt(discountForeign)} {invoiceCurLabel}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold border-t pt-1">
                  <span>الصافي بعد الخصم</span>
                  <span>
                    {fmt(
                      Math.max(
                        0,
                        (lines.length ? linesSubtotalForeign : parseAmount(form.amount)) - discountForeign
                      )
                    )}{" "}
                    {invoiceCurLabel}
                  </span>
                </div>
                {invoiceCurrency !== "EGP" && (
                  <div className="flex justify-between text-primary text-xs">
                    <span>بالجنيه</span>
                    <span>{fmt(lines.length ? linesNetEGP : Math.max(0, toEGP(parseAmount(form.amount), invoiceCurrency, "central") - discountEGP))} ج.م</span>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border p-3 space-y-3">
              <Label className="text-base">اختيار المنتج عبر التصنيفات</Label>
              <p className="text-xs text-muted-foreground">
                اختار التصنيف أولاً (رئيسي ← فرعي ← …) لحد ما تظهر المنتجات، بعدين اختار المنتج من القائمة.
              </p>
              <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-3">
                <CategoryCascadeSelect
                  compact
                  value={pickerCategoryId}
                  title="1) التصنيفات"
                  hint="رئيسي ← فرعي ← … حتى تصل للصنف المطلوب"
                  onChange={(payload) => {
                    setPickerCategoryId(payload.categoryId);
                    setPickerCategoryPath(payload.categoryPath);
                    setPickerProductKey("");
                    setPicker("");
                  }}
                />
                {pickerCategoryId && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      المسار:{" "}
                      <strong className="text-foreground">{pickerCategoryPath || pickerCategoryId}</strong>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => {
                        setPickerCategoryId(undefined);
                        setPickerCategoryPath(undefined);
                        setPickerProductKey("");
                        setPicker("");
                      }}
                    >
                      مسح التصنيف
                    </Button>
                  </div>
                )}

                <div className="grid sm:grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">مورد المنتجات (اختياري)</Label>
                    <Select
                      value={pickerSupplierId || form.supplierId || "all"}
                      onValueChange={(v) => {
                        setPickerSupplierId(v === "all" ? "" : v);
                        setPickerProductKey("");
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="المورد" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">كل الموردين المختارين</SelectItem>
                        {invoiceSuppliers.map((s) => (
                          <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-2">
                    <Label className="text-xs">2) اختيار المنتج</Label>
                    <Select
                      key={`prod-${pickerCategoryId || "none"}-${lines.length}`}
                      value={pickerProductKey || undefined}
                      disabled={!pickerCategoryId || suggestions.length === 0}
                      onValueChange={(key) => {
                        const hit = suggestions.find(
                          (i) => `${i.sku}::${i.supplierProductCode || ""}` === key
                        );
                        if (hit) addSuggestionToLines(hit);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={
                            pickerCategoryId
                              ? suggestions.length
                                ? `اختر منتجاً (${suggestions.length})`
                                : "لا منتجات تحت هذا التصنيف"
                              : "اختر التصنيف أولاً"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {suggestions.map((i) => {
                          const key = `${i.sku}::${i.supplierProductCode || ""}`;
                          return (
                            <SelectItem key={key} value={key}>
                              {i.name}
                              {i.sku ? ` — ${i.sku}` : ""}
                              {i.brand ? ` · ${i.brand}` : ""}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {pickerCategoryId && (
                  <div>
                    <Label className="text-xs">تصفية داخل التصنيف (اختياري)</Label>
                    <Input
                      value={picker}
                      onChange={(e) => {
                        setPicker(e.target.value);
                        setPickerProductKey("");
                      }}
                      placeholder="صفِّ بالاسم أو الكود…"
                    />
                  </div>
                )}

                {!pickerCategoryId && (
                  <p className="text-sm text-muted-foreground rounded-md border border-dashed px-3 py-2">
                    ابدأ باختيار التصنيف من القوائم أعلاه حتى تصل للمنتج.
                  </p>
                )}
                {pickerCategoryId && suggestions.length === 0 && (
                  <p className="text-sm text-amber-700 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                    لا توجد منتجات تحت هذا التصنيف حالياً — جرّب تصنيفاً أوسع أو مورداً آخر.
                  </p>
                )}
              </div>

              {lines.map((l) => (
                <div key={l.id} className="rounded-md border border-border/60 p-3 space-y-3 bg-background">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{l.name || "سطر جديد"}</span>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setLines((p) => p.filter((x) => x.id !== l.id))}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>

                  {/* كود المنتج + العلامة + اسم المورد — نفس الكارت */}
                  <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
                    <p className="text-xs font-semibold text-primary">كود المنتج · العلامة · المورد</p>
                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-12 sm:col-span-4">
                        <Label className="text-xs">اسم المورد</Label>
                        <Select
                          value={l.lineSupplierId || ""}
                          onValueChange={(sid) => {
                            const s = suppliers.find((x) => x.id === sid);
                            const cat = l.productId
                              ? loadCatalog(DEFAULT_CATALOG).find((p) => p.id === l.productId)
                              : undefined;
                            const filled = cat ? fillLineFromProduct(cat, sid, suppliers, invoiceCurrency) : {};
                            setLines((p) =>
                              p.map((x) =>
                                x.id === l.id
                                  ? {
                                      ...x,
                                      ...filled,
                                      lineSupplierId: sid,
                                      lineSupplierName: s?.name,
                                      name: x.name || filled.name || "",
                                    }
                                  : x
                              )
                            );
                          }}
                        >
                          <SelectTrigger><SelectValue placeholder="اختر المورد" /></SelectTrigger>
                          <SelectContent>
                            {(invoiceSuppliers.length ? invoiceSuppliers : suppliers).map((s) => (
                              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-12 sm:col-span-4">
                        <Label className="text-xs">اسم الصنف عند المورد</Label>
                        <Input
                          value={l.supplierProductName || ""}
                          onChange={(e) =>
                            setLines((p) =>
                              p.map((x) => (x.id === l.id ? { ...x, supplierProductName: e.target.value } : x))
                            )
                          }
                          placeholder="اسم الصنف عند المورد"
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-4">
                        <Label className="text-xs">كود المنتج عند المورد</Label>
                        <Input
                          dir="ltr"
                          className="font-mono"
                          value={l.supplierProductCode || ""}
                          onChange={(e) =>
                            setLines((p) =>
                              p.map((x) => (x.id === l.id ? { ...x, supplierProductCode: e.target.value } : x))
                            )
                          }
                          placeholder="مثال: mr1230005"
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-4">
                        <Label className="text-xs">بادئة المورد</Label>
                        <Input dir="ltr" className="font-mono bg-muted" value={l.codePrefix || ""} readOnly />
                      </div>
                      <div className="col-span-6 sm:col-span-4">
                        <Label className="text-xs">SKU داخلي</Label>
                        <Input dir="ltr" className="font-mono bg-muted" value={l.sku || ""} readOnly />
                      </div>
                      <div className="col-span-12">
                        <MultiBrandCascadeSelect
                          compact
                          brands={brands}
                          value={resolveBrandLinks(l)}
                          onChange={(links) =>
                            setLines((p) =>
                              p.map((x) =>
                                x.id === l.id
                                  ? ({ ...withBrandLinks({ ...x }, links) } as ItemLine)
                                  : x
                              )
                            )
                          }
                          allowedBrandIds={(() => {
                            const s = suppliers.find((x) => x.id === l.lineSupplierId);
                            return s?.brandIds?.length ? s.brandIds : undefined;
                          })()}
                          title="العلامات التجارية (أكثر من علامة لنفس المنتج)"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-12 sm:col-span-5">
                      <Label className="text-xs">اسم الصنف</Label>
                      <Input value={l.name} onChange={(e) => setLines((p) => p.map((x) => x.id === l.id ? { ...x, name: e.target.value } : x))} />
                    </div>
                    <div className="col-span-6 sm:col-span-2">
                      <Label className="text-xs">الوحدة</Label>
                      <Input value={l.unit || ""} onChange={(e) => setLines((p) => p.map((x) => x.id === l.id ? { ...x, unit: e.target.value } : x))} />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <Label className="text-xs">كمية</Label>
                      <Input type="number" min={1} value={l.qty} onChange={(e) => setLines((p) => p.map((x) => x.id === l.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x))} />
                    </div>
                    {l.multiPurchasePrices && (l.purchasePrices?.length || 0) > 0 ? (
                      <div className="col-span-6 sm:col-span-3">
                        <Label className="text-xs">اختيار سعر الشراء</Label>
                        <Select
                          value={l.selectedPurchasePriceId || getDefaultNamedPrice(l.purchasePrices)?.id || ""}
                          onValueChange={(id) => {
                            const row = (l.purchasePrices || []).find((x) => x.id === id);
                            patchLine(l.id, {
                              selectedPurchasePriceId: id,
                              unitPrice: row?.amount ?? l.unitPrice,
                              defaultPurchasePrice: row?.isDefault ? row.amount : l.defaultPurchasePrice,
                            });
                          }}
                        >
                          <SelectTrigger><SelectValue placeholder="اختر سعر شراء" /></SelectTrigger>
                          <SelectContent>
                            {(l.purchasePrices || []).map((pr) => (
                              <SelectItem key={pr.id} value={pr.id}>
                                {pr.label || "بدون اسم"} — {pr.amount.toLocaleString("ar-EG")}
                                {pr.isDefault ? " (افتراضي)" : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                    <div className="col-span-4 sm:col-span-3">
                      <Label className="text-xs">سعر الشراء ({invoiceCurLabel})</Label>
                      <Input type="number" min={0} value={l.unitPrice || ""} onChange={(e) => setLines((p) => p.map((x) => x.id === l.id ? { ...x, unitPrice: Math.max(0, Number(e.target.value) || 0) } : x))} />
                    </div>
                    {l.multiSalePrices && (l.salePrices?.length || 0) > 0 ? (
                      <div className="col-span-6 sm:col-span-3">
                        <Label className="text-xs">اختيار سعر البيع</Label>
                        <Select
                          value={l.selectedSalePriceId || getDefaultNamedPrice(l.salePrices)?.id || ""}
                          onValueChange={(id) => {
                            const row = (l.salePrices || []).find((x) => x.id === id);
                            patchLine(l.id, {
                              selectedSalePriceId: id,
                              salePrice: row?.amount ?? l.salePrice,
                              defaultSalePrice: row?.isDefault ? row.amount : l.defaultSalePrice,
                            });
                          }}
                        >
                          <SelectTrigger><SelectValue placeholder="اختر سعر بيع" /></SelectTrigger>
                          <SelectContent>
                            {(l.salePrices || []).map((pr) => (
                              <SelectItem key={pr.id} value={pr.id}>
                                {pr.label || "بدون اسم"} — {pr.amount.toLocaleString("ar-EG")}
                                {pr.isDefault ? " (افتراضي)" : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                    <div className="col-span-4 sm:col-span-3">
                      <Label className="text-xs">سعر بيع المخزن</Label>
                      <Input type="number" min={0} value={l.salePrice || ""} onChange={(e) => setLines((p) => p.map((x) => x.id === l.id ? { ...x, salePrice: Math.max(0, Number(e.target.value) || 0) } : x))} />
                    </div>
                    <div className="col-span-12 sm:col-span-3">
                      <Label className="text-xs">مكان التخزين</Label>
                      <Input
                        value={
                          (l.warehouseName && l.warehouseName !== DEFERRED_WAREHOUSE_LABEL
                            ? l.warehouseName
                            : resolveProductWarehouseName({ sku: l.sku, productId: l.productId })) || "—"
                        }
                        readOnly
                        className="bg-muted"
                      />
                      <p className="text-[10px] text-muted-foreground mt-1">يسكّنه مسؤول المخزن لاحقاً</p>
                    </div>
                    {(() => {
                      const wh = warehouses.find((w) => w.id === l.warehouseId || w.name === l.warehouseName);
                      const room = wh?.rooms.find((r) => r.name === l.roomName);
                      const bay = room?.bays.find((b) => b.name === l.bayName);
                      const side = isSideBay(bay);
                      const col = bay?.columns.find((c) => c.name === l.columnName) ?? bay?.columns[0];
                      return (
                        <>
                    <div className="col-span-6 sm:col-span-3">
                      <Label className="text-xs">الغرفة</Label>
                      <Select
                        value={l.roomName || ""}
                        onValueChange={(roomName) =>
                          setLines((p) =>
                            p.map((x) =>
                              x.id === l.id
                                ? { ...x, roomName, bayName: "", columnName: "", shelfName: "" }
                                : x
                            )
                          )
                        }
                        disabled={!wh}
                      >
                        <SelectTrigger><SelectValue placeholder="اختر الغرفة" /></SelectTrigger>
                        <SelectContent>
                          {(wh?.rooms || []).map((r) => (
                            <SelectItem key={r.id} value={r.name}>{r.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-6 sm:col-span-3">
                      <Label className="text-xs">باكية أو جانب</Label>
                      <Select
                        value={l.bayName || ""}
                        onValueChange={(bayName) => {
                          const selected = room?.bays.find((b) => b.name === bayName);
                          const sideFields = sideLocationFields();
                          setLines((p) =>
                            p.map((x) =>
                              x.id === l.id
                                ? isSideBay(selected)
                                  ? {
                                      ...x,
                                      bayName,
                                      columnName: sideFields.columnName,
                                      shelfName: sideFields.shelfName,
                                    }
                                  : { ...x, bayName, columnName: "", shelfName: "" }
                                : x
                            )
                          );
                        }}
                        disabled={!room}
                      >
                        <SelectTrigger><SelectValue placeholder="باكية / جانب" /></SelectTrigger>
                        <SelectContent>
                          {(room?.bays || []).map((b) => (
                            <SelectItem key={b.id} value={b.name}>
                              {b.name} ({bayKindLabel(b.bayKind)})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {side ? (
                      <div className="col-span-12 sm:col-span-3 flex items-end">
                        <p className="text-[11px] text-amber-800 rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-2 w-full">
                          جانب — تخزين مباشر بدون رف
                        </p>
                      </div>
                    ) : (
                      <>
                    <div className="col-span-6 sm:col-span-2">
                      <Label className="text-xs">العمود</Label>
                      <Select
                        value={l.columnName || col?.name || ""}
                        onValueChange={(columnName) =>
                          setLines((p) =>
                            p.map((x) =>
                              x.id === l.id ? { ...x, columnName, shelfName: "" } : x
                            )
                          )
                        }
                        disabled={!bay}
                      >
                        <SelectTrigger><SelectValue placeholder="عمود" /></SelectTrigger>
                        <SelectContent>
                          {(bay?.columns || []).map((c) => (
                            <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-6 sm:col-span-2">
                      <Label className="text-xs">الرف</Label>
                      <Select
                        value={l.shelfName || ""}
                        onValueChange={(shelfName) =>
                          setLines((p) =>
                            p.map((x) => (x.id === l.id ? { ...x, shelfName } : x))
                          )
                        }
                        disabled={!col}
                      >
                        <SelectTrigger><SelectValue placeholder="رف" /></SelectTrigger>
                        <SelectContent>
                          {(col?.slots || []).map((s) => (
                            <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                      </>
                    )}
                        </>
                      );
                    })()}
                    <div className="col-span-6 sm:col-span-2">
                      <Label className="text-xs">بلد المنشأ</Label>
                      <OriginCountrySelect
                        value={l.originCountry}
                        onChange={(originCountry) =>
                          setLines((p) =>
                            p.map((x) => (x.id === l.id ? { ...x, originCountry } : x))
                          )
                        }
                        placeholder="ابحث عن البلد…"
                      />
                    </div>
                    <div className="col-span-6 sm:col-span-2">
                      <Label className="text-xs">CBM</Label>
                      <Input type="number" min={0} value={l.cbm ?? ""} onChange={(e) => setLines((p) => p.map((x) => x.id === l.id ? { ...x, cbm: e.target.value ? Number(e.target.value) : undefined } : x))} />
                    </div>
                    <div className="col-span-12">
                      <Label className="text-xs">تفاصيل الكرتونة / ملاحظات الصنف</Label>
                      <Textarea
                        rows={2}
                        value={l.cartonDetails ?? ""}
                        onChange={(e) =>
                          setLines((p) =>
                            p.map((x) => (x.id === l.id ? { ...x, cartonDetails: e.target.value } : x))
                          )
                        }
                      />
                    </div>
                  </div>

                  {/* باقي حقول إضافة المنتج — ظاهرة افتراضياً تحت كل سطر */}
                  <div className="mt-2 space-y-3 rounded-lg border-2 border-primary/40 bg-primary/5 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/20 pb-2">
                      <p className="text-sm font-bold text-primary">
                        بيانات المنتج الإضافية (من فورم إضافة منتج)
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1"
                        onClick={() =>
                          setExtraOpenIds((s) => ({
                            ...s,
                            [l.id]: s[l.id] === false,
                          }))
                        }
                      >
                        {extraOpenIds[l.id] !== false ? (
                          <>
                            <ChevronUp className="h-4 w-4" /> إخفاء التفاصيل
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-4 w-4" /> إظهار التفاصيل
                          </>
                        )}
                      </Button>
                    </div>
                    {extraOpenIds[l.id] !== false && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-12 sm:col-span-6">
                          <Label className="text-xs">الاسم بالإنجليزية</Label>
                          <Input
                            dir="ltr"
                            value={l.nameEn || ""}
                            onChange={(e) => patchLine(l.id, { nameEn: e.target.value })}
                            placeholder="English name"
                          />
                        </div>
                        <div className="col-span-12 sm:col-span-6">
                          <CategoryCascadeSelect
                            compact
                            title="التصنيف"
                            hint=""
                            value={l.categoryId}
                            onChange={(payload) =>
                              patchLine(l.id, {
                                categoryId: payload.categoryId,
                                categoryPath: payload.categoryPath,
                              })
                            }
                          />
                        </div>
                        <div className="col-span-8 sm:col-span-5">
                          <Label className="text-xs">الباركود</Label>
                          <Input
                            dir="ltr"
                            className="font-mono"
                            value={l.barcode || ""}
                            onChange={(e) => patchLine(l.id, { barcode: e.target.value })}
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-3">
                          <Label className="text-xs">نوع الباركود</Label>
                          <Select
                            value={l.barcodeType || "code128"}
                            onValueChange={(barcodeType) => patchLine(l.id, { barcodeType })}
                          >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {BARCODE_TYPE_OPTIONS.map((o) => (
                                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-6 sm:col-span-2">
                          <Label className="text-xs">تنبيه الكمية</Label>
                          <Input
                            type="number"
                            min={0}
                            value={l.minQtyAlert ?? ""}
                            onChange={(e) =>
                              patchLine(l.id, {
                                minQtyAlert: e.target.value ? Number(e.target.value) : undefined,
                              })
                            }
                          />
                        </div>
                        <div className="col-span-6 sm:col-span-2">
                          <Label className="text-xs">الوزن</Label>
                          <Input
                            value={l.weight || ""}
                            onChange={(e) => patchLine(l.id, { weight: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="rounded-md border p-2 space-y-2">
                        <Label className="text-xs font-semibold">وحدات البيع</Label>
                        <div className="flex flex-wrap gap-2">
                          {(l.saleUnits || []).map((u) => {
                            const meta = unitOptions.find((x) => x.name === u.unitName);
                            return (
                              <div
                                key={u.unitName}
                                className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs"
                              >
                                <span className="font-medium">{u.unitName}</span>
                                <span className="text-muted-foreground">
                                  ({meta ? formatInnerUnitsLabel(meta) : `= ${u.piecesPerUnit} قطعة`})
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-5 w-5 text-destructive"
                                  onClick={() => {
                                    const next = (l.saleUnits || []).filter((x) => x.unitName !== u.unitName);
                                    patchLine(l.id, {
                                      saleUnits: next,
                                      unitPiece: next[0]?.unitName || l.unit || "قطعة",
                                      piecesPerUnit: next[0]?.piecesPerUnit || 1,
                                      preferredUnit: next[0]?.unitName,
                                      unit: next[0]?.unitName || l.unit,
                                    });
                                  }}
                                >
                                  <X className="h-3 w-3" />
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2">
                          <div>
                            <Label className="text-xs">إضافة وحدة</Label>
                            <Select
                              value={unitAddByLine[l.id] || undefined}
                              onValueChange={(name) => {
                                const unit = unitOptions.find((u) => u.name === name);
                                if (!unit) return;
                                const current = l.saleUnits || [];
                                if (current.some((x) => x.unitName === unit.name)) {
                                  toast.error("الوحدة مضافة بالفعل");
                                  return;
                                }
                                const row: ProductSaleUnit = {
                                  unitName: unit.name,
                                  piecesPerUnit: unit.piecesPerUnit || 1,
                                };
                                const next = [...current, row];
                                patchLine(l.id, {
                                  saleUnits: next,
                                  unitPiece: next[0].unitName,
                                  piecesPerUnit: next[0].piecesPerUnit,
                                  preferredUnit: l.preferredUnit || next[0].unitName,
                                  unit: l.unit || next[0].unitName,
                                });
                                setUnitAddByLine((s) => ({ ...s, [l.id]: "" }));
                              }}
                            >
                              <SelectTrigger><SelectValue placeholder="من قسم الوحدات…" /></SelectTrigger>
                              <SelectContent>
                                {unitOptions
                                  .filter((u) => !(l.saleUnits || []).some((x) => x.unitName === u.name))
                                  .map((unit) => (
                                    <SelectItem key={unit.id || unit.name} value={unit.name}>
                                      {unit.name}
                                      {unit.piecesPerUnit > 1 ? ` (= ${unit.piecesPerUnit} قطعة)` : ""}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label className="text-xs">الوحدة المفضلة</Label>
                            <Select
                              value={l.preferredUnit || l.saleUnits?.[0]?.unitName || l.unit || "قطعة"}
                              onValueChange={(preferredUnit) =>
                                patchLine(l.id, { preferredUnit, unit: preferredUnit, unitPiece: preferredUnit })
                              }
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {(l.saleUnits?.length
                                  ? l.saleUnits
                                  : [{ unitName: l.unit || "قطعة", piecesPerUnit: 1 }]
                                ).map((u) => (
                                  <SelectItem key={u.unitName} value={u.unitName}>{u.unitName}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-12 sm:col-span-6">
                          <Label className="text-xs">وصف المنتج</Label>
                          <Textarea
                            rows={2}
                            value={l.description || ""}
                            onChange={(e) => patchLine(l.id, { description: e.target.value })}
                          />
                        </div>
                        <div className="col-span-12 sm:col-span-6">
                          <Label className="text-xs">بيان المنتج</Label>
                          <Textarea
                            rows={2}
                            value={l.productStatement || ""}
                            onChange={(e) => patchLine(l.id, { productStatement: e.target.value })}
                          />
                        </div>
                        <div className="col-span-12 sm:col-span-6">
                          <Label className="text-xs">المواصفات</Label>
                          <Textarea
                            rows={2}
                            value={l.specs || ""}
                            onChange={(e) => patchLine(l.id, { specs: e.target.value })}
                          />
                        </div>
                        <div className="col-span-12 sm:col-span-6">
                          <Label className="text-xs">ملاحظات المورد (على رابط المورد)</Label>
                          <Textarea
                            rows={2}
                            value={l.supplierNotes || ""}
                            onChange={(e) => patchLine(l.id, { supplierNotes: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={l.showInSales !== false}
                            onCheckedChange={(v) =>
                              patchLine(l.id, { showInSales: !!v, notForSale: !v ? l.notForSale : false })
                            }
                          />
                          يظهر في المبيعات
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={!!l.notForSale}
                            onCheckedChange={(v) =>
                              patchLine(l.id, { notForSale: !!v, showInSales: v ? false : l.showInSales !== false })
                            }
                          />
                          ليس للبيع
                        </label>
                      </div>

                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-12 sm:col-span-4">
                          <Label className="text-xs">نوع المنتج</Label>
                          <Select
                            value={l.productType || "single"}
                            onValueChange={(v) =>
                              patchLine(l.id, {
                                productType: v as "single" | "variant" | "combo",
                                comboLines: v === "combo" ? l.comboLines || [] : undefined,
                              })
                            }
                          >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="single">منتج فردي</SelectItem>
                              <SelectItem value="variant">متغير</SelectItem>
                              <SelectItem value="combo">كومبو / تجميعة</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-1 lg:grid-cols-2 gap-2">
                        <NamedPricesEditor
                          compact
                          title="أسعار البيع (كتالوج)"
                          enabled={!!l.multiSalePrices}
                          onEnabledChange={(multiSalePrices) => {
                            const salePrices =
                              multiSalePrices && !(l.salePrices?.length)
                                ? normalizeNamedPrices([
                                    {
                                      id: `NP-sale-${l.id}`,
                                      label: "افتراضي",
                                      amount: Number(l.defaultSalePrice || l.salePrice || 0) || 0,
                                      isDefault: true,
                                    },
                                  ])
                                : l.salePrices || [];
                            const def = getDefaultNamedPrice(salePrices);
                            patchLine(l.id, {
                              multiSalePrices,
                              salePrices,
                              selectedSalePriceId: def?.id,
                              salePrice: def?.amount ?? l.salePrice,
                              defaultSalePrice: def?.amount ?? l.defaultSalePrice,
                            });
                          }}
                          prices={l.salePrices || []}
                          onChange={(salePrices) => {
                            const rows = ensureSingleDefaultNamedPrices(salePrices);
                            const def = getDefaultNamedPrice(rows);
                            patchLine(l.id, {
                              multiSalePrices: true,
                              salePrices: rows,
                              selectedSalePriceId: def?.id || l.selectedSalePriceId,
                              defaultSalePrice: def?.amount,
                              salePrice: def?.amount ?? l.salePrice,
                            });
                          }}
                          singleLabel="سعر بيع افتراضي"
                          singleValue={l.defaultSalePrice ?? ""}
                          onSingleChange={(defaultSalePrice) =>
                            patchLine(l.id, { defaultSalePrice, salePrice: defaultSalePrice ?? l.salePrice })
                          }
                        />
                        <NamedPricesEditor
                          compact
                          title="أسعار الشراء (كتالوج)"
                          enabled={!!l.multiPurchasePrices}
                          onEnabledChange={(multiPurchasePrices) => {
                            const purchasePrices =
                              multiPurchasePrices && !(l.purchasePrices?.length)
                                ? normalizeNamedPrices([
                                    {
                                      id: `NP-buy-${l.id}`,
                                      label: "افتراضي",
                                      amount: Number(l.defaultPurchasePrice || l.unitPrice || 0) || 0,
                                      isDefault: true,
                                    },
                                  ])
                                : l.purchasePrices || [];
                            const def = getDefaultNamedPrice(purchasePrices);
                            patchLine(l.id, {
                              multiPurchasePrices,
                              purchasePrices,
                              selectedPurchasePriceId: def?.id,
                              unitPrice: def?.amount ?? l.unitPrice,
                              defaultPurchasePrice: def?.amount ?? l.defaultPurchasePrice,
                            });
                          }}
                          prices={l.purchasePrices || []}
                          onChange={(purchasePrices) => {
                            const rows = ensureSingleDefaultNamedPrices(purchasePrices);
                            const def = getDefaultNamedPrice(rows);
                            patchLine(l.id, {
                              multiPurchasePrices: true,
                              purchasePrices: rows,
                              selectedPurchasePriceId: def?.id || l.selectedPurchasePriceId,
                              defaultPurchasePrice: def?.amount,
                              unitPrice: def?.amount ?? l.unitPrice,
                            });
                          }}
                          singleLabel="سعر شراء افتراضي"
                          singleValue={l.defaultPurchasePrice ?? ""}
                          onSingleChange={(defaultPurchasePrice) =>
                            patchLine(l.id, {
                              defaultPurchasePrice,
                              unitPrice: defaultPurchasePrice ?? l.unitPrice,
                            })
                          }
                        />
                      </div>

                      {salesGroups.length > 0 && (
                        <div className="rounded-md border p-2 space-y-2">
                          <Label className="text-xs font-semibold">مجموعات الأسعار (شراء + بيع)</Label>
                          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2">
                            {salesGroups.map((g: SalesGroup) => {
                              const probe = {
                                tierPrices: l.tierPrices,
                                tierPurchasePrices: l.tierPurchasePrices,
                                priceRetail: l.salePrice,
                                defaultSalePrice: l.defaultSalePrice,
                              } as CatalogProduct;
                              const sale = getProductTierPrice(probe, g);
                              const purchase = getProductTierPurchasePrice(probe, g);
                              return (
                                <div key={g.id} className="rounded border p-1.5 space-y-1">
                                  <Label className="text-xs font-semibold">{g.name}</Label>
                                  <div className="grid grid-cols-2 gap-1">
                                    <Input
                                      type="number"
                                      min={0}
                                      placeholder="شراء"
                                      value={purchase > 0 ? purchase : ""}
                                      onChange={(e) => {
                                        const next = withProductTierPurchasePrice(
                                          probe,
                                          g,
                                          e.target.value ? Number(e.target.value) : undefined
                                        );
                                        patchLine(l.id, { tierPurchasePrices: next.tierPurchasePrices });
                                      }}
                                    />
                                    <Input
                                      type="number"
                                      min={0}
                                      placeholder="بيع"
                                      value={sale > 0 ? sale : ""}
                                      onChange={(e) => {
                                        const next = withProductTierPrice(
                                          probe,
                                          g,
                                          e.target.value ? Number(e.target.value) : undefined
                                        );
                                        patchLine(l.id, { tierPrices: next.tierPrices });
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {(l.productType || "single") === "combo" && (
                        <div className="rounded-md border border-primary/20 p-2 space-y-2">
                          <Label className="text-xs font-semibold">مكوّنات الكومبو</Label>
                          <Select
                            value={comboPickByLine[l.id] || undefined}
                            onValueChange={(pid) => {
                              const p = catalogAll.find((x) => x.id === pid);
                              if (!p) return;
                              const current = l.comboLines || [];
                              if (current.some((c) => c.productId === p.id || c.sku === (p.sku || p.id))) {
                                toast.error("المكوّن مضاف بالفعل");
                                return;
                              }
                              const row: AssemblyLine = {
                                productId: p.id,
                                sku: p.warehouseSku || p.sku || p.id,
                                name: p.nameAr,
                                qty: 1,
                              };
                              patchLine(l.id, { comboLines: [...current, row] });
                              setComboPickByLine((s) => ({ ...s, [l.id]: "" }));
                            }}
                          >
                            <SelectTrigger><SelectValue placeholder="أضف مكوّناً من الكتالوج…" /></SelectTrigger>
                            <SelectContent>
                              {catalogAll.slice(0, 80).map((p) => (
                                <SelectItem key={p.id} value={p.id}>{p.nameAr}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {(l.comboLines || []).map((c, idx) => (
                            <div key={`${c.sku}-${idx}`} className="flex items-center gap-2">
                              <span className="flex-1 text-xs truncate">{c.name}</span>
                              <Input
                                type="number"
                                min={1}
                                className="h-8 w-20"
                                value={c.qty}
                                onChange={(e) => {
                                  const qty = Math.max(1, Number(e.target.value) || 1);
                                  const next = (l.comboLines || []).map((x, i) =>
                                    i === idx ? { ...x, qty } : x
                                  );
                                  patchLine(l.id, { comboLines: next });
                                }}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive"
                                onClick={() =>
                                  patchLine(l.id, {
                                    comboLines: (l.comboLines || []).filter((_, i) => i !== idx),
                                  })
                                }
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-12 sm:col-span-4 space-y-1">
                          <Label className="text-xs">صورة 1</Label>
                          <Input
                            type="file"
                            accept="image/*"
                            className="text-xs"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const { persistProductImage } = await import("@/lib/productImageUpload");
                                const imageUrl = await persistProductImage(file);
                                patchLine(l.id, { imageUrl });
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "تعذر رفع الصورة");
                              }
                            }}
                          />
                          {l.imageUrl ? (
                            <img src={l.imageUrl} alt="" className="h-16 w-16 object-cover rounded border" />
                          ) : null}
                        </div>
                        <div className="col-span-12 sm:col-span-4 space-y-1">
                          <Label className="text-xs">صورة 2</Label>
                          <Input
                            type="file"
                            accept="image/*"
                            className="text-xs"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const { persistProductImage } = await import("@/lib/productImageUpload");
                                const imageUrl2 = await persistProductImage(file);
                                patchLine(l.id, { imageUrl2 });
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "تعذر رفع الصورة");
                              }
                            }}
                          />
                          {l.imageUrl2 ? (
                            <img src={l.imageUrl2} alt="" className="h-16 w-16 object-cover rounded border" />
                          ) : null}
                        </div>
                        <div className="col-span-12 sm:col-span-4 space-y-1">
                          <Label className="text-xs">ملف PDF</Label>
                          <Input
                            type="file"
                            accept="application/pdf,.pdf"
                            className="text-xs"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const pdfUrl = await readFileAsDataUrl(file, "pdf");
                                patchLine(l.id, { pdfUrl });
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "تعذر رفع الملف");
                              }
                            }}
                          />
                          {l.pdfUrl ? (
                            <a href={l.pdfUrl} target="_blank" rel="noreferrer" className="text-xs text-primary underline">
                              عرض PDF
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    )}
                  </div>
                </div>
              ))}

              {lines.length > 0 && (
                <div className="space-y-1 text-sm font-semibold pt-1">
                  <div className="flex justify-between">
                    <span>إجمالي الأصناف ({invoiceCurLabel})</span>
                    <span>{fmt(linesSubtotalForeign)} {invoiceCurLabel}</span>
                  </div>
                  {discountForeign > 0 && (
                    <div className="flex justify-between text-destructive">
                      <span>الخصم الاجمالي</span>
                      <span>− {fmt(discountForeign)} {invoiceCurLabel}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>الصافي</span>
                    <span>{fmt(linesNetForeign)} {invoiceCurLabel}</span>
                  </div>
                  {invoiceCurrency !== "EGP" && (
                    <div className="flex justify-between text-primary">
                      <span>بالجنيه (× {exchangeRate.toFixed(2)})</span>
                      <span>{fmt(linesNetEGP)} ج.م</span>
                    </div>
                  )}
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={() =>
                  setLines((p) => [
                    ...p,
                    {
                      id: lid(),
                      sku: "",
                      name: "",
                      qty: 1,
                      unitPrice: 0,
                      lineSupplierId: form.supplierId || invoiceSuppliers[0]?.id,
                      lineSupplierName:
                        form.supplier || invoiceSuppliers[0]?.name,
                      codePrefix:
                        suppliers.find((s) => s.id === (form.supplierId || invoiceSuppliers[0]?.id))
                          ?.codePrefix || "",
                    },
                  ])
                }
              >
                <Plus className="h-4 w-4" />
                سطر فارغ
              </Button>
            </div>

            {lines.length === 0 && (
              <div>
                <Label>المبلغ ({invoiceCurLabel})</Label>
                <Input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} />
                {invoiceCurrency !== "EGP" && !!parseAmount(form.amount) && (
                  <p className="text-xs text-primary mt-1 font-medium">
                    يُسمَّع: {formatFxHint(invoiceCurrency, parseAmount(form.amount))}
                  </p>
                )}
              </div>
            )}
            <div><Label>بيان (اختياري)</Label><Input value={form.statement} onChange={e => setForm({ ...form, statement: e.target.value })} placeholder="بيان يظهر في دفتر أستاذ المورد" /></div>
          </div>
          <DialogFooter><Button onClick={handleSave} loading={saving} disabled={saving}>{editItem ? "حفظ التعديلات" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* سداد المورد */}
      <Dialog open={!!payRow} onOpenChange={(v) => { if (!v) setPayRow(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>سداد للمورد - {payRow?.supplier}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>المبلغ (ج.م)</Label><Input type="number" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></div>
            <div><Label>السداد من</Label>
              <Select value={payForm.payFrom} onValueChange={(v: "cash" | "bank") => setPayForm({ ...payForm, payFrom: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="bank">البنك (1462)</SelectItem><SelectItem value="cash">الصندوق (1461)</SelectItem></SelectContent>
              </Select>
                </div>
                </div>
          <DialogFooter><Button onClick={doPay}>تسجيل السداد</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <OverpaymentDialog
        open={Boolean(overpayAsk)}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid ?? 0}
        due={overpayAsk?.due ?? 0}
        partyName={payRow?.supplier}
        partyKind="supplier"
        onChoose={runPay}
      />

      {/* مرتجع مشتريات */}
      <Dialog open={!!returnRow} onOpenChange={(v) => { if (!v) { setReturnRow(null); setReturnLines([]); } }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>مرتجع للمورد - {returnRow?.supplier}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>مبلغ المرتجع (ج.م)</Label>
              <Input type="number" min={0} value={returnForm.amount} onChange={(e) => setReturnForm({ ...returnForm, amount: e.target.value })} />
                </div>
            <div>
              <Label>بيان المرتجع</Label>
              <Input value={returnForm.statement} onChange={(e) => setReturnForm({ ...returnForm, statement: e.target.value })} />
              </div>
            <div className="rounded-lg border border-border p-3 space-y-2">
              <Label className="text-base">الكميات الراجعة للمورد من المخزون</Label>
              {returnLines.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد أصناف مرتبطة بالفاتورة. سيتم تسجيل القيد المالي فقط.</p>
              ) : (
                returnLines.map((l) => (
                  <div key={l.id} className="grid grid-cols-12 gap-2 items-end border border-border/60 rounded-md p-2">
                    <div className="col-span-12 sm:col-span-6">
                      <Label className="text-xs">الصنف</Label>
                      <Input value={l.name} readOnly />
            </div>
                    <div className="col-span-5 sm:col-span-3">
                      <Label className="text-xs">كمية مرتجعة</Label>
                      <Input type="number" min={0} value={l.qty} onChange={(e) => setReturnLines((p) => p.map((x) => x.id === l.id ? { ...x, qty: Math.max(0, Number(e.target.value) || 0) } : x))} />
                    </div>
                    <div className="col-span-5 sm:col-span-2">
                      <Label className="text-xs">سعر الوحدة</Label>
                      <Input value={l.unitPrice} readOnly />
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end">
                      <Button type="button" variant="ghost" size="icon" className="text-destructive" onClick={() => setReturnLines((p) => p.filter((x) => x.id !== l.id))}><X className="h-4 w-4" /></Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          <DialogFooter><Button onClick={doReturn}>تسجيل المرتجع</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <PurchaseInvoiceReviewDialog
        invoice={reviewInv}
        open={!!reviewInv}
        onClose={() => setReviewInv(null)}
        supplierNames={
          reviewInv?.supplierIds?.length
            ? reviewInv.supplierIds.map((id) => suppliers.find((s) => s.id === id)?.name || id)
            : reviewInv
              ? [reviewInv.supplier]
              : undefined
        }
      />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="سيتم إلغاء القيد المحاسبي وعكس حركة المخزون إن وُجدت."
        onConfirm={() => {
          if (deleteItem) {
            try {
              voidInvoiceWithRelatedPayments(deleteItem.id, "purchase");
              if (deleteItem.confirmed) {
                reverseStockByRef(deleteItem.id, "purchase_invoice");
              }
            } catch (err) {
              toast.error((err as Error).message);
              return;
            }
            setInvoices(invoices.filter((item) => item.id !== deleteItem.id));
            void import("@/lib/erpStore").then((m) =>
              m.removeBusinessRecord("erp_purchase_invoice_rows_v1", deleteItem.id).catch((err) =>
                toast.error(err instanceof Error ? err.message : String(err)),
              ),
            );
            toast.success("تم حذف الفاتورة وإلغاء تسميعها (بما فيه السداد)");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
