import { type ReactNode, useId } from "react";
import {
  Banknote, CreditCard, Landmark, Minus, Plus, Search, ShoppingCart, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PosSaleWorkspaceState } from "@/hooks/usePosSaleWorkspace";
import type { Customer } from "@/lib/customersStorage";
import { uniqueSaleTypeNames } from "@/lib/salesGroupsStorage";
import { POS_PAYMENT_LABELS, POS_WALK_IN_ID, type PosPaymentMethod } from "@/lib/posInvoicesStorage";

type PosSaleWorkspaceProps = {
  cart: PosSaleWorkspaceState;
  branch: string;
  onBranchChange: (v: string) => void;
  warehouse: string;
  onWarehouseChange: (v: string) => void;
  saleType: string;
  onSaleTypeChange: (v: string) => void;
  saleTypes: string[];
  branchOptions: string[];
  warehouseOptions: string[];
  customers: Customer[];
  customerId: string;
  onCustomerChange: (v: string) => void;
  onQuickAddCustomer?: () => void;
  cashierName?: string;
  salesperson?: string;
  onSalespersonChange?: (v: string) => void;
  isAdmin?: boolean;
  extraHeader?: ReactNode;
  footer?: ReactNode;
  autoFocusSearch?: boolean;
  showDiscountApprovalHint?: boolean;
};

export function PosSaleWorkspace({
  cart,
  branch,
  onBranchChange,
  warehouse,
  onWarehouseChange,
  saleType,
  onSaleTypeChange,
  saleTypes,
  branchOptions,
  warehouseOptions,
  customers,
  customerId,
  onCustomerChange,
  onQuickAddCustomer,
  cashierName,
  salesperson,
  onSalespersonChange,
  isAdmin,
  extraHeader,
  footer,
  autoFocusSearch,
  showDiscountApprovalHint,
}: PosSaleWorkspaceProps) {
  const rid = useId();
  const selectedCustomer = customers.find((c) => c.id === customerId);
  const {
    search,
    setSearch,
    searchRef,
    onSearchKey,
    suggestions,
    addSuggestion,
    lines,
    patchQty,
    removeLine,
    resetCart,
    discountAmount,
    setDiscountAmount,
    paymentMethod,
    setPaymentMethod,
    tendered,
    setTendered,
    note,
    setNote,
    totals,
    changeAmount,
    creditAmount,
    paidDefault,
    sellableFor,
    remainingFor,
    enforceStock,
  } = cart;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Label>فرع النشاط</Label>
            <Select value={branch || "__none"} onValueChange={(v) => onBranchChange(v === "__none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="الفرع" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">بدون</SelectItem>
                {branchOptions.map((b) => (
                  <SelectItem key={b} value={b}>{b}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>المخزن</Label>
            <Select value={warehouse || "__none"} onValueChange={(v) => onWarehouseChange(v === "__none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="المخزن" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">تلقائي من الصنف</SelectItem>
                {warehouseOptions.map((w) => (
                  <SelectItem key={w} value={w}>{w}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>نوع البيع</Label>
            <Select value={saleType} onValueChange={onSaleTypeChange}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {uniqueSaleTypeNames(saleTypes).map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {onSalespersonChange ? (
            <div>
              <Label>البائع</Label>
              <Input value={salesperson || ""} onChange={(e) => onSalespersonChange(e.target.value)} />
            </div>
          ) : (
            <div>
              <Label>الكاشير</Label>
              <Input value={cashierName || "نقطة البيع"} readOnly />
            </div>
          )}
          <div>
            <Label>العميل</Label>
            <div className="flex gap-2">
              <Select value={customerId || "__none"} onValueChange={(v) => onCustomerChange(v === "__none" ? "" : v)}>
                <SelectTrigger className="flex-1"><SelectValue placeholder="اختر العميل" /></SelectTrigger>
                <SelectContent>
                  {!customerId ? <SelectItem value="__none">اختر العميل</SelectItem> : null}
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}{c.id === POS_WALK_IN_ID ? " (نقدي)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {onQuickAddCustomer ? (
                <Button type="button" variant="outline" onClick={onQuickAddCustomer}>جديد</Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {extraHeader}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.9fr)]">
        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="relative">
              <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchRef}
                className="pr-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={onSearchKey}
                placeholder="ابحث بالاسم أو الكود أو الباركود ثم Enter للإضافة"
                autoFocus={autoFocusSearch}
              />
            </div>
            <div className="grid max-h-[62vh] grid-cols-2 gap-2 overflow-auto sm:grid-cols-3 lg:grid-cols-4">
              {suggestions.map((s) => {
                const remaining = remainingFor(s.line.sku, s.line.productId);
                const soldOut = Boolean(enforceStock && s.line.sku) && remaining <= 0;
                return (
                  <button
                    key={s.key}
                    type="button"
                    disabled={soldOut}
                    title={soldOut ? "لا يوجد مخزون متاح لهذا الصنف" : undefined}
                    onClick={() => addSuggestion(s)}
                    className="rounded-xl border bg-background p-3 text-right hover:border-primary hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-background"
                  >
                    {s.line.imageUrl ? (
                      <img src={s.line.imageUrl} alt="" className="mb-2 h-16 w-full rounded-md object-cover" />
                    ) : (
                      <div className="mb-2 flex h-16 items-center justify-center rounded-md bg-muted text-muted-foreground">
                        <ShoppingCart className="h-5 w-5" />
                      </div>
                    )}
                    <div className="line-clamp-2 text-sm font-semibold">{s.title}</div>
                    {s.line.supplierName ? (
                      <div className="mt-0.5 line-clamp-2 text-xs font-medium text-primary">
                        المورد: {s.line.supplierName}
                      </div>
                    ) : null}
                    <div className="mt-1 text-xs text-muted-foreground">{s.line.sku}</div>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <span className="text-sm font-bold text-primary">
                        {s.line.price.toLocaleString("ar-EG")} ج.م
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                          soldOut
                            ? "bg-destructive/10 text-destructive"
                            : remaining <= 5
                              ? "bg-warning/15 text-warning-foreground"
                              : "bg-success/10 text-success"
                        }`}
                      >
                        {soldOut ? "نفد" : `المتاح ${remaining.toLocaleString("ar-EG")}`}
                      </span>
                    </div>
                  </button>
                );
              })}
              {!suggestions.length && (
                <p className="col-span-full py-10 text-center text-sm text-muted-foreground">
                  لا توجد منتجات مطابقة — ابحث أو أضف أصنافاً ظاهرة للمبيعات
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold">السلة ({lines.length})</h2>
                {lines.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={resetCart}>تفريغ</Button>
                )}
              </div>
              <div className="max-h-[32vh] space-y-2 overflow-auto">
                {lines.map((l) => (
                  <div key={l.id} className="rounded-lg border p-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">{l.name}</div>
                        {l.supplierName ? (
                          <div className="text-xs font-medium text-primary">المورد: {l.supplierName}</div>
                        ) : null}
                        <div className="text-xs text-muted-foreground">{l.sku} · {l.unit}</div>
                        {l.sku ? (
                          <div className="text-[11px] text-muted-foreground">
                            المتاح {sellableFor(l.sku, l.productId).toLocaleString("ar-EG")} · الباقي بعد السلة{" "}
                            {remainingFor(l.sku, l.productId).toLocaleString("ar-EG")}
                          </div>
                        ) : null}
                      </div>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeLine(l.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center gap-1">
                        <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => patchQty(l.id, l.qty - 1)}>
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-8 text-center text-sm">{l.qty}</span>
                        <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => patchQty(l.id, l.qty + 1)}>
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                      <strong className="text-sm">
                        {Math.round(l.qty * l.price - (l.discount || 0)).toLocaleString("ar-EG")} ج.م
                      </strong>
                    </div>
                  </div>
                ))}
                {!lines.length && (
                  <p className="py-6 text-center text-sm text-muted-foreground">السلة فارغة — اختر منتجاً من الشبكة</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex justify-between text-sm"><span>الإجمالي قبل الخصم</span><span>{totals.subtotal.toLocaleString("ar-EG")}</span></div>
              <div>
                <Label>خصم الفاتورة</Label>
                <Input type="number" min={0} value={discountAmount || ""} onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))} />
                {showDiscountApprovalHint && !isAdmin ? (
                  <p className="text-[11px] text-muted-foreground">
                    أي خصم يستنى موافقة الأدمن من صفحة «خصم طلبات نقطة بيع POS».
                  </p>
                ) : null}
              </div>
              <div className="flex justify-between text-lg font-bold">
                <span>المطلوب</span>
                <span>{totals.total.toLocaleString("ar-EG")} ج.م</span>
              </div>
              <div>
                <Label>طريقة الدفع</Label>
                <RadioGroup
                  value={paymentMethod}
                  onValueChange={(v) => setPaymentMethod(v as PosPaymentMethod)}
                  className="mt-2 grid grid-cols-3 gap-2"
                >
                  {(Object.keys(POS_PAYMENT_LABELS) as PosPaymentMethod[]).map((method) => (
                    <label
                      key={method}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                    >
                      <RadioGroupItem value={method} id={`${rid}-${method}`} />
                      {method === "cash" ? <Banknote className="h-4 w-4" /> : method === "card" ? <CreditCard className="h-4 w-4" /> : <Landmark className="h-4 w-4" />}
                      {POS_PAYMENT_LABELS[method].replace(" بنكي", "")}
                    </label>
                  ))}
                </RadioGroup>
              </div>
              <div>
                <Label>{paymentMethod === "cash" ? "المبلغ المستلم" : "المبلغ المحصّل"}</Label>
                <Input
                  type="number"
                  min={0}
                  value={tendered}
                  placeholder={paidDefault ? String(Math.round(paidDefault)) : "0"}
                  onChange={(e) => setTendered(e.target.value)}
                />
              </div>
              {changeAmount > 0 && (
                <div className="rounded-lg bg-success/10 px-3 py-2 text-sm font-semibold text-success">
                  فائض {changeAmount.toLocaleString("ar-EG")} ج.م — عند الإتمام يُسأل: محفظة العميل أو باقي نقدي بدون رصيد
                </div>
              )}
              {creditAmount > 0 && (
                <div className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">
                  المتبقي آجل: {creditAmount.toLocaleString("ar-EG")} ج.م
                </div>
              )}
              <div>
                <Label>ملاحظة</Label>
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري" />
              </div>
              {footer}
              <p className="text-xs text-muted-foreground">
                العميل الحالي: {selectedCustomer?.name || "—"} · {selectedCustomer?.phone || ""}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
