import { useMemo, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { SearchableSelect, type SearchableOption } from "@/components/SearchableSelect";
import { CategoryCascadeSelect } from "@/components/CategoryCascadeSelect";
import { QtyInput } from "@/components/QtyInput";
import { Eye, EyeOff, ImageIcon, Pencil, Plus, Search, X } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import type { InvoiceLine, InvoiceSuggestion } from "@/hooks/useInvoiceSuggestions";
import type { LastCustomerSale } from "@/lib/lastCustomerPrice";
import { loadBrands } from "@/lib/productMetaStorage";
import { resolveSaleTypeValue, uniqueSaleTypeNames } from "@/lib/salesGroupsStorage";
import {
  loadCatalog,
  DEFAULT_CATALOG,
  namedPriceDisplayLabel,
  resolveSaleUnits,
  sideLabels,
  type ProductSideKey,
} from "@/lib/productCatalogStorage";
import { lineAmountFromPiecePrice, qtyInBasePieces, resolvePiecesPerUnit, equivalentUnitLabels, unitShipmentVolume } from "@/lib/unitPricing";
import { supplierBalanceView } from "@/lib/partyBalanceDisplay";

/** مخزن مؤجل — مسؤول المخزن يسكّن لاحقاً */
export const DEFERRED_WAREHOUSE_LABEL = "شرطة";

function money(v?: number | string | null, currency: string = "EGP"): string {
  if (v === undefined || v === null || v === "") return "0";
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  if (!Number.isFinite(n)) return String(v);
  const c = (currency || "EGP").toUpperCase();
  if (c === "EGP") return Math.round(n).toLocaleString("ar-EG");
  return n.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 4,
  });
}

function saleUnitsOf(l: Pick<InvoiceLine, "productId" | "saleUnits">) {
  if (l.saleUnits?.length) return l.saleUnits;
  if (!l.productId) return undefined;
  const cat = loadCatalog(DEFAULT_CATALOG).find((p) => p.id === l.productId);
  return cat ? resolveSaleUnits(cat) : undefined;
}

function lineNet(l: InvoiceLine, priceIsPerPiece = false): number {
  if (priceIsPerPiece) {
    return lineAmountFromPiecePrice(l.qty, l.price, l.unit, saleUnitsOf(l), Number(l.discount) || 0);
  }
  return Math.max(0, l.qty * l.price - (Number(l.discount) || 0));
}

/** عرض مناسب للعربية (حرف أوسع من ch اللاتيني) */
function fitWidthPx(
  value: string | number | undefined | null,
  minCh = 6,
  pad = 2,
  isNumber = false
): number {
  const text = String(value ?? "");
  const len = Math.max(text.length, isNumber ? 0 : 0);
  const chars = Math.min(40, Math.max(minCh, len + pad));
  // ~11px لكل حرف عربي + padding داخلي
  const px = chars * (isNumber ? 10 : 12) + (isNumber ? 28 : 20);
  return Math.max(isNumber ? 88 : 96, px);
}

function FitField({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`inline-flex min-w-0 flex-col gap-1 align-top ${className}`}>
      <span className="w-full text-[11px] font-bold leading-5 text-muted-foreground break-words">{label}</span>
      {children}
    </div>
  );
}

function FitInput({
  value,
  onChange,
  placeholder,
  type = "text",
  readOnly,
  minCh = 6,
  className = "",
  dir,
  fill,
}: {
  value: string | number;
  onChange?: (v: string) => void;
  placeholder?: string;
  type?: string;
  readOnly?: boolean;
  minCh?: number;
  className?: string;
  dir?: "ltr" | "rtl";
  fill?: boolean;
}) {
  const isNumber = type === "number";
  const widthPx = fill ? undefined : fitWidthPx(value || placeholder, minCh, 2, isNumber);
  return (
    <Input
      type={type}
      readOnly={readOnly}
      value={value}
      dir={dir}
      placeholder={placeholder}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      className={`h-10 min-h-10 px-3 py-2 text-sm leading-normal [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
        fill ? "w-full min-w-0 max-w-none" : "max-w-full"
      } ${readOnly ? "bg-muted" : ""} ${className}`}
      style={fill ? undefined : { width: widthPx, minWidth: `min(100%, ${widthPx}px)`, maxWidth: "100%" }}
    />
  );
}

export type CustomerAccountSnapshot = {
  owedToCustomer: number;
  owedByCustomer: number;
  lastPaymentDate?: string;
  lastPaymentAmount?: number;
  previousBalance: number;
  owedAtInvoiceDate: string;
  owedAtInvoiceAmount: number;
};

export type InvoiceFormOverviewProps = {
  invoiceId: string;
  date: string;
  onDateChange: (v: string) => void;

  customerId: string;
  onCustomerChange: (id: string) => void;
  customerOptions: SearchableOption[];
  onQuickAddCustomer?: () => void;
  customerAccount?: CustomerAccountSnapshot | null;

  branch: string;
  onBranchChange: (v: string) => void;
  branchOptions?: string[];

  warehouse: string;
  onWarehouseChange: (v: string) => void;
  warehouseOptions?: string[];

  salesperson: string;
  onSalespersonChange: (v: string) => void;

  saleType: string;
  saleTypeOptions: string[];
  onSaleTypeChange: (v: string) => void;

  categoryId?: string;
  categoryPath?: string;
  onCategoryChange: (payload: { categoryId?: string; categoryPath?: string }) => void;
  filterBrand: string;
  onFilterBrandChange: (v: string) => void;
  filterOrigin: string;
  onFilterOriginChange: (v: string) => void;

  picker: string;
  onPickerChange: (v: string) => void;
  suggestions: InvoiceSuggestion[];
  onSelectSuggestion: (s: InvoiceSuggestion) => void;
  /** اختيار من شبكة الصور — في المبيعات يضيف مباشرة؛ في الشراء يُستخدم تعبئة المسودة فقط */
  onQuickPickProduct?: (s: InvoiceSuggestion) => void;

  draft: InvoiceLine | null;
  onDraftNameChange: (v: string) => void;
  onDraftSkuChange: (v: string) => void;
  onQtyChange: (v: number) => void;
  onPriceChange: (v: number) => void;
  onUnitChange: (v: string) => void;
  onNoteChange: (v: string) => void;
  onLineDiscountChange: (v: number) => void;
  onLineDiscountPctChange: (v: number) => void;
  onSupplierCodeChange: (v: string) => void;
  onDraftWarehouseChange: (v: string) => void;
  onDraftSideChange?: (side: ProductSideKey) => void;
  onDraftColorChange?: (colorId: string) => void;
  onSelectSalePrice?: (priceId: string) => void;
  unitChoices: string[];

  lastCustomerSale?: LastCustomerSale | null;
  lastProductSale?: LastCustomerSale | null;
  onUseLastCustomerSalePrice?: () => void;
  onUseLastProductSalePrice?: () => void;

  belowCost?: boolean;
  /** مبلغ سعر الشراء للعرض في رسالة الرفض */
  belowCostPurchase?: number;
  belowTier?: boolean;
  onAddLine: () => void;

  invoiceDiscount: number;
  onInvoiceDiscountChange: (v: number) => void;
  linesGross: number;
  linesDiscountTotal: number;
  grandTotal: number;

  paidAmount?: number;
  onPaidAmountChange?: (v: number) => void;
  paymentMethod?: string;
  paymentMethodOptions?: { value: string; label: string }[];
  onPaymentMethodChange?: (v: string) => void;
  onFinish?: () => void;
  finishLabel?: string;
  finishBusy?: boolean;

  lines: InvoiceLine[];
  onRemoveLine: (id: string) => void;
  onPatchLine?: (id: string, patch: Partial<InvoiceLine>) => void;
  onEditLine?: (id: string) => void;

  /** ملاحظة للكشف / الفاتورة ككل */
  statement?: string;
  onStatementChange?: (v: string) => void;

  /** إخفاء خانة المخزن (الافتراضي: شرطة / تسكين لاحق) */
  hideWarehouse?: boolean;
  /** تسمية الطرف: عميل أو مورد */
  partyLabel?: string;
  /** عنوان شبكة المنتجات الجانبية */
  productsPanelTitle?: string;

  /** نفس التصميم — بيانات البيع أو الشراء */
  mode?: "sales" | "purchase";
  currency?: string;
  currencyOptions?: { value: string; label: string }[];
  onCurrencyChange?: (v: string) => void;
  shippingType?: string;
  shippingTypeOptions?: string[];
  onShippingTypeChange?: (v: string) => void;
  exchangeRate?: number;
  grandTotalEgp?: number;
  lastPurchasePrice?: number;
  onSelectPurchasePrice?: (priceId: string) => void;
}

/**
 * شاشة بيع بنمط POS:
 * يسار = شبكة المنتجات بالصور + فلاتر
 * يمين = بيانات الفاتورة + الجدول + الإجماليات
 */
export function InvoiceFormOverview({
  invoiceId,
  date,
  onDateChange,
  customerId,
  onCustomerChange,
  customerOptions,
  onQuickAddCustomer,
  customerAccount,
  branch,
  onBranchChange,
  branchOptions = [],
  warehouse,
  onWarehouseChange,
  warehouseOptions = [],
  salesperson,
  onSalespersonChange,
  saleType,
  saleTypeOptions,
  onSaleTypeChange,
  categoryId,
  onCategoryChange,
  filterBrand,
  onFilterBrandChange,
  filterOrigin,
  onFilterOriginChange,
  picker,
  onPickerChange,
  suggestions,
  onSelectSuggestion,
  onQuickPickProduct,
  draft,
  onDraftNameChange,
  onDraftSkuChange,
  onQtyChange,
  onPriceChange,
  onUnitChange,
  onNoteChange,
  onLineDiscountChange,
  onLineDiscountPctChange,
  onSupplierCodeChange,
  onDraftWarehouseChange: _onDraftWarehouseChange,
  onDraftSideChange,
  onDraftColorChange,
  onSelectSalePrice,
  unitChoices,
  lastCustomerSale,
  lastProductSale,
  onUseLastCustomerSalePrice,
  onUseLastProductSalePrice,
  belowCost,
  belowCostPurchase,
  belowTier,
  onAddLine,
  invoiceDiscount,
  onInvoiceDiscountChange,
  linesGross,
  linesDiscountTotal,
  grandTotal,
  paidAmount,
  onPaidAmountChange,
  paymentMethod,
  paymentMethodOptions,
  onPaymentMethodChange,
  onFinish,
  finishLabel = "إنهاء الفاتورة",
  finishBusy = false,
  lines,
  onRemoveLine,
  onPatchLine,
  onEditLine,
  statement = "",
  onStatementChange,
  hideWarehouse = true,
  partyLabel = "العميل",
  productsPanelTitle = "المنتجات",
  mode = "sales",
  currency = "EGP",
  currencyOptions = [],
  onCurrencyChange,
  shippingType = "FOB",
  shippingTypeOptions = ["FOB", "CIF", "EX WORK"],
  onShippingTypeChange,
  exchangeRate,
  grandTotalEgp,
  lastPurchasePrice,
  onSelectPurchasePrice,
}: InvoiceFormOverviewProps) {
  const isPurchase = mode === "purchase";
  const currencyTag = (currency || "EGP").toUpperCase() === "EGP" ? "ج.م" : currency;
  const moneySuffix = ` ${currencyTag}`;
  const isForeignPurchase = isPurchase && (currency || "EGP").toUpperCase() !== "EGP";
  const fx = (v?: number | string | null) => money(v, isForeignPurchase ? currency : "EGP");
  const [showLineDiscount, setShowLineDiscount] = useState(true);
  const [discountMode, setDiscountMode] = useState<"amount" | "pct">("amount");
  const [expandedProductKey, setExpandedProductKey] = useState<string | null>(null);

  const draftSaleUnits = draft ? saleUnitsOf(draft) : undefined;
  const draftPieces = draft ? Math.max(1, resolvePiecesPerUnit(draft.unit, draftSaleUnits)) : 1;
  const draftGross = draft
    ? isPurchase
      ? qtyInBasePieces(draft.qty, draft.unit, draftSaleUnits) * (Number(draft.price) || 0)
      : draft.qty * draft.price
    : 0;
  const draftLineDisc = draft ? Math.max(0, Number(draft.discount) || 0) : 0;
  const draftNet = Math.max(0, draftGross - draftLineDisc);
  const netInvoice = Math.max(0, grandTotal);
  const itemsCount = lines.reduce((s, l) => s + (Number(l.qty) || 0), 0);
  const paidNow = Math.max(0, Number(paidAmount) || 0);
  const invoiceNetEgp =
    isForeignPurchase && grandTotalEgp != null ? Math.max(0, grandTotalEgp) : netInvoice;
  const invoiceOutstandingEgp = Math.max(0, invoiceNetEgp - paidNow);
  const customerTotal =
    (customerAccount?.previousBalance ?? 0) + (isPurchase ? invoiceOutstandingEgp : netInvoice);
  const purchasePrevView = isPurchase && customerAccount ? supplierBalanceView(customerAccount.previousBalance) : null;
  const purchaseTotalView = isPurchase && customerAccount ? supplierBalanceView(customerTotal) : null;

  const brandOptions = useMemo(() => {
    const named = loadBrands().map((b) => b.name).filter(Boolean);
    const fromCatalog = loadCatalog(DEFAULT_CATALOG)
      .flatMap((p) => [p.brand, p.brandPath])
      .filter(Boolean) as string[];
    return Array.from(new Set([...named, ...fromCatalog])).sort((a, b) => a.localeCompare(b, "ar"));
  }, []);
  const originOptions = useMemo(() => {
    return Array.from(
      new Set(
        loadCatalog(DEFAULT_CATALOG)
          .map((p) => p.originCountry)
          .filter(Boolean) as string[]
      )
    ).sort((a, b) => a.localeCompare(b, "ar"));
  }, []);

  const headerBranchOpts = useMemo(() => {
    const set = new Set(branchOptions.filter(Boolean));
    if (branch) set.add(branch);
    return Array.from(set);
  }, [branchOptions, branch]);

  const headerWhOpts = useMemo(() => {
    const set = new Set(warehouseOptions.filter(Boolean));
    if (warehouse) set.add(warehouse);
    if (draft?.warehouse) set.add(draft.warehouse);
    return Array.from(set);
  }, [warehouseOptions, warehouse, draft?.warehouse]);

  const gridProducts = suggestions.filter((s) => s.kind === "cat" || s.kind === "inv");

  const pickProduct = (s: InvoiceSuggestion) => {
    if (isPurchase) {
      onSelectSuggestion(s);
      return;
    }
    if (onQuickPickProduct) onQuickPickProduct(s);
    else onSelectSuggestion(s);
  };

  const accountStrip = (
    <div className="flex flex-wrap items-end gap-3 rounded-md border border-primary/25 bg-primary/5 px-2 py-1.5 text-xs">
      <FitField label={`صافي الفاتورة (${currencyTag})`}>
        <span className="text-sm font-bold text-primary">
          {fx(netInvoice)}
          {moneySuffix}
        </span>
      </FitField>
      {isForeignPurchase && grandTotalEgp != null ? (
        <FitField label="المعادل بالجنيه">
          <span className="text-sm font-bold text-emerald-800">{money(grandTotalEgp)} ج.م</span>
        </FitField>
      ) : null}
      <FitField label="الحساب السابق">
        <span className={purchasePrevView ? purchasePrevView.className : "font-semibold"}>
          {purchasePrevView
            ? `${money(purchasePrevView.amount)} ج.م ${purchasePrevView.label}`
            : customerAccount
              ? `${money(customerAccount.previousBalance)} ج.م`
              : "—"}
        </span>
      </FitField>
      <FitField label={`إجمالي حساب ${partyLabel === "المورد" ? "المورد" : "العميل"}`}>
        <span className={purchaseTotalView ? purchaseTotalView.className : "font-bold text-destructive"}>
          {purchaseTotalView
            ? `${money(purchaseTotalView.amount)} ج.م ${purchaseTotalView.label}`
            : customerAccount
              ? `${money(customerTotal)} ج.م`
              : `${money(netInvoice)}${isPurchase ? "" : " ج.م"}`}
        </span>
      </FitField>
      {customerAccount ? (
        <>
          <FitField label="له">
            <span className="font-bold text-emerald-700">{money(customerAccount.owedToCustomer)}</span>
          </FitField>
          <FitField label="عليه">
            <span className="font-bold text-destructive">{money(customerAccount.owedByCustomer)}</span>
          </FitField>
          <FitField label="آخر دفعة">
            <span className="font-semibold">
              {customerAccount.lastPaymentDate || "—"}
              {customerAccount.lastPaymentAmount != null
                ? ` · ${money(customerAccount.lastPaymentAmount)}`
                : ""}
            </span>
          </FitField>
        </>
      ) : null}
    </div>
  );

  const invoiceMetaRow = (
    <div className="w-full rounded-xl border bg-slate-50/80 p-3 shadow-sm">
    <div className="grid w-full grid-cols-1 items-end gap-3 rounded-md border bg-white px-3 py-2 sm:grid-cols-2 xl:grid-cols-6 xl:gap-2">
      <FitField label="رقم الفاتورة" className="min-w-0 w-full">
        <FitInput value={invoiceId} readOnly fill dir="ltr" />
      </FitField>
      <FitField label="التاريخ" className="min-w-0 w-full">
        <Input
          type="date"
          value={date}
          onChange={(e) => onDateChange(e.target.value)}
          className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal"
        />
      </FitField>
      {isPurchase ? (
        <>
          <FitField label="العملة" className="min-w-0 w-full">
            {currencyOptions.length <= 1 && (currency || "EGP").toUpperCase() === "EGP" ? (
              <FitInput value="جنيه مصري (ج.م)" readOnly fill />
            ) : (
            <Select value={currency} onValueChange={(v) => onCurrencyChange?.(v)}>
              <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal">
                <SelectValue placeholder="العملة" />
              </SelectTrigger>
              <SelectContent>
                {(currencyOptions.length ? currencyOptions : [{ value: currency, label: currency }]).map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            )}
          </FitField>
          {shippingTypeOptions.length > 0 ? (
          <FitField label="نوع الشحن" className="min-w-0 w-full">
            <Select value={shippingType} onValueChange={(v) => onShippingTypeChange?.(v)}>
              <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal">
                <SelectValue placeholder="الشحن" />
              </SelectTrigger>
              <SelectContent>
                {shippingTypeOptions.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FitField>
          ) : null}
          <FitField label="سعر الصرف" className="min-w-0 w-full">
            <FitInput
              value={
                currency === "EGP"
                  ? "1"
                  : exchangeRate != null
                    ? exchangeRate.toFixed(2)
                    : "—"
              }
              readOnly
              fill
            />
          </FitField>
          <FitField label="آخر سعر شراء (ج.م)" className="min-w-0 w-full">
            <FitInput
              value={lastPurchasePrice != null ? `${money(lastPurchasePrice)} ج.م` : "—"}
              readOnly
              fill
            />
          </FitField>
        </>
      ) : (
        <>
          <FitField label="نوع البيع" className="min-w-0 w-full">
            <Select value={resolveSaleTypeValue(saleType, uniqueSaleTypeNames(saleTypeOptions))} onValueChange={onSaleTypeChange}>
              <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal">
                <SelectValue placeholder="نوع البيع" />
              </SelectTrigger>
              <SelectContent>
                {uniqueSaleTypeNames(saleTypeOptions).map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FitField>
          <FitField label={`سعر الشراء (${currencyTag})`} className="min-w-0 w-full">
            <FitInput
              value={
                draft?.costPrice != null || draft?.costPerPiece != null
                  ? fx(draft.costPrice ?? draft.costPerPiece)
                  : "—"
              }
              readOnly
              fill
            />
          </FitField>
          <FitField label="نص جملة" className="min-w-0 w-full">
            <FitInput
              value={
                draft?.priceHints?.halfWholesale != null
                  ? money(draft.priceHints.halfWholesale)
                  : "—"
              }
              readOnly
              fill
            />
          </FitField>
          <FitField label="البائع" className="min-w-0 w-full">
            <FitInput
              value={salesperson}
              onChange={onSalespersonChange}
              placeholder="البائع"
              fill
            />
          </FitField>
        </>
      )}
    </div>
    </div>
  );

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col gap-3" dir="rtl">
      {invoiceMetaRow}

      {/* LTR split: المنتجات بصرياً على الشمال، الفاتورة على اليمين */}
      <div
        className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(280px,38%)_minmax(0,1fr)]"
        dir="ltr"
      >
        {/* ========== LEFT: شبكة المنتجات ========== */}
        <aside
          className="flex min-h-[420px] flex-col overflow-hidden rounded-xl border bg-[#f3f5f8] shadow-sm"
          dir="rtl"
        >
          <div className="space-y-2 border-b bg-white/80 p-2">
            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-end">
              <div className="w-full min-w-0 sm:w-max sm:max-w-full">
                <span className="mb-1 block text-[10px] font-bold text-muted-foreground">
                  التصنيف
                </span>
                <CategoryCascadeSelect
                  minimal
                  compact
                  value={categoryId}
                  onChange={(payload) => {
                    onCategoryChange({
                      categoryId: payload.categoryId,
                      categoryPath: payload.categoryPath,
                    });
                  }}
                />
              </div>
              {!isPurchase ? (
                <FitField label="المكتب / الفرع" className="min-w-0 w-full sm:min-w-[9rem] sm:flex-[1.4]">
                  {headerBranchOpts.length ? (
                    <Select value={branch || headerBranchOpts[0]} onValueChange={onBranchChange}>
                      <SelectTrigger className="h-9 min-h-9 w-full min-w-[9rem] px-3 text-sm">
                        <SelectValue placeholder="المكتب" />
                      </SelectTrigger>
                      <SelectContent>
                        {headerBranchOpts.map((b) => (
                          <SelectItem key={b} value={b}>
                            {b}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <FitInput value={branch} onChange={onBranchChange} placeholder="المكتب" minCh={10} />
                  )}
                </FitField>
              ) : (
                <FitField label="المورد المحدد" className="min-w-0 w-full sm:min-w-[9rem] sm:flex-[1.4]">
                  <FitInput value={partyLabel === "المورد" ? (customerOptions.find((o) => o.value === customerId)?.label || "—") : "—"} readOnly minCh={10} />
                </FitField>
              )}
            </div>
            <p className="text-[10px] font-semibold text-muted-foreground">{productsPanelTitle}</p>
            <div className="grid grid-cols-2 gap-1.5">
              <Select
                value={filterBrand || "__all__"}
                onValueChange={(v) => onFilterBrandChange(v === "__all__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="جميع العلامات التجارية" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">جميع العلامات التجارية</SelectItem>
                  {brandOptions.map((b) => (
                    <SelectItem key={b} value={b}>
                      {b}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={filterOrigin || "__all__"}
                onValueChange={(v) => onFilterOriginChange(v === "__all__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="جميع الدول" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">جميع الدول</SelectItem>
                  {originOptions.map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {gridProducts.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                {gridProducts.map((s) => {
                  const img = s.line.imageUrl || s.line.imageUrl2;
                  const code = s.line.sku || s.line.productId || "";
                  const selected =
                    draft?.productId === s.line.productId ||
                    (draft?.sku && draft.sku === s.line.sku);
                  const expanded = expandedProductKey === s.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      title={s.title}
                      onClick={() => {
                        setExpandedProductKey(expanded ? null : s.key);
                        pickProduct(s);
                      }}
                      className={`group flex flex-col overflow-hidden rounded-lg border bg-white text-right shadow-sm transition hover:border-primary hover:shadow-md ${
                        selected ? "border-primary ring-2 ring-primary/30" : "border-border"
                      }`}
                    >
                      <div className="flex aspect-square items-center justify-center bg-slate-50 p-2">
                        {img ? (
                          <img
                            src={img}
                            alt=""
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="h-10 w-10 text-slate-300" />
                        )}
                      </div>
                      <div className="space-y-0.5 px-1.5 py-1.5">
                        {code ? (
                          <div className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                            ({code})
                          </div>
                        ) : null}
                        <div
                          className={`text-[11px] font-bold leading-snug text-foreground ${
                            expanded ? "" : "line-clamp-1"
                          }`}
                        >
                          {s.title}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                <ImageIcon className="h-12 w-12 opacity-30" />
                <p>لا منتجات مطابقة للفلاتر الحالية</p>
              </div>
            )}
          </div>
        </aside>

        {/* ========== RIGHT: بيانات الفاتورة ========== */}
        <section
          className="flex min-h-[420px] flex-col overflow-hidden rounded-xl border bg-white shadow-sm"
          dir="rtl"
        >
          <div className="space-y-2 border-b bg-slate-50/80 p-3">
            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-end">
              <FitField label={partyLabel} className="min-w-0 w-full sm:min-w-[10rem] sm:flex-1">
                <SearchableSelect
                  value={customerId}
                  onChange={onCustomerChange}
                  options={customerOptions}
                  placeholder={`اختر ${partyLabel}`}
                  emptyText={`لا يوجد ${partyLabel} مطابق`}
                  onQuickAdd={onQuickAddCustomer}
                  quickAddLabel="+"
                />
              </FitField>
              {!hideWarehouse ? (
                <FitField label="المخزن">
                  {headerWhOpts.length ? (
                    <Select value={warehouse || headerWhOpts[0]} onValueChange={onWarehouseChange}>
                      <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal sm:w-max sm:min-w-[8rem]">
                        <SelectValue placeholder="المخزن" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={DEFERRED_WAREHOUSE_LABEL}>{DEFERRED_WAREHOUSE_LABEL}</SelectItem>
                        {headerWhOpts.map((w) => (
                          <SelectItem key={w} value={w}>
                            {w}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <FitInput
                      value={warehouse || DEFERRED_WAREHOUSE_LABEL}
                      onChange={onWarehouseChange}
                      placeholder={DEFERRED_WAREHOUSE_LABEL}
                      minCh={8}
                    />
                  )}
                </FitField>
              ) : (
                <FitField label="مكان التخزين">
                  <FitInput
                    value={
                      (draft?.warehouse && draft.warehouse !== DEFERRED_WAREHOUSE_LABEL
                        ? draft.warehouse
                        : warehouse && warehouse !== DEFERRED_WAREHOUSE_LABEL
                          ? warehouse
                          : "") || "—"
                    }
                    readOnly
                    minCh={10}
                  />
                </FitField>
              )}
            </div>

            {accountStrip}

            {/* أسعار مالتي + الجانب */}
            <div className="rounded-md border border-primary/30 bg-primary/5 p-2 space-y-2">
              <div className="text-xs font-bold">
                {isPurchase ? "سعر الشراء أو مالتي" : "سعر شراء و بيع أو مالتي"}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                {isPurchase && draft?.purchasePriceOptions && draft.purchasePriceOptions.length > 0 && onSelectPurchasePrice ? (
                  <FitField label="اختيار سعر الشراء (مالتي)">
                    <Select
                      value={draft.selectedPurchasePriceId || draft.purchasePriceOptions[0]?.id}
                      onValueChange={onSelectPurchasePrice}
                    >
                      <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal sm:w-max sm:min-w-[12rem]">
                        <SelectValue placeholder="اختر سعر الشراء" />
                      </SelectTrigger>
                      <SelectContent>
                        {draft.purchasePriceOptions.map((pr) => (
                          <SelectItem key={pr.id} value={pr.id}>
                            {namedPriceDisplayLabel(pr)} — {money(pr.amount)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FitField>
                ) : !isPurchase && draft?.salePriceOptions && draft.salePriceOptions.length > 0 && onSelectSalePrice ? (
                  <FitField label="اختيار سعر البيع (مالتي)">
                    <Select
                      value={draft.selectedSalePriceId || draft.salePriceOptions[0]?.id}
                      onValueChange={onSelectSalePrice}
                    >
                      <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal sm:w-max sm:min-w-[12rem]">
                        <SelectValue placeholder="اختر السعر" />
                      </SelectTrigger>
                      <SelectContent>
                        {draft.salePriceOptions.map((pr) => (
                          <SelectItem key={pr.id} value={pr.id}>
                            {namedPriceDisplayLabel(pr)} — {money(pr.amount)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FitField>
                ) : (
                  <span className="pb-2 text-[11px] text-muted-foreground">
                    {isPurchase
                      ? "اختار منتجاً له أسعار شراء متعددة لإظهار القائمة هنا"
                      : "اختار منتجاً له أسعار متعددة لإظهار قائمة المالتي هنا"}
                  </span>
                )}
                {draft?.colorOptions && draft.colorOptions.length > 0 && onDraftColorChange ? (
                  <FitField label="اللون">
                    <Select value={draft.colorId || draft.colorOptions[0]?.id} onValueChange={onDraftColorChange}>
                      <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal sm:w-max sm:min-w-[9rem]">
                        <SelectValue placeholder="اختر اللون" />
                      </SelectTrigger>
                      <SelectContent>
                        {draft.colorOptions.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FitField>
                ) : null}
                {draft?.sideKind && onDraftSideChange && (!draft.sideUnit || draft.unit === draft.sideUnit) ? (
                  <FitField label="الجانب">
                    <Select
                      value={draft.side || "a"}
                      onValueChange={(v) => onDraftSideChange(v as ProductSideKey)}
                    >
                      <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal sm:w-max sm:min-w-[9rem]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["a", "b", "pair"] as ProductSideKey[]).map((k) => (
                          <SelectItem key={k} value={k}>
                            {sideLabels(draft.sideKind)[k]}
                            {k === "a" && draft.sideStockA != null ? ` (${draft.sideStockA})` : ""}
                            {k === "b" && draft.sideStockB != null ? ` (${draft.sideStockB})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FitField>
                ) : null}
              </div>
              {draft?.sideKind && draft.sideUnit && draft.unit !== draft.sideUnit ? (
                <p className="text-[11px] text-muted-foreground">
                  نوع الجانب مربوط بوحدة «{draft.sideUnit}». غيّر الوحدة إليها ليظهر اختيار الجانب.
                </p>
              ) : null}
              {draft?.sideKind && (!draft.sideUnit || draft.unit === draft.sideUnit) ? (
                <p className="text-[11px] text-muted-foreground">
                  متبقي {sideLabels(draft.sideKind).a}
                  {draft.sideUnit ? ` (${draft.sideUnit})` : ""}:{" "}
                  <strong>{draft.sideStockA ?? 0}</strong>
                  {" · "}
                  متبقي {sideLabels(draft.sideKind).b}
                  {draft.sideUnit ? ` (${draft.sideUnit})` : ""}:{" "}
                  <strong>{draft.sideStockB ?? 0}</strong>
                  {draft.side === "a"
                    ? ` — بعد البيع يفضل يظهر رصيد ${sideLabels(draft.sideKind).b}`
                    : draft.side === "b"
                      ? ` — بعد البيع يفضل يظهر رصيد ${sideLabels(draft.sideKind).a}`
                      : " — الجوز يخصم من الاتنين"}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[12rem] flex-1">
                <Search className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={picker}
                  onChange={(e) => onPickerChange(e.target.value)}
                  placeholder="ابحث عن منتج بالاسم أو الرمز"
                  className="h-10 min-h-10 pr-9 text-sm leading-normal"
                />
              </div>
            </div>

            {picker.trim() && suggestions.length > 0 ? (
              <ul className="max-h-36 overflow-y-auto rounded border bg-white text-xs">
                {suggestions.slice(0, 12).map((s) => (
                  <li key={`search-${s.key}`}>
                    <button
                      type="button"
                      className="w-full border-b px-2 py-1.5 text-right last:border-0 hover:bg-muted"
                      onClick={() => pickProduct(s)}
                    >
                      <span className="font-semibold">{s.title}</span>
                      <span className="mr-2 text-muted-foreground">{s.subtitle}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {/* سطر التعديل السريع للمنتج المختار */}
          {draft?.name ? (
            <div className="space-y-2 border-b bg-amber-50/40 px-3 py-3">
              <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs">
                {isPurchase ? (
                  <>
                    <span>
                      آخر سعر شراء (ج.م):{" "}
                      <strong className="text-foreground">
                        {lastPurchasePrice != null ? `${money(lastPurchasePrice)} ج.م` : "—"}
                      </strong>
                    </span>
                    <span>
                      كود المنتج عند المورد:{" "}
                      <strong className="text-foreground" dir="ltr">
                        {draft.supplierCode || "—"}
                      </strong>
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      كمية الفرع:{" "}
                      <strong className="text-foreground">
                        {draft.branchQty != null ? draft.branchQty : "—"}
                      </strong>
                    </span>
                    <span>
                      اخر سعر بيع:{" "}
                      <strong className="text-foreground">
                        {lastCustomerSale || lastProductSale
                          ? money(lastCustomerSale?.price ?? lastProductSale?.price)
                          : "—"}
                      </strong>
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <FitField label="كود المنتج">
                  <FitInput
                    value={draft.sku || ""}
                    onChange={onDraftSkuChange}
                    minCh={10}
                    dir="ltr"
                  />
                </FitField>
                <FitField label="اسم المنتج">
                  <FitInput
                    value={draft.name}
                    onChange={onDraftNameChange}
                    minCh={Math.max(12, draft.name.length + 2)}
                  />
                </FitField>
                <FitField label={isPurchase ? `سعر الشراء للقطعة (${currencyTag})` : "السعر"}>
                  <FitInput
                    type="number"
                    value={draft.price ?? ""}
                    onChange={(v) => onPriceChange(Math.max(0, Number(v) || 0))}
                    minCh={8}
                  />
                </FitField>
                <FitField label="الكمية">
                  <QtyInput
                    value={Number(draft.qty) || 0}
                    onChange={onQtyChange}
                    className="h-10 min-h-10 w-[5.5rem] px-3 py-2 text-sm leading-normal"
                  />
                </FitField>
                <FitField label="الوحدة">
                  <Select value={draft.unit || ""} onValueChange={onUnitChange}>
                    <SelectTrigger className="h-10 min-h-10 w-full min-w-0 px-3 text-sm leading-normal sm:w-max sm:min-w-[5.5rem]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {unitChoices.map((u) => (
                        <SelectItem key={u} value={u}>
                          {u}
                          {resolvePiecesPerUnit(u, draftSaleUnits) > 1
                            ? ` (= ${resolvePiecesPerUnit(u, draftSaleUnits)} قطعة)`
                            : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {equivalentUnitLabels(draft.qty, draft.unit, draftSaleUnits).length ? (
                    <p className="mt-1 max-w-[16rem] text-[11px] font-semibold leading-snug text-primary">
                      {draft.qty} {draft.unit} = {equivalentUnitLabels(draft.qty, draft.unit, draftSaleUnits).join(" · ")}
                    </p>
                  ) : null}
                  {(() => {
                    const volume = unitShipmentVolume(draft.qty, draft.unit, draftSaleUnits);
                    if (!volume) return null;
                    const dims = volume.length && volume.width && volume.height
                      ? `${volume.length} × ${volume.width} × ${volume.height} ÷ 1,000,000 × ${volume.cartons} كرتونة`
                      : `${volume.cartons} كرتونة`;
                    return (
                      <p className="mt-1 max-w-[16rem] text-[11px] font-semibold leading-snug text-emerald-800">
                        الحجم: {dims} = {volume.cbm} م³
                      </p>
                    );
                  })()}
                </FitField>
                <FitField label={`الاجمالي (${currencyTag})`}>
                  <FitInput value={isPurchase ? fx(draftNet) : money(draftNet)} readOnly minCh={8} />
                </FitField>
                <FitField label="كود المنتج عند المورد">
                  <FitInput
                    value={draft.supplierCode || ""}
                    onChange={onSupplierCodeChange}
                    minCh={10}
                    dir="ltr"
                  />
                </FitField>
                {showLineDiscount ? (
                  <FitField label={discountMode === "pct" ? "خصم %" : "خصم مبلغ"}>
                    <div className="flex items-center gap-1">
                      <FitInput
                        type="number"
                        value={
                          discountMode === "pct" ? draft.discountPct ?? "" : draft.discount ?? ""
                        }
                        onChange={(v) => {
                          const n = Math.max(0, Number(v) || 0);
                          if (discountMode === "pct") {
                            onLineDiscountPctChange(n);
                            onLineDiscountChange(Math.round((draftGross * n) / 100));
                          } else {
                            onLineDiscountChange(n);
                            onLineDiscountPctChange(
                              draftGross > 0 ? Math.round((n / draftGross) * 1000) / 10 : 0
                            );
                          }
                        }}
                        minCh={6}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-10 px-2 text-xs"
                        onClick={() => setDiscountMode((m) => (m === "pct" ? "amount" : "pct"))}
                      >
                        {discountMode === "pct" ? "مبلغ" : "%"}
                      </Button>
                    </div>
                  </FitField>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  className="h-10 gap-1 px-3"
                  disabled={!draft.name?.trim() || belowCost}
                  onClick={onAddLine}
                >
                  <Plus className="h-4 w-4" />
                  إضافة
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-10 gap-1 px-3"
                  onClick={() => setShowLineDiscount((v) => !v)}
                >
                  {showLineDiscount ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  خصم
                </Button>
              </div>
              <FitField label="ملاحظة للصنف" className="w-full max-w-full">
                <Input
                  value={draft.note || ""}
                  onChange={(e) => onNoteChange(e.target.value)}
                  placeholder="ملاحظة على هذا الصنف"
                  className="h-10 min-h-10 w-full min-w-[16rem] text-sm"
                />
              </FitField>
              <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                {isPurchase && draftPieces > 1 ? (
                  <span className="font-semibold text-amber-900">
                    {draft.qty || 0} {draft.unit} × {draftPieces} قطعة ={" "}
                    {qtyInBasePieces(draft.qty, draft.unit, draftSaleUnits)} قطعة · الإجمالي{" "}
                    {fx(draftNet)}
                    {moneySuffix}
                  </span>
                ) : null}
                {isPurchase ? (
                  <>
                    <span>
                      آخر شراء في الكتالوج:{" "}
                      <strong>
                        {lastPurchasePrice != null ? `${money(lastPurchasePrice)} ج.م` : "—"}
                      </strong>
                    </span>
                    <span>
                      سعر بيع المخزن:{" "}
                      <strong>
                        {draft.priceHints?.retail != null || draft.priceHints?.defaultSale != null
                          ? money(draft.priceHints.retail ?? draft.priceHints.defaultSale)
                          : "—"}
                      </strong>
                    </span>
                    <span>
                      العملة: <strong>{currency}</strong>
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      سعر جملة:{" "}
                      <strong>
                        {draft.priceHints?.wholesale != null ? money(draft.priceHints.wholesale) : "—"}
                      </strong>
                    </span>
                    <span>
                      نص جملة:{" "}
                      <strong>
                        {draft.priceHints?.halfWholesale != null
                          ? money(draft.priceHints.halfWholesale)
                          : "—"}
                      </strong>
                    </span>
                    <span>
                      للعميل:{" "}
                      <button
                        type="button"
                        className="font-bold text-primary underline-offset-2 hover:underline"
                        onClick={onUseLastCustomerSalePrice}
                        disabled={!lastCustomerSale}
                      >
                        {lastCustomerSale ? money(lastCustomerSale.price) : "—"}
                      </button>
                    </span>
                    <span>
                      للمنتج:{" "}
                      <button
                        type="button"
                        className="font-bold text-primary underline-offset-2 hover:underline"
                        onClick={onUseLastProductSalePrice}
                        disabled={!lastProductSale}
                      >
                        {lastProductSale ? money(lastProductSale.price) : "—"}
                      </button>
                    </span>
                    {(belowCost || belowTier) && (
                      <span
                        className={
                          belowCost ? "font-semibold text-destructive" : "font-semibold text-amber-700"
                        }
                      >
                        {belowCost
                          ? `السعر أقل من سعر الشراء اللي هو ${
                              belowCostPurchase != null
                                ? belowCostPurchase.toLocaleString("ar-EG")
                                : "—"
                            } ج.م`
                          : `أقل من سعر ${saleType}`}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : null}

          {/* جدول الأصناف */}
          <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100">
                <tr>
                  <th className="border-b px-2 py-2 text-center font-bold">#</th>
                  <th className="border-b px-2 py-2 font-bold">منتج</th>
                  {!isPurchase ? <th className="border-b px-2 py-2 font-bold">الفرع</th> : null}
                  <th className="border-b px-2 py-2 font-bold">
                    {isPurchase ? "كود عند المورد" : "كود"}
                  </th>
                  <th className="border-b px-2 py-2 font-bold">
                    {isPurchase ? `سعر الشراء (${currencyTag})` : "السعر"}
                  </th>
                  <th className="border-b px-2 py-2 font-bold">الكمية</th>
                  <th className="border-b px-2 py-2 font-bold">الوحدة</th>
                  <th className="border-b px-2 py-2 font-bold">
                    {isPurchase ? `المجموع (${currencyTag})` : "المجموع"}
                  </th>
                  {showLineDiscount ? (
                    <th className="border-b px-2 py-2 font-bold">خصم</th>
                  ) : null}
                  <th className="border-b px-2 py-2 font-bold">ملاحظة</th>
                  <th className="border-b px-2 py-2 w-16" />
                </tr>
              </thead>
        <tbody>
                {lines.length ? (
                  lines.map((l, i) => (
                    <tr key={l.id} className="hover:bg-muted/40">
                      <td className="border-b px-2 py-1.5 text-center">{i + 1}</td>
                      <td className="border-b px-2 py-1.5">
                        <div className="font-semibold">{l.name || "—"}</div>
                        {l.colorName ? (
                          <div className="text-[10px] text-primary">اللون: {l.colorName}</div>
                        ) : null}
                        {l.sideKind && l.side ? (
                          <div className="text-[10px] text-primary">
                            {sideLabels(l.sideKind)[l.side]}
                          </div>
                        ) : null}
                        {!isPurchase && l.branchQty != null ? (
                          <div className="text-[10px] text-muted-foreground">
                            كمية الفرع: {l.branchQty}
                          </div>
                        ) : null}
                        {isPurchase && l.sku ? (
                          <div className="text-[10px] text-muted-foreground font-mono" dir="ltr">
                            SKU: {l.sku}
                          </div>
                        ) : null}
                      </td>
                      {!isPurchase ? (
                        <td className="border-b px-2 py-1.5 text-center">{l.branch || branch || "—"}</td>
                      ) : null}
                      <td className="border-b px-2 py-1.5 text-center font-mono" dir="ltr">
                        {isPurchase ? l.supplierCode || l.sku || "—" : l.sku || "—"}
                      </td>
                      <td className="border-b px-2 py-1.5 text-center">{isPurchase ? fx(l.price) : money(l.price)}</td>
                      <td className="border-b px-2 py-1.5 text-center">
                        {onPatchLine ? (
                          <QtyInput
                            value={Number(l.qty) || 0}
                            onChange={(qty) => onPatchLine(l.id, { qty })}
                            className="mx-auto h-9 w-20 px-2 text-center text-sm leading-normal"
                          />
                        ) : (
                          l.qty
                        )}
                      </td>
                      <td className="border-b px-2 py-1.5 text-center">
                        {l.unit}
                        {equivalentUnitLabels(l.qty, l.unit, saleUnitsOf(l)).length ? (
                          <div className="text-[10px] font-medium text-primary">
                            = {equivalentUnitLabels(l.qty, l.unit, saleUnitsOf(l)).join(" · ")}
                          </div>
                        ) : null}
                        {unitShipmentVolume(l.qty, l.unit, saleUnitsOf(l)) ? (
                          <div className="text-[10px] font-medium text-emerald-800">
                            الحجم {unitShipmentVolume(l.qty, l.unit, saleUnitsOf(l))?.cbm} م³
                          </div>
                        ) : null}
                      </td>
                      <td className="border-b px-2 py-1.5 text-center font-semibold">
                        {isPurchase ? fx(lineNet(l, isPurchase)) : money(lineNet(l, isPurchase))}
                      </td>
                      {showLineDiscount ? (
                        <td className="border-b px-2 py-1.5 text-center">
                          {onPatchLine ? (
                            <Input
                              type="number"
                              min={0}
                              value={l.discount || ""}
                              onChange={(e) =>
                                onPatchLine(l.id, {
                                  discount: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="mx-auto h-9 w-16 px-2 text-center text-sm leading-normal"
                            />
                          ) : (
                            money(l.discount || 0)
                          )}
            </td>
                      ) : null}
                      <td className="border-b px-2 py-1.5 max-w-[8rem] truncate" title={l.note || ""}>
                        {l.note || "—"}
            </td>
                      <td className="border-b px-1 py-1.5 text-center">
                        <div className="flex items-center justify-center gap-0.5">
                          {onEditLine ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-primary"
                              title="تعديل"
                              onClick={() => onEditLine(l.id)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-destructive"
                            title="حذف"
                            onClick={() => onRemoveLine(l.id)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
            </td>
          </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={(showLineDiscount ? 11 : 10) - (isPurchase ? 1 : 0)}
                      className="px-2 py-10 text-center text-muted-foreground"
                    >
                      اختر منتجاً من الشبكة على اليسار أو ابحث بالاسم/الرمز
                </td>
              </tr>
                )}
          </tbody>
        </table>
          </div>

          {/* ملخص أسفل يمين */}
          <div className="space-y-2 border-t bg-slate-50 p-3">
            {onStatementChange ? (
              <FitField label="ملاحظة للكشف / الفاتورة ككل" className="w-full">
                <Textarea
                  value={statement}
                  onChange={(e) => onStatementChange(e.target.value)}
                  placeholder="ملاحظة عامة على الفاتورة أو الكشف"
                  rows={2}
                  className="min-h-[2.5rem] w-full text-sm"
                />
              </FitField>
            ) : null}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground">عناصر </span>
                  <strong>{itemsCount}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">المجموع </span>
                  <strong>
                    {isPurchase ? fx(linesGross) : money(linesGross)}
                    {isPurchase ? moneySuffix : ""}
                  </strong>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <FitField label="الخصم">
                  <FitInput
                    type="number"
                    value={invoiceDiscount || ""}
                    onChange={(v) => onInvoiceDiscountChange(Math.max(0, Number(v) || 0))}
                    placeholder="0"
                    minCh={5}
                  />
                </FitField>
                {linesDiscountTotal > 0 ? (
                  <span className="pb-1 text-[10px] text-muted-foreground">
                    خصم أصناف {money(linesDiscountTotal)}
                  </span>
                ) : null}
              </div>
            </div>
            {accountStrip}
          </div>
        </section>
      </div>

      {!isPurchase && onPaidAmountChange ? (
        <div className="mt-3 space-y-3 rounded-xl border-2 border-primary/40 bg-white p-4">
          <div>
            <p className="text-base font-bold">إنهاء الفاتورة</p>
            <p className="text-xs text-muted-foreground">
              اكتب ما تم دفعه. الباقي يتسجل آجل على العميل، ثم اضغط إنهاء لتسجيل الفاتورة.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <FitField label="المطلوب" className="w-full">
              <FitInput value={money(netInvoice)} readOnly fill />
            </FitField>
            <FitField label="ما تم دفعه" className="w-full">
              <FitInput
                type="number"
                value={paidAmount || ""}
                onChange={(v) => onPaidAmountChange(Math.max(0, Number(v) || 0))}
                placeholder="0"
                fill
              />
            </FitField>
            <FitField label="ما لم يُدفع (آجل)" className="w-full">
              <FitInput
                value={money(Math.max(0, netInvoice - Math.max(0, Number(paidAmount) || 0)))}
                readOnly
                fill
              />
            </FitField>
          </div>
          {onPaymentMethodChange && paymentMethodOptions?.length ? (
            <FitField label="طريقة الدفع" className="w-full sm:max-w-xs">
              <Select value={paymentMethod} onValueChange={onPaymentMethodChange}>
                <SelectTrigger className="h-10 w-full">
                  <SelectValue placeholder="طريقة الدفع" />
                </SelectTrigger>
                <SelectContent>
                  {paymentMethodOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FitField>
          ) : null}
          <p className="text-sm font-medium">
            {(() => {
              const paid = Math.max(0, Number(paidAmount) || 0);
              if (paid <= 0) return `لم يُدفع شيء — الآجل ${money(isPurchase ? invoiceNetEgp : netInvoice)} ج.م`;
              if (paid + 0.001 >= netInvoice) {
                const extra = paid - netInvoice;
                return extra > 0
                  ? `تم الدفع بالكامل · فائض ${money(extra)} ج.م — عند الإنهاء تختار: رصيد للعميل أو مبلغ الفاتورة فقط`
                  : "تم الدفع بالكامل";
              }
              return `دُفع ${money(paid)} · المتبقي ${money(netInvoice - paid)} ج.م`;
            })()}
          </p>
          {onFinish ? (
            <Button type="button" className="w-full sm:w-auto" onClick={onFinish} loading={finishBusy} disabled={finishBusy}>
              {finishLabel}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* شريط سفلي بنمط POS */}
      <div
        className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-800 px-3 py-2 text-white"
        dir="rtl"
      >
        <div className="rounded-md bg-black px-4 py-2 text-lg font-bold tracking-wide">
          الاجمالي {isPurchase ? fx(netInvoice) : money(netInvoice)}
          {isPurchase ? moneySuffix : ""}
        </div>
        <div className="text-xs text-slate-300">
          {isPurchase ? (
            <>
              {isForeignPurchase && grandTotalEgp != null
                ? `المعادل ${money(grandTotalEgp)} ج.م`
                : lastPurchasePrice != null
                  ? `آخر سعر شراء ${money(lastPurchasePrice)} ج.م`
                  : ""}
              {shippingType ? ` · ${shippingType}` : ""}
              {` · ${currencyTag}`}
            </>
          ) : (
            <>
              اخر سعر للعميل: {lastCustomerSale ? money(lastCustomerSale.price) : "—"}
              {" · "}
              اخر سعر للمنتج: {lastProductSale ? money(lastProductSale.price) : "—"}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
