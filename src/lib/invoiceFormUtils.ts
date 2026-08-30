import type { StoredInvoiceItem } from "@/lib/salesInvoicesStorage";
import type { InvoiceLine } from "@/hooks/useInvoiceSuggestions";
import {
  loadCatalog,
  resolveSaleUnits,
  catalogUnitCost,
} from "@/lib/productCatalogStorage";

export function lineId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `L-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function formatMoney(n: number) {
  return Math.round(n).toLocaleString("en-US");
}

export function parseAmount(s: string) {
  return Number(String(s).replace(/,/g, "")) || 0;
}

export function linesToStored(lines: InvoiceLine[]): StoredInvoiceItem[] {
  return lines.map((l) => {
    const disc = Math.max(0, Number(l.discount) || 0);
    const t = Math.max(0, l.qty * l.price - disc);
    return {
      sku: l.sku || undefined,
      name: l.name,
      category: l.category || undefined,
      serial: l.serial || undefined,
      qty: l.qty,
      unit: l.unit,
      price: formatMoney(l.price),
      total: formatMoney(t),
      selectedSalePriceId: l.selectedSalePriceId,
      salePriceLabel: l.salePriceLabel,
      selectedPurchasePriceId: l.selectedPurchasePriceId,
      purchasePriceLabel: l.purchasePriceLabel,
      costPrice: l.costPrice ?? l.costPerPiece,
      note: l.note || undefined,
      discount: disc || undefined,
      discountPct: l.discountPct || undefined,
      branch: l.branch || undefined,
      warehouse: l.warehouse || undefined,
      supplierCode: l.supplierCode || undefined,
      side: l.side,
      sideKind: l.sideKind,
    };
  });
}

export function storedToLines(stored?: StoredInvoiceItem[]): InvoiceLine[] {
  if (!stored?.length) return [];
  const catalog = loadCatalog([]);
  return stored.map((it) => {
    const cat = catalog.find(
      (p) =>
        (it.sku && (p.sku === it.sku || p.warehouseSku === it.sku || p.id === it.sku)) ||
        p.nameAr === it.name
    );
    const units = cat ? resolveSaleUnits(cat).map((u) => u.unitName) : undefined;
    const saleOpts = cat?.multiSalePrices ? cat.salePrices : undefined;
    const buyOpts = cat?.multiPurchasePrices ? cat.purchasePrices : undefined;
    return {
      id: lineId(),
      sku: it.sku ?? "",
      productId: cat?.id,
      name: it.name,
      category: it.category ?? "",
      serial: it.serial ?? "",
      qty: it.qty,
      unit: it.unit,
      availableUnits: units?.length
        ? units
        : ([it.unit, "قطعة", "دستة", "نص دستة", "أروسة"].filter(Boolean) as string[]),
      costPerPiece: it.costPrice ?? (cat ? catalogUnitCost(cat) : 0),
      price: parseAmount(it.price),
      basePrice: parseAmount(it.price),
      salePriceOptions: saleOpts,
      purchasePriceOptions: buyOpts,
      selectedSalePriceId: it.selectedSalePriceId,
      selectedPurchasePriceId: it.selectedPurchasePriceId,
      salePriceLabel: it.salePriceLabel,
      purchasePriceLabel: it.purchasePriceLabel,
      costPrice: it.costPrice,
      note: it.note || "",
      discount: Number(it.discount) || 0,
      discountPct: Number(it.discountPct) || 0,
      branch: it.branch || "",
      warehouse: it.warehouse || "",
      supplierCode: it.supplierCode || "",
      side: it.side,
      sideKind: it.sideKind,
    };
  });
}
