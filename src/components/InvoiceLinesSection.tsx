import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QtyInput } from "@/components/QtyInput";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  useInvoiceSuggestions,
  type InvoiceLine,
  type InvoiceSuggestion,
} from "@/hooks/useInvoiceSuggestions";
import { calcInvoiceTotals } from "@/lib/invoicePricing";
import {
  createLastCustomerSaleFinder,
  type LastCustomerSale,
} from "@/lib/lastCustomerPrice";
import { formatMoney, lineId } from "@/lib/invoiceFormUtils";
import { loadCatalog, resolveSaleUnits } from "@/lib/productCatalogStorage";
import { loadSalesSettings } from "@/lib/salesSettingsStorage";
import {
  costForUnit,
  convertPriceBetweenUnits,
  priceForUnit,
  ensureStandardSaleUnits,
} from "@/lib/unitPricing";
import { CategoryCascadeSelect } from "@/components/CategoryCascadeSelect";
import { getSellableQty } from "@/lib/salesHoldStorage";

type Props = {
  saleType: string;
  lines: InvoiceLine[];
  onLinesChange: (lines: InvoiceLine[]) => void;
  fallbackAmount?: string;
  onFallbackAmountChange?: (v: string) => void;
  showTotals?: boolean;
  discountPct?: number;
  onDiscountPctChange?: (pct: number) => void;
  /** العميل المختار — لعرض آخر سعر باعه له لنفس المنتج */
  customerId?: string;
  customerName?: string;
  /** الفاتورة الجارية تعديلها (تُستثنى من البحث في التاريخ) */
  excludeInvoiceId?: string;
  /** يمنع إدخال كمية أكبر من المتاح — للفواتير، أما عروض الأسعار فتكتفي بالتنبيه */
  enforceStock?: boolean;
};

type TierPrompt = {
  lineId: string;
  nextPrice: number;
  prevPrice: number;
  tierMin: number;
  productName: string;
};

export function minAllowedPrice(line: InvoiceLine): number {
  const cost = Number(line.costPerPiece) || 0;
  if (cost <= 0) return 0;
  let saleUnits;
  if (line.productId) {
    const p = loadCatalog().find((x) => x.id === line.productId);
    if (p) saleUnits = resolveSaleUnits(p);
  }
  return costForUnit(cost, line.unit, saleUnits);
}

function unitHintPrice(perPiece: number | undefined, line: InvoiceLine): number {
  if (!perPiece || perPiece <= 0) return 0;
  let saleUnits;
  if (line.productId) {
    const p = loadCatalog().find((x) => x.id === line.productId);
    if (p) saleUnits = resolveSaleUnits(p);
  }
  return priceForUnit(perPiece, line.unit, saleUnits);
}

export function findBelowCostLines(lines: InvoiceLine[]): InvoiceLine[] {
  return lines.filter((l) => {
    const min = minAllowedPrice(l);
    return min > 0 && l.price < min - 0.001;
  });
}

export function InvoiceLinesSection({
  saleType,
  lines,
  onLinesChange,
  fallbackAmount = "",
  onFallbackAmountChange,
  showTotals = true,
  discountPct: discountPctProp,
  onDiscountPctChange,
  customerId,
  customerName,
  excludeInvoiceId,
  enforceStock = false,
}: Props) {
  const [picker, setPicker] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState<string | undefined>();
  const [filterCategoryPath, setFilterCategoryPath] = useState<string | undefined>();
  const [lineToRemoveId, setLineToRemoveId] = useState<string | null>(null);
  const [tierPrompt, setTierPrompt] = useState<TierPrompt | null>(null);
  const settings = useMemo(() => loadSalesSettings(), []);
  const [localDiscountPct, setLocalDiscountPct] = useState(settings.maxDiscountPct);
  const discountPct = discountPctProp ?? localDiscountPct;
  const setDiscountPct = (pct: number) => {
    const clamped = Math.min(Math.max(0, pct), settings.maxDiscountPct);
    if (onDiscountPctChange) onDiscountPctChange(clamped);
    else setLocalDiscountPct(clamped);
  };

  const suggestions = useInvoiceSuggestions(picker, saleType, filterCategoryId);
  useEffect(() => {
    ensureStandardSaleUnits();
  }, []);

  const hasCustomer = Boolean(customerId || customerName);
  const lastSaleFinder = useMemo(
    () => createLastCustomerSaleFinder({ customerId, customerName, excludeInvoiceId }),
    [customerId, customerName, excludeInvoiceId]
  );
  const lastSales = useMemo(() => {
    const map: Record<string, LastCustomerSale> = {};
    if (!hasCustomer) return map;
    for (const l of lines) {
      if (!l.name?.trim() && !l.sku && !l.productId) continue;
      const hit = lastSaleFinder({ productId: l.productId, sku: l.sku, name: l.name });
      if (hit) map[l.id] = hit;
    }
    return map;
  }, [lines, lastSaleFinder, hasCustomer]);

  const linesTotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const subtotal = lines.length > 0 ? linesTotal : Number(fallbackAmount) || 0;
  const totals = calcInvoiceTotals(subtotal, discountPct);

  const addSuggestion = (s: InvoiceSuggestion) => {
    if (s.line.serial && lines.some((l) => l.serial === s.line.serial)) {
      toast.error("هذا الرقم التسلسلي مضاف بالفعل في الفاتورة");
      return;
    }
    if (enforceStock && s.line.sku) {
      const available = getSellableQty(s.line.sku);
      const need = (s.line.side === "pair" ? s.line.qty * 2 : s.line.qty) + requestedElsewhere(s.line.sku);
      if (need > available) {
        toast.error(`الكمية المتاحة من «${s.line.name}» ${available.toLocaleString("ar-EG")} فقط`);
        return;
      }
    }
    onLinesChange([...lines, s.line]);
    setPicker("");
    toast.success("تمت إضافة السطر — اختر طريقة البيع وراجع السعر");
  };

  /** المتاح للبيع لكل صنف في السطور المعروضة */
  const sellableBySku = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      if (!l.sku || map.has(l.sku)) continue;
      map.set(l.sku, getSellableQty(l.sku));
    }
    for (const s of suggestions) {
      const sku = s.line.sku;
      if (!sku || map.has(sku)) continue;
      map.set(sku, getSellableQty(sku));
    }
    return map;
  }, [lines, suggestions]);

  /** المطلوب من نفس الصنف في باقي السطور — الزوج يستهلك قطعتين */
  const requestedElsewhere = (sku: string, exceptLineId?: string) =>
    lines.reduce((sum, l) => {
      if (l.sku !== sku || l.id === exceptLineId) return sum;
      return sum + (l.side === "pair" ? l.qty * 2 : l.qty);
    }, 0);

  const stockLimitFor = (l: Pick<InvoiceLine, "id" | "sku">) => {
    if (!l.sku) return Infinity;
    const available = sellableBySku.get(l.sku);
    if (available === undefined) return Infinity;
    return Math.max(0, available - requestedElsewhere(l.sku, l.id));
  };

  const updateLine = (id: string, patch: Partial<InvoiceLine>) => {
    const current = lines.find((l) => l.id === id);
    if (enforceStock && current?.sku && patch.qty != null) {
      const need = (patch.side ?? current.side) === "pair" ? Number(patch.qty) * 2 : Number(patch.qty);
      const limit = stockLimitFor(current);
      if (need > limit) {
        toast.error(`الكمية المتاحة من «${current.name}» ${limit.toLocaleString("ar-EG")} فقط`);
        return;
      }
    }
    onLinesChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const requestPriceChange = (line: InvoiceLine, raw: string) => {
    const nextPrice = Math.max(0, Number(raw) || 0);
    const tierMin = Number(line.tierMinPrice) || 0;
    if (tierMin > 0 && nextPrice < tierMin - 0.001) {
      setTierPrompt({
        lineId: line.id,
        nextPrice,
        prevPrice: line.price,
        tierMin,
        productName: line.name || "المنتج",
      });
      return;
    }
    updateLine(line.id, { price: nextPrice });
  };

  /** تطبيق آخر سعر باعه العميل — مع تحويل الوحدة إن اختلفت */
  const applyLastSalePrice = (line: InvoiceLine, sale: LastCustomerSale) => {
    let saleUnits;
    if (line.productId) {
      const p = loadCatalog().find((x) => x.id === line.productId);
      if (p) saleUnits = resolveSaleUnits(p);
    }
    const next =
      sale.unit && sale.unit !== line.unit
        ? convertPriceBetweenUnits(sale.price, sale.unit, line.unit, saleUnits)
        : sale.price;
    const tierMin = Number(line.tierMinPrice) || 0;
    requestPriceChange(line, String(next));
    // لو أقل من سعر نوع البيع بيظهر تأكيد بدل رسالة النجاح
    if (!(tierMin > 0 && next < tierMin - 0.001)) {
      toast.success(`تم استخدام آخر سعر لهذا العميل (${next.toLocaleString("ar-EG")} ج.م)`);
    }
  };

  const changeUnit = (line: InvoiceLine, unit: string) => {
    const cat = line.productId ? loadCatalog().find((x) => x.id === line.productId) : undefined;
    const saleUnits = cat ? resolveSaleUnits(cat) : undefined;
    let units = line.availableUnits;
    if ((!units || !units.length) && saleUnits?.length) {
      units = saleUnits.map((u) => u.unitName);
    }
    const converted = convertPriceBetweenUnits(line.price, line.unit, unit, saleUnits);
    const tierPerPiece = Number(line.tierPricePerPiece) || 0;
    const tierMin =
      tierPerPiece > 0
        ? priceForUnit(tierPerPiece, unit, saleUnits)
        : convertPriceBetweenUnits(Number(line.tierMinPrice) || 0, line.unit, unit, saleUnits);
    updateLine(line.id, {
      unit,
      price: converted,
      availableUnits: units?.length ? units : line.availableUnits,
      tierMinPrice: tierMin > 0 ? tierMin : line.tierMinPrice,
    });
  };

  const removeLine = (id: string) => {
    onLinesChange(lines.filter((l) => l.id !== id));
  };

  const unitChoices = (l: InvoiceLine) => {
    const base = (l.availableUnits?.length
      ? l.availableUnits
      : ["قطعة", "دستة", "نص دستة", "أروسة", "جوز", "كرتونة"]
    ).map((u) => (u === "عروسة" ? "أروسة" : u));
    const unit = l.unit === "عروسة" ? "أروسة" : l.unit;
    if (unit && !base.includes(unit)) return [unit, ...base];
    return Array.from(new Set(base));
  };

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-border p-4 space-y-3">
        <Label className="text-base">اختيار الأصناف والمنتجات</Label>
        <p className="text-xs text-muted-foreground">
          اختار الصنف من الشجرة، تظهر المنتجات تحته — أو ابحث بالاسم/الكود. السعر حسب نوع البيع ({saleType}).
        </p>

        <div className="rounded-lg border border-primary/25 bg-primary/5 p-3">
          <CategoryCascadeSelect
            compact
            value={filterCategoryId}
            title="اختر الصنف أولاً"
            hint="رئيسي ← فرعي ← … ثم اختار المنتج من القائمة."
            onChange={(payload) => {
              setFilterCategoryId(payload.categoryId);
              setFilterCategoryPath(payload.categoryPath);
            }}
          />
          {filterCategoryId && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">
                الصنف المختار:{" "}
                <strong className="text-foreground">{filterCategoryPath || filterCategoryId}</strong>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setFilterCategoryId(undefined);
                  setFilterCategoryPath(undefined);
                }}
              >
                مسح الصنف
              </Button>
            </div>
          )}
        </div>

        <Input
          value={picker}
          onChange={(e) => setPicker(e.target.value)}
          placeholder={
            filterCategoryId
              ? "صفِّ المنتجات داخل الصنف (اسم / كود)…"
              : "بحث بالاسم أو الكود — أو اختر صنفاً أعلاه"
          }
          className="h-11"
        />
        {suggestions.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              المنتجات المتاحة ({suggestions.length}) — اضغط للإضافة للفاتورة
            </p>
            <ul className="max-h-64 overflow-y-auto rounded border border-border bg-muted/30 text-sm">
              {suggestions.map((s) => (
                <li key={s.key}>
                  <button
                    type="button"
                    className="w-full text-right px-3 py-2.5 hover:bg-muted border-b border-border/50 last:border-0"
                    onClick={() => addSuggestion(s)}
                  >
                    <div className="font-medium">{s.title}</div>
                    <div className="text-xs text-muted-foreground">{s.subtitle}</div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {filterCategoryId && suggestions.length === 0 && !picker.trim() && (
          <p className="text-sm text-amber-700 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2">
            لا توجد منتجات تحت هذا الصنف حالياً — جرّب صنفاً أوسع أو أضف منتجات لهذا التصنيف.
          </p>
        )}
      </div>

      {lines.length > 0 ? (
        <div className="space-y-3">
          {lines.map((l) => {
            const minPrice = minAllowedPrice(l);
            const belowCost = minPrice > 0 && l.price < minPrice - 0.001;
            const belowTier =
              !!l.tierMinPrice && l.tierMinPrice > 0 && l.price < l.tierMinPrice - 0.001;
            const lastSale = lastSales[l.id];
            const hasProduct = Boolean(l.name?.trim() || l.sku || l.productId);
            return (
              <div
                key={l.id}
                className={`rounded-xl border p-3 bg-card space-y-3 ${
                  belowCost ? "border-destructive" : belowTier ? "border-amber-500/60" : "border-border/60"
                }`}
              >
                <div className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-12 sm:col-span-4">
                    <Label className="text-xs">المنتج</Label>
                    <Input
                      value={l.name}
                      onChange={(e) => updateLine(l.id, { name: e.target.value })}
                      className="h-10"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Label className="text-xs">الكمية</Label>
                    <QtyInput
                      value={Number(l.qty) || 0}
                      onChange={(qty) => updateLine(l.id, { qty })}
                      className="h-10"
                    />
                    {l.sku && sellableBySku.has(l.sku) ? (
                      <div
                        className={`mt-1 text-[11px] ${
                          stockLimitFor(l) < (l.side === "pair" ? l.qty * 2 : l.qty)
                            ? "font-semibold text-destructive"
                            : "text-muted-foreground"
                        }`}
                      >
                        المتاح {(sellableBySku.get(l.sku) ?? 0).toLocaleString("ar-EG")}
                      </div>
                    ) : null}
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Label className="text-xs">طريقة البيع</Label>
                    <Select value={l.unit} onValueChange={(v) => changeUnit(l, v)}>
                      <SelectTrigger className="h-10">
                        <SelectValue placeholder="وحدة" />
                      </SelectTrigger>
                      <SelectContent>
                        {unitChoices(l).map((u) => (
                          <SelectItem key={u} value={u}>
                            {u}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <Label className="text-xs">السعر</Label>
                    <Input
                      type="number"
                      min={0}
                      defaultValue={l.price || ""}
                      key={`${l.id}-${l.price}`}
                      onBlur={(e) => requestPriceChange(l, e.target.value)}
                      className="h-10"
                    />
                  </div>
                  <div className="col-span-10 sm:col-span-1">
                    <Label className="text-xs">الإجمالي</Label>
                    <div className="h-10 flex items-center font-semibold text-sm">
                      {(l.qty * l.price).toLocaleString("ar-EG")}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-destructive h-10 w-10"
                      onClick={() => setLineToRemoveId(l.id)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {(l.salePriceOptions?.length || l.purchasePriceOptions?.length) ? (
                  <div className="grid grid-cols-12 gap-2">
                    {l.salePriceOptions && l.salePriceOptions.length > 0 ? (
                      <div className="col-span-12 sm:col-span-6">
                        <Label className="text-xs">اختيار سعر البيع</Label>
                        <Select
                          value={l.selectedSalePriceId || l.salePriceOptions.find((x) => x.isDefault)?.id || ""}
                          onValueChange={(id) => {
                            const opt = l.salePriceOptions?.find((x) => x.id === id);
                            if (!opt) return;
                            let saleUnits;
                            if (l.productId) {
                              const p = loadCatalog().find((x) => x.id === l.productId);
                              if (p) saleUnits = resolveSaleUnits(p);
                            }
                            const nextPrice = priceForUnit(opt.amount, l.unit, saleUnits);
                            updateLine(l.id, {
                              selectedSalePriceId: id,
                              salePriceLabel: opt.label,
                              tierPricePerPiece: opt.amount,
                              tierMinPrice: nextPrice,
                              price: nextPrice,
                              basePrice: nextPrice,
                            });
                          }}
                        >
                          <SelectTrigger className="h-9">
                            <SelectValue placeholder="سعر البيع" />
                          </SelectTrigger>
                          <SelectContent>
                            {l.salePriceOptions.map((pr) => (
                              <SelectItem key={pr.id} value={pr.id}>
                                {pr.label || "بدون اسم"} — {pr.amount.toLocaleString("ar-EG")}
                                {pr.isDefault ? " (افتراضي)" : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                    {l.purchasePriceOptions && l.purchasePriceOptions.length > 0 ? (
                      <div className="col-span-12 sm:col-span-6">
                        <Label className="text-xs">اختيار سعر الشراء (تكلفة)</Label>
                        <Select
                          value={
                            l.selectedPurchasePriceId ||
                            l.purchasePriceOptions.find((x) => x.isDefault)?.id ||
                            ""
                          }
                          onValueChange={(id) => {
                            const opt = l.purchasePriceOptions?.find((x) => x.id === id);
                            if (!opt) return;
                            updateLine(l.id, {
                              selectedPurchasePriceId: id,
                              purchasePriceLabel: opt.label,
                              costPrice: opt.amount,
                              costPerPiece: opt.amount,
                            });
                          }}
                        >
                          <SelectTrigger className="h-9">
                            <SelectValue placeholder="سعر الشراء" />
                          </SelectTrigger>
                          <SelectContent>
                            {l.purchasePriceOptions.map((pr) => (
                              <SelectItem key={pr.id} value={pr.id}>
                                {pr.label || "بدون اسم"} — {pr.amount.toLocaleString("ar-EG")}
                                {pr.isDefault ? " (افتراضي)" : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {hasCustomer && hasProduct ? (
                  lastSale ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-[11px]">
                      <span>
                        آخر سعر لهذا العميل:{" "}
                        <strong className="text-foreground">
                          {lastSale.price.toLocaleString("ar-EG")} ج.م
                        </strong>
                        {lastSale.unit ? <span className="opacity-70"> / {lastSale.unit}</span> : null}{" "}
                        — بتاريخ <strong className="text-foreground">{lastSale.date}</strong>
                      </span>
                      {lastSale.priceLabel ? (
                        <span className="opacity-70">({lastSale.priceLabel})</span>
                      ) : null}
                      <span className="opacity-70">فاتورة {lastSale.invoiceId}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => applyLastSalePrice(l, lastSale)}
                      >
                        استخدام
                      </Button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      لا يوجد سعر سابق لهذا العميل على هذا المنتج
                    </p>
                  )
                ) : null}

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                  {typeof l.tierMinPrice === "number" && l.tierMinPrice > 0 && (
                    <span>
                      حد سعر {saleType} لهذه الوحدة:{" "}
                      <strong className="text-foreground">{l.tierMinPrice.toLocaleString("ar-EG")}</strong>
                    </span>
                  )}
                  {l.priceHints?.defaultSale ? (
                    <span>
                      السعر لهذه الوحدة:{" "}
                      <strong className="text-foreground">
                        {unitHintPrice(l.priceHints.defaultSale, l).toLocaleString("ar-EG")}
                      </strong>
                      <span className="opacity-70">
                        {" "}
                        (أساس القطعة {l.priceHints.defaultSale.toLocaleString("ar-EG")})
                      </span>
                    </span>
                  ) : null}
                  {l.priceHints?.wholesale ? (
                    <span>
                      جملة لهذه الوحدة:{" "}
                      <strong className="text-foreground">
                        {unitHintPrice(l.priceHints.wholesale, l).toLocaleString("ar-EG")}
                      </strong>
                    </span>
                  ) : null}
                  {l.priceHints?.halfWholesale ? (
                    <span>
                      نصف جملة لهذه الوحدة:{" "}
                      <strong className="text-foreground">
                        {unitHintPrice(l.priceHints.halfWholesale, l).toLocaleString("ar-EG")}
                      </strong>
                    </span>
                  ) : null}
                  {belowCost && (
                    <span className="text-destructive">
                      أقل من التكلفة لهذه الوحدة ({minPrice.toLocaleString("ar-EG")}) — مش هيتقبل الحفظ
                    </span>
                  )}
                  {belowTier && !belowCost && (
                    <span className="text-amber-700">أقل من سعر نوع البيع — يحتاج موافقة</span>
                  )}
                </div>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1"
            onClick={() =>
              onLinesChange([
                ...lines,
                {
                  id: lineId(),
                  sku: "",
                  name: "",
                  category: "",
                  serial: "",
                  qty: 1,
                  unit: "قطعة",
                  availableUnits: ["قطعة", "دستة", "نص دستة", "أروسة"],
                  price: 0,
                  basePrice: 0,
                  costPerPiece: 0,
                },
              ])
            }
          >
            <Plus className="h-4 w-4" />
            سطر فارغ
          </Button>
        </div>
      ) : onFallbackAmountChange ? (
        <div>
          <Label>المبلغ قبل الخصم (بدون أصناف)</Label>
          <Input
            type="number"
            value={fallbackAmount}
            onChange={(e) => onFallbackAmountChange(e.target.value)}
            placeholder="المبلغ بالجنيه إن لم تُضف أسطراً"
            className="h-11"
          />
        </div>
      ) : null}

      {showTotals && (
        <div className="rounded-xl border-2 border-foreground/15 p-4 space-y-3 text-sm bg-muted/20">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="rounded-lg border bg-background p-3">
              <div className="text-xs text-muted-foreground">الإجمالي قبل الخصم</div>
              <div className="font-bold text-base mt-1">{formatMoney(subtotal)} ج.م</div>
            </div>
            <div className="rounded-lg border bg-background p-3 space-y-1">
              <Label className="text-xs">نسبة الخصم %</Label>
              <Input
                type="number"
                min={0}
                max={settings.maxDiscountPct}
                step={0.5}
                value={discountPct}
                onChange={(e) => setDiscountPct(Number(e.target.value) || 0)}
                className="h-9"
              />
              <p className="text-[11px] text-muted-foreground">
                قيمة الخصم: − {formatMoney(totals.discount)} ج.م (حد أقصى {settings.maxDiscountPct}%)
              </p>
            </div>
            <div className="rounded-lg border-2 border-foreground bg-background p-3">
              <div className="text-xs text-muted-foreground">الإجمالي</div>
              <div className="font-extrabold text-lg mt-1">{formatMoney(totals.total)} ج.م</div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            الفاتورة تُنشأ تلقائياً كـ <strong>غير مدفوعة</strong>.
          </p>
        </div>
      )}

      <AlertDialog open={!!tierPrompt} onOpenChange={(o) => !o && setTierPrompt(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>سعر أقل من نوع البيع</AlertDialogTitle>
            <AlertDialogDescription className="text-right space-y-2">
              <span className="block">
                المنتج «{tierPrompt?.productName}» سعر «{saleType}» المسجّل له{" "}
                <strong>{tierPrompt?.tierMin.toLocaleString("ar-EG")} ج.م</strong>
                ، وأنت حاطط{" "}
                <strong>{tierPrompt?.nextPrice.toLocaleString("ar-EG")} ج.م</strong>.
              </span>
              <span className="block">وافق لو عايز تكمل بالسعر الأقل، أو ارفض للرجوع لسعر النوع.</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel
              onClick={() => {
                if (!tierPrompt) return;
                updateLine(tierPrompt.lineId, { price: tierPrompt.tierMin });
                setTierPrompt(null);
                toast.info("تم الرجوع لسعر نوع البيع");
              }}
            >
              رفض — استخدم سعر النوع
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!tierPrompt) return;
                updateLine(tierPrompt.lineId, { price: tierPrompt.nextPrice });
                setTierPrompt(null);
                toast.success("تم القبول بالسعر الأقل");
              }}
            >
              موافقة
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DeleteConfirmDialog
        open={!!lineToRemoveId}
        onOpenChange={(o) => {
          if (!o) setLineToRemoveId(null);
        }}
        title="تأكيد حذف السطر"
        description={
          lineToRemoveId
            ? `هل تريد حذف الصنف «${lines.find((x) => x.id === lineToRemoveId)?.name || "هذا السطر"}»؟`
            : ""
        }
        onConfirm={() => {
          if (lineToRemoveId) removeLine(lineToRemoveId);
          setLineToRemoveId(null);
        }}
      />
    </div>
  );
}

export function getInvoiceTotalsFromLines(
  lines: InvoiceLine[],
  fallbackAmount = "",
  discountPct?: number,
  discountAmount?: number
) {
  const gross =
    lines.length > 0
      ? lines.reduce((s, l) => s + l.qty * l.price, 0)
      : Number(fallbackAmount) || 0;
  const lineDiscounts =
    lines.length > 0
      ? lines.reduce((s, l) => {
          const lineGross = l.qty * l.price;
          return s + Math.min(lineGross, Math.max(0, Number(l.discount) || 0));
        }, 0)
      : 0;
  const afterLines = Math.max(0, gross - lineDiscounts);
  const { discount: invoiceDiscount, tax, total, discountPct: applied } = calcInvoiceTotals(
    afterLines,
    discountPct,
    discountAmount
  );
  return {
    subtotal: gross,
    lineDiscounts,
    invoiceDiscount,
    discount: lineDiscounts + invoiceDiscount,
    tax,
    total,
    discountPct: applied,
  };
}
