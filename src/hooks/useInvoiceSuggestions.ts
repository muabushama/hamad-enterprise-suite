import { useEffect, useMemo, useState } from "react";
import {
  loadCatalog,
  DEFAULT_CATALOG,
  CATALOG_UPDATED_EVENT,
  resolveSaleUnits,
  catalogUnitCost,
  normalizeNamedPrices,
  getDefaultNamedPrice,
  resolveSupplierLinks,
  primarySupplierLink,
  colorSaleAmount,
  colorPurchaseAmount,
  type NamedPrice,
  type ProductSaleUnit,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { loadInventory, DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import { loadSerials } from "@/lib/serialsStorage";
import {
  catalogPriceForSaleType,
  catalogPurchaseForSaleType,
  catalogBasePrice,
  inventorySalePrice,
  resolveSalePriceById,
  resolvePurchasePriceById,
} from "@/lib/invoicePricing";
import { priceForUnit, ensureStandardSaleUnits } from "@/lib/unitPricing";
import { loadCategoryTree, productMatchesCategory } from "@/lib/categoriesStorage";
import { resolveProductWarehouseName } from "@/lib/productWarehouse";
import { coalesceCallback } from "@/lib/posLiveStock";
import { loadSuppliers } from "@/lib/suppliersStorage";
import { salesGroupByName } from "@/lib/salesGroupsStorage";

export type InvoiceLine = {
  id: string;
  sku?: string;
  productId?: string;
  name: string;
  category: string;
  serial: string;
  qty: number;
  unit: string;
  availableUnits?: string[];
  saleUnits?: ProductSaleUnit[];
  /** تكلفة القطعة الأساسية */
  costPerPiece?: number;
  costPrice?: number;
  /** أدنى سعر لنوع البيع للوحدة المختارة (محوَّل بعدد القطع) */
  tierMinPrice?: number;
  /** سعر القطعة الأساسية لنوع البيع (قبل التحويل) */
  tierPricePerPiece?: number;
  priceHints?: {
    defaultSale?: number;
    wholesale?: number;
    halfWholesale?: number;
    retail?: number;
  };
  /** قوائم الأسعار من المنتج */
  salePriceOptions?: NamedPrice[];
  purchasePriceOptions?: NamedPrice[];
  selectedSalePriceId?: string;
  selectedPurchasePriceId?: string;
  salePriceLabel?: string;
  purchasePriceLabel?: string;
  /** ألوان المنتج إن كان متعدد الألوان */
  colorOptions?: { id: string; name: string }[];
  colorId?: string;
  colorName?: string;
  price: number;
  basePrice?: number;
  /** ملاحظة على هذا السطر */
  note?: string;
  /** خصم على هذا المنتج (مبلغ) */
  discount?: number;
  /** نسبة خصم المنتج إن وُجدت */
  discountPct?: number;
  brand?: string;
  originCountry?: string;
  preferredUnit?: string;
  imageUrl?: string;
  imageUrl2?: string;
  /** الفرع / المخزن / كود المورد للسطر */
  branch?: string;
  warehouse?: string;
  supplierCode?: string;
  /** اسم المورد الذي وُرد منه المنتج */
  supplierName?: string;
  /** كمية متاحة في فرع الفاتورة */
  branchQty?: number;
  /** جانب البيع: يمين/شمال أو أمامي/خلفي أو جوز */
  side?: "a" | "b" | "pair";
  sideKind?: string;
  /** الوحدة التي يظهر معها اختيار الجانب */
  sideUnit?: string;
  sideStockA?: number;
  sideStockB?: number;
};

function attachNamedPrices(
  p: import("@/lib/productCatalogStorage").CatalogProduct,
  saleType: string,
  pricePerPiece: number,
  costPerPiece: number
): Pick<
  InvoiceLine,
  | "salePriceOptions"
  | "purchasePriceOptions"
  | "selectedSalePriceId"
  | "selectedPurchasePriceId"
  | "salePriceLabel"
  | "purchasePriceLabel"
  | "costPrice"
> {
  const saleOpts = p.multiSalePrices ? normalizeNamedPrices(p.salePrices) : [];
  const buyOpts = p.multiPurchasePrices ? normalizeNamedPrices(p.purchasePrices) : [];
  const saleMatch =
    saleOpts.find((r) => r.label.trim() === (saleType || "").trim()) ||
    getDefaultNamedPrice(saleOpts) ||
    saleOpts.find((r) => r.amount === pricePerPiece);
  const buyDef = getDefaultNamedPrice(buyOpts) || resolvePurchasePriceById(p);
  return {
    salePriceOptions: saleOpts.length ? saleOpts : undefined,
    purchasePriceOptions: buyOpts.length ? buyOpts : undefined,
    selectedSalePriceId: saleMatch?.id,
    selectedPurchasePriceId: buyDef?.id,
    salePriceLabel: saleMatch?.label,
    purchasePriceLabel: buyDef?.label,
    costPrice: buyDef?.amount ?? costPerPiece,
  };
}

export type InvoiceSuggestion =
  | { kind: "cat"; key: string; title: string; subtitle: string; line: InvoiceLine }
  | { kind: "inv"; key: string; title: string; subtitle: string; line: InvoiceLine }
  | { kind: "sn"; key: string; title: string; subtitle: string; line: InvoiceLine };

function lineId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `L-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function useInvoiceSuggestions(
  picker: string,
  saleType: string,
  categoryId?: string,
  options?: {
    /** عرض كل المنتجات في شبكة البيع حتى بدون بحث/تصنيف */
    browseAll?: boolean;
    brand?: string;
    origin?: string;
    limit?: number;
    /** منتجات المورد فقط في الشبكة؛ البحث يشمل كل المخزن للربط */
    supplierId?: string;
    purchaseMode?: boolean;
  }
) {
  const browseAll = Boolean(options?.browseAll);
  const brandFilter = (options?.brand || "").trim().toLowerCase();
  const originFilter = (options?.origin || "").trim().toLowerCase();
  const customLimit = options?.limit;
  const supplierId = (options?.supplierId || "").trim();
  const purchaseMode = Boolean(options?.purchaseMode);
  const [catalogTick, setCatalogTick] = useState(0);

  useEffect(() => {
    const bump = coalesceCallback(() => setCatalogTick((n) => n + 1), 200);
    window.addEventListener(CATALOG_UPDATED_EVENT, bump);
    window.addEventListener("erp-cloud-data-updated", bump);
    return () => {
      window.removeEventListener(CATALOG_UPDATED_EVENT, bump);
      window.removeEventListener("erp-cloud-data-updated", bump);
    };
  }, []);

  return useMemo(() => {
    ensureStandardSaleUnits();
    const q = picker.trim().toLowerCase();
    const hasCategory = Boolean(categoryId);
    // بحث نصي أو تصفح حسب الصنف أو شبكة البيع الكاملة
    if (q.length < 1 && !hasCategory && !browseAll) return [] as InvoiceSuggestion[];

    const tree = loadCategoryTree();
    const supplierById = new Map(loadSuppliers().map((s) => [s.id, s.name]));
    const supplierLabel = (p: CatalogProduct) => {
      const names = resolveSupplierLinks(p)
        .map((link) => link.supplierName?.trim() || supplierById.get(link.supplierId) || "")
        .filter(Boolean);
      return [...new Set(names)].join(" · ");
    };

    // منتجات ظاهرة للمبيعات أو لها رصيد بعد التسكين
    const inventory = loadInventory(DEFAULT_INVENTORY);
    const inStockSkus = new Set(
      inventory.filter((i) => (i.qty || 0) > 0).flatMap((i) => {
        const code = (i.productCode || "").toLowerCase();
        const id = String(i.id || "").toLowerCase();
        return [code, id].filter(Boolean);
      })
    );
    const catalog = loadCatalog(DEFAULT_CATALOG).filter((p) => {
      if (!purchaseMode && p.notForSale) return false;
      if (!productMatchesCategory(p, categoryId, tree)) return false;
      if (brandFilter) {
        const brandBlob = `${p.brand || ""} ${p.brandPath || ""}`.toLowerCase();
        if (!brandBlob.includes(brandFilter)) return false;
      }
      if (originFilter) {
        if (!(p.originCountry || "").toLowerCase().includes(originFilter)) return false;
      }
      if (supplierId && !q) {
        return resolveSupplierLinks(p).some((l) => l.supplierId === supplierId);
      }
      if (purchaseMode) return true;
      const keys = [p.warehouseSku, p.sku, p.id, ...(p.supplierCodes || [])]
        .filter(Boolean)
        .map((x) => String(x).toLowerCase());
      const hasStock =
        keys.some((k) => inStockSkus.has(k)) ||
        Object.values(p.stockByWarehouse || {}).some((s) => (s.qty || 0) > 0);
      // المسكن يظهر دائماً؛ غير المسكن يظهر إن كان مفعّلاً للمبيعات
      if (hasStock) return true;
      if (p.pendingPlacement) return false;
      return p.showInSales !== false;
    });

    const catMatches = catalog.filter((p) => {
      if (!q) return true;
      const blob = [
        p.nameAr,
        p.sku ?? "",
        p.warehouseSku ?? "",
        p.brand ?? "",
        p.brandPath ?? "",
        ...(p.brandNodeIds || []),
        p.categoryPath ?? "",
        p.id,
        ...p.barcodes,
        ...p.supplierCodes,
        ...resolveSupplierLinks(p).map((l) => l.productCode || ""),
      ]
        .join(" ")
        .toLowerCase();
      return blob.includes(q);
    });

    const inv = inventory.filter((i) => {
      if ((i.qty || 0) <= 0) return false;
      if (hasCategory) {
        const linked = loadCatalog(DEFAULT_CATALOG).find(
          (p) =>
            (p.warehouseSku || p.sku || p.id) === (i.productCode || i.id) ||
            p.sku === i.productCode ||
            p.nameAr === i.name
        );
        if (!linked || !productMatchesCategory(linked, categoryId, tree)) return false;
      }
      if (!q) return hasCategory;
      return (
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.id.toLowerCase().includes(q) ||
        (i.productCode || "").toLowerCase().includes(q)
      );
    });

    const serials = loadSerials();
    const sn =
      q.length < 1
        ? []
        : serials.filter(
            (s) =>
              s.chassisNo.toLowerCase().includes(q) ||
              s.motorNo.toLowerCase().includes(q) ||
              s.product.toLowerCase().includes(q) ||
              s.category.toLowerCase().includes(q)
          );

    const out: InvoiceSuggestion[] = [];
    const seen = new Set<string>();
    const limit =
      customLimit ??
      (browseAll && !q ? 80 : hasCategory && !q ? 40 : q ? 24 : 12);

    catMatches.slice(0, limit).forEach((p) => {
      const saleUnits = resolveSaleUnits(p);
      const unitNames = saleUnits.map((u) => u.unitName);
      const unit = p.preferredUnit || saleUnits[0]?.unitName || p.unitPiece || "قطعة";
      const pricePerPiece = catalogPriceForSaleType(p, saleType) || catalogBasePrice(p);
      const basePerPiece = catalogBasePrice(p);
      const costPerPiece =
        catalogPurchaseForSaleType(p, saleType) || catalogUnitCost(p);
      const named = attachNamedPrices(p, saleType, pricePerPiece, costPerPiece);
      const colors = p.multiColor ? (p.colorVariants || []).filter((c) => c.name?.trim()) : [];
      const firstColor = colors[0];
      const groupId = salesGroupByName(saleType)?.id;
      let effectiveSalePerPiece =
        (named.selectedSalePriceId
          ? resolveSalePriceById(p, named.selectedSalePriceId)?.amount
          : undefined) || pricePerPiece;
      let costPiece = named.costPrice ?? costPerPiece;
      let saleOptions = named.salePriceOptions;
      let selectedSaleId = named.selectedSalePriceId;
      if (firstColor) {
        effectiveSalePerPiece = colorSaleAmount(firstColor, saleType, groupId) || effectiveSalePerPiece;
        costPiece = colorPurchaseAmount(firstColor, groupId) || costPiece;
        if (firstColor.multiSalePrices && firstColor.salePrices?.length) {
          saleOptions = normalizeNamedPrices(firstColor.salePrices);
          selectedSaleId = saleOptions.find((r) => r.isDefault)?.id || saleOptions[0]?.id;
          const hit = saleOptions.find((r) => r.id === selectedSaleId);
          if (hit && hit.amount > 0) effectiveSalePerPiece = hit.amount;
        }
      }
      const price = priceForUnit(effectiveSalePerPiece, unit, saleUnits);
      const basePrice = priceForUnit(basePerPiece || effectiveSalePerPiece, unit, saleUnits);
      const tierMin = priceForUnit(effectiveSalePerPiece, unit, saleUnits);
      const key = `cat-${p.id}`;
      seen.add((p.warehouseSku || p.sku || p.id).toLowerCase());
      const catLabel = p.categoryPath?.split("←").pop()?.trim() || p.categoryPath || "كتالوج";
      out.push({
        kind: "cat",
        key,
        title: p.nameAr,
        subtitle: `${p.sku ?? p.id} · سعر ${unit}: ${price.toLocaleString("ar-EG")} ج.م · ${catLabel}`,
        line: {
          id: lineId(),
          sku: p.warehouseSku || p.sku || p.id,
          productId: p.id,
          name: p.nameAr,
          category: catLabel,
          serial: "",
          qty: 1,
          unit,
          availableUnits: unitNames.length
            ? unitNames
            : purchaseMode
              ? [unit]
              : ["قطعة", "دستة", "نص دستة", "أروسة"],
          tierPricePerPiece: effectiveSalePerPiece || undefined,
          tierMinPrice: tierMin > 0 ? tierMin : undefined,
          priceHints: {
            defaultSale: p.defaultSalePrice || basePerPiece || undefined,
            wholesale: p.priceWholesale || undefined,
            halfWholesale: p.priceHalfWholesale || undefined,
            retail: p.priceRetail || undefined,
          },
          ...named,
          salePriceOptions: saleOptions,
          selectedSalePriceId: selectedSaleId,
          costPerPiece: costPiece,
          price,
          basePrice: basePrice || price,
          brand: p.brandPath || p.brand || "",
          originCountry: p.originCountry || "",
          preferredUnit: p.preferredUnit || unit,
          imageUrl: firstColor?.imageUrl || p.imageUrl,
          colorOptions: colors.map((c) => ({ id: c.id, name: c.name })),
          colorId: firstColor?.id,
          colorName: firstColor?.name,
          imageUrl2: p.imageUrl2,
          warehouse: resolveProductWarehouseName({
            sku: p.warehouseSku || p.sku || p.id,
            productId: p.id,
          }),
          supplierCode: supplierId
            ? resolveSupplierLinks(p).find((l) => l.supplierId === supplierId)?.productCode || ""
            : primarySupplierLink(p)?.productCode || p.supplierCodes?.[0] || "",
          supplierName: supplierLabel(p),
          sideKind: p.sideKind,
          sideUnit: p.sideUnit,
          sideStockA: p.sideStock?.a,
          sideStockB: p.sideStock?.b,
          side: p.sideKind && (!p.sideUnit || unit === p.sideUnit) ? "a" : undefined,
        },
      });
    });

    inv.slice(0, limit).forEach((i) => {
      const skuKey = (i.productCode || i.id).toLowerCase();
      if (seen.has(skuKey)) return;
      seen.add(skuKey);
      const cat = catalog.find(
        (p) =>
          (p.warehouseSku || p.sku || p.id) === (i.productCode || i.id) ||
          p.sku === i.productCode ||
          p.nameAr === i.name
      );
      const saleUnits = cat ? resolveSaleUnits(cat) : [];
      const unitNames = saleUnits.map((u) => u.unitName);
      const unit = i.unit || cat?.preferredUnit || unitNames[0] || "قطعة";
      const invPrice = inventorySalePrice(i);
      const pricePerPiece = cat
        ? catalogPriceForSaleType(cat, saleType) || catalogBasePrice(cat) || invPrice
        : invPrice;
      const costPerPiece = cat ? catalogUnitCost(cat) : 0;
      const named = cat ? attachNamedPrices(cat, saleType, pricePerPiece, costPerPiece) : {};
      const effectiveSalePerPiece =
        (cat && named.selectedSalePriceId
          ? resolveSalePriceById(cat, named.selectedSalePriceId)?.amount
          : undefined) || pricePerPiece;
      const price = cat ? priceForUnit(effectiveSalePerPiece, unit, saleUnits) : invPrice;
      const basePerPiece = cat ? catalogBasePrice(cat) : invPrice;
      const basePrice = cat
        ? priceForUnit(basePerPiece || effectiveSalePerPiece, unit, saleUnits)
        : invPrice;
      out.push({
        kind: "inv",
        key: `inv-${i.id}`,
        title: i.name,
        subtitle: `${i.category} · رصيد ${i.qty} · سعر ${unit}: ${price.toLocaleString("ar-EG")} · مخزون`,
        line: {
          id: lineId(),
          sku: i.productCode || i.id,
          productId: cat?.id,
          name: i.name,
          category: i.category,
          serial: "",
          qty: 1,
          unit,
          availableUnits: unitNames.length
            ? unitNames
            : purchaseMode
              ? [unit || i.unit || "قطعة"]
              : [i.unit || "قطعة", "دستة", "نص دستة", "أروسة"].filter(Boolean),
          costPerPiece: named.costPrice ?? costPerPiece,
          tierPricePerPiece: effectiveSalePerPiece || undefined,
          tierMinPrice: cat ? priceForUnit(effectiveSalePerPiece, unit, saleUnits) : undefined,
          priceHints: cat
            ? {
                defaultSale: cat.defaultSalePrice || basePerPiece || undefined,
                wholesale: cat.priceWholesale || undefined,
                halfWholesale: cat.priceHalfWholesale || undefined,
                retail: cat.priceRetail || undefined,
              }
            : undefined,
          ...named,
          price: price || basePrice,
          basePrice: basePrice || price,
          brand: cat?.brandPath || cat?.brand || "",
          originCountry: cat?.originCountry || "",
          preferredUnit: cat?.preferredUnit || unit,
          imageUrl: cat?.imageUrl,
          imageUrl2: cat?.imageUrl2,
          supplierName: cat ? supplierLabel(cat) : "",
          sideKind: cat?.sideKind,
          sideUnit: cat?.sideUnit,
          sideStockA: cat?.sideStock?.a,
          sideStockB: cat?.sideStock?.b,
          side: cat?.sideKind && (!cat.sideUnit || unit === cat.sideUnit) ? "a" : undefined,
          warehouse:
            i.warehouseName ||
            resolveProductWarehouseName({
              sku: i.productCode || i.id,
              productId: cat?.id,
            }),
        },
      });
    });

    sn.slice(0, 8).forEach((s) => {
      out.push({
        kind: "sn",
        key: `sn-${s.id}`,
        title: s.product,
        subtitle: `${s.category} · شاسيه ${s.chassisNo}`,
        line: {
          id: lineId(),
          sku: "",
          name: s.product,
          category: s.category,
          serial: s.chassisNo,
          qty: 1,
          unit: "قطعة",
          availableUnits: ["قطعة"],
          costPerPiece: 0,
          price: 0,
          basePrice: 0,
        },
      });
    });
    return out;
  }, [picker, saleType, categoryId, browseAll, brandFilter, originFilter, customLimit, supplierId, purchaseMode, catalogTick]);
}
