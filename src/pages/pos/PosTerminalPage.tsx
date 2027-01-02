import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Banknote, Printer, ShoppingCart, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { PosSaleWorkspace } from "@/components/pos/PosSaleWorkspace";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InvoiceReviewDialog } from "@/components/InvoiceReviewDialog";
import { findBelowCostLines } from "@/components/InvoiceLinesSection";
import { usePosSaleWorkspace } from "@/hooks/usePosSaleWorkspace";
import { useAuth } from "@/hooks/useAuth";
import { useCatalog } from "@/lib/db/queries";
import { resolveCurrentUserDisplayName } from "@/lib/currentUserDisplay";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { activeSalesGroupNames } from "@/lib/salesGroupsStorage";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  adjustCustomerWallet,
  type Customer,
} from "@/lib/customersStorage";
import { listSalesParties, findSalesParty } from "@/lib/partyOptions";
import { getJournalEntries, createCustomerAdvanceJournal } from "@/lib/journalEntries";
import {
  clearPosIdempotencyKey,
  commitPosSaleAuthoritative,
  getOrCreatePosIdempotencyKey,
  isRetryableCheckoutError,
} from "@/lib/posCloudCheckout";
import {
  posDiscountNeedsApproval,
  submitPosDiscountRequest,
} from "@/lib/posDiscountRequestsStorage";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { type OverpaymentChoice } from "@/lib/overpaymentDecision";
import { assertSalesStockAvailable } from "@/lib/invoiceStockOps";
import { posStockKey } from "@/lib/posLiveStock";
import { broadcastPosStockRemaining, ERP_CLOUD_SYNC_EVENT, setPosSyncActive } from "@/lib/cloudSync";
import { ErpHydrationGate, PosSkeleton } from "@/components/erp-loading";
import { useErpLoadState } from "@/hooks/useErpLoadState";
import { newHoldSessionId, rekeySessionHolds, releaseSessionHolds } from "@/lib/salesHoldStorage";
import { formatMoney, linesToStored } from "@/lib/invoiceFormUtils";
import {
  POS_PAYMENT_LABELS,
  POS_WALK_IN_ID,
  POS_INVOICES_UPDATED_EVENT,
  ensurePosWalkInCustomer,
  loadPosInvoiceRows,
  posInvoiceAmount,
} from "@/lib/posInvoicesStorage";
import { localIsoDate } from "@/lib/invoiceFormUtils";
import type { SalesInvoiceRow } from "@/lib/salesInvoicesStorage";

function defaultBranchName() {
  try {
    return loadActivityBranches().find((b) => b.isActive)?.name || "";
  } catch {
    return "";
  }
}

function todayIso() {
  return localIsoDate();
}

function printPosReceipt(inv: SalesInvoiceRow) {
  const pw = window.open("", "_blank");
  if (!pw) return;
  const items = (inv.invoiceItems || [])
    .map(
      (it) =>
        `<tr>
          <td style="padding:6px 0;text-align:right">${it.name}</td>
          <td style="padding:6px 0;text-align:center">${it.qty} ${it.unit}</td>
          <td style="padding:6px 0;text-align:left">${it.total}</td>
        </tr>`
    )
    .join("");
  const pay = inv.paymentMethod ? POS_PAYMENT_LABELS[inv.paymentMethod] : "نقدي";
  pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>إيصال ${inv.id}</title>
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;800&display=swap" rel="stylesheet">
    <style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:'Cairo',sans-serif;direction:rtl;padding:16px;color:#111}
      @media print{button{display:none!important}}
    </style>
  </head><body>
    <div style="max-width:320px;margin:0 auto;border:1px dashed #999;padding:16px">
      <div style="text-align:center;font-weight:800;font-size:18px">أبناء محمد التمنه</div>
      <div style="text-align:center;font-size:12px;color:#666;margin-bottom:12px">إيصال نقطة البيع POS</div>
      <div style="font-size:12px;display:flex;justify-content:space-between"><span>${inv.id}</span><span>${inv.date}</span></div>
      <div style="font-size:12px;margin:4px 0">العميل: ${inv.customer}</div>
      <div style="font-size:12px;margin-bottom:8px">الكاشير: ${inv.salesperson || "—"}</div>
      <table style="width:100%;font-size:12px;border-top:1px dashed #ccc;border-bottom:1px dashed #ccc">${items}</table>
      <div style="margin-top:8px;font-size:13px;display:flex;justify-content:space-between"><span>الخصم</span><strong>${(inv.discount || 0).toLocaleString("ar-EG")}</strong></div>
      <div style="font-size:16px;display:flex;justify-content:space-between"><span>الإجمالي</span><strong>${inv.amount} ج.م</strong></div>
      <div style="font-size:12px;display:flex;justify-content:space-between"><span>طريقة الدفع</span><span>${pay}</span></div>
      <div style="font-size:12px;display:flex;justify-content:space-between"><span>المدفوع</span><span>${(inv.paidAmount || 0).toLocaleString("ar-EG")}</span></div>
      ${inv.tenderedAmount != null ? `<div style="font-size:12px;display:flex;justify-content:space-between"><span>المستلم</span><span>${inv.tenderedAmount.toLocaleString("ar-EG")}</span></div>` : ""}
      ${inv.changeAmount ? `<div style="font-size:12px;display:flex;justify-content:space-between"><span>الباقي</span><span>${inv.changeAmount.toLocaleString("ar-EG")}</span></div>` : ""}
      ${inv.creditAmount ? `<div style="font-size:12px;display:flex;justify-content:space-between"><span>آجل</span><span>${inv.creditAmount.toLocaleString("ar-EG")}</span></div>` : ""}
      <div style="text-align:center;font-size:11px;color:#888;margin-top:12px">شكراً لتعاملكم معنا</div>
    </div>
    <div style="text-align:center;margin-top:16px">
      <button onclick="window.print()" style="background:#111;color:#fff;border:none;padding:8px 20px;border-radius:8px;font-family:Cairo;cursor:pointer">طباعة</button>
    </div>
  </body></html>`);
  pw.document.close();
}

export default function PosTerminalPage() {
  const navigate = useNavigate();
  const auth = useAuth();
  const cashierName = useMemo(
    () =>
      resolveCurrentUserDisplayName({
        employeeName: auth.employeeName,
        hrStaffName: auth.hrStaffName,
        displayEmail: auth.displayEmail,
        demoSession: auth.demoSession,
      }),
    [auth.employeeName, auth.hrStaffName, auth.displayEmail, auth.demoSession]
  );

  useCatalog();
  const saleTypes = activeSalesGroupNames();
  const retailType = saleTypes.find((t) => t.includes("قطاعي")) || saleTypes[0] || "قطاعي";
  const branchOptions = useMemo(
    () => loadActivityBranches().filter((b) => b.isActive !== false).map((b) => b.name),
    []
  );
  const warehouseOptions = useMemo(() => loadWarehouses().map((w) => w.name), []);

  const [customers, setCustomers] = useState<Customer[]>(() => listSalesParties());
  const [invoices, setInvoices] = useState<SalesInvoiceRow[]>(() => loadPosInvoiceRows());

  const [branch, setBranch] = useState(defaultBranchName);
  const [warehouse, setWarehouse] = useState("");
  const [saleType, setSaleType] = useState(retailType);
  const [customerId, setCustomerId] = useState(() => ensurePosWalkInCustomer()?.id || "");
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({ name: "", phone: "" });
  const [reviewInvoice, setReviewInvoice] = useState<SalesInvoiceRow | null>(null);
  const [overpayAsk, setOverpayAsk] = useState<{ paid: number; due: number; andPrint: boolean } | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const pendingCheckout = useRef<{ invoiceId: string; signature: string } | null>(null);
  const checkoutLock = useRef(false);

  const cart = usePosSaleWorkspace({
    saleType,
    branch,
    warehouse,
    enforceStock: true,
    holdStock: true,
  });

  const checkoutDisabled = cart.confirmBlocked || checkoutBusy;

  const todayRows = invoices.filter((r) => String(r.date || "").slice(0, 10) === todayIso());
  const todayTotal = todayRows.reduce((s, r) => s + posInvoiceAmount(r), 0);
  const todayCash = todayRows.reduce((s, r) => s + (Number(r.paidAmount) || 0), 0);
  const todayCredit = todayRows.reduce(
    (s, r) => s + (Number(r.creditAmount) || Math.max(0, posInvoiceAmount(r) - (Number(r.paidAmount) || 0))),
    0,
  );

  const { status, retry } = useErpLoadState({
    keys: ["erp_pos_invoice_rows_v1", "erp_product_catalog_v1", "erp_inventory_v1", "erp_customers_v1"],
    hasRows: invoices.length > 0,
  });

  useEffect(() => {
    setPosSyncActive(true);
    const refresh = () => setInvoices(loadPosInvoiceRows());
    window.addEventListener(POS_INVOICES_UPDATED_EVENT, refresh);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => {
      setPosSyncActive(false);
      window.removeEventListener(POS_INVOICES_UPDATED_EVENT, refresh);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    };
  }, []);

  const resetSale = () => {
    cart.resetCart();
    setCustomerId(POS_WALK_IN_ID);
  };

  const saveQuickCustomer = () => {
    if (!quickCustomer.name.trim() || !quickCustomer.phone.trim()) {
      toast.error("أدخل الاسم والهاتف");
      return;
    }
    const reservedIds = getJournalEntries()
      .filter((e) => e.partyType === "customer" && e.partyId)
      .map((e) => e.partyId as string);
    const all = loadCustomers();
    const row: Customer = {
      id: nextCustomerId(all, reservedIds),
      name: quickCustomer.name.trim(),
      type: "B2C",
      category: saleType,
      phone: quickCustomer.phone.trim(),
      balance: "0",
      openingBalance: "0",
      status: "active",
      salesperson: cashierName || "نقطة البيع",
      source: "pos",
      dealMethod: "cash",
    };
    saveCustomers([row, ...all]);
    setCustomers(listSalesParties());
    setCustomerId(row.id);
    setQuickOpen(false);
    setQuickCustomer({ name: "", phone: "" });
    toast.success("تمت إضافة عميل نقطة البيع واختياره");
  };

  const completeSale = async (andPrint = false, overpayChoice?: OverpaymentChoice) => {
    if (checkoutBusy || checkoutLock.current) return;
    checkoutLock.current = true;
    try {
    if (!cart.lines.length) {
      toast.error("أضف أصنافاً إلى السلة");
      return;
    }
    const customer = findSalesParty(customerId) || customers.find((c) => c.id === customerId);
    if (!customer) {
      toast.error("اختر العميل");
      return;
    }
    const below = findBelowCostLines(cart.lines);
    if (below.length) {
      toast.error(`سعر أقل من الشراء في «${below.map((l) => l.name).join("، ")}»`);
      return;
    }
    const invoiceItems = linesToStored(cart.lines);
    const stockLines = cart.lines.map((it) => ({
      sku: it.sku,
      productId: it.productId,
      name: it.name,
      qty: it.qty,
      unit: it.unit,
      saleUnits: it.saleUnits,
      side: it.side,
      sideKind: it.sideKind,
    }));
    try {
      const needByKey = new Map<string, { need: number; name: string; sku?: string; productId?: string }>();
      for (const it of stockLines) {
        const key = posStockKey(it.sku, it.productId);
        if (!key) {
          throw new Error(`الصنف «${it.name}» غير مربوط بكود مخزون ولا يمكن إتمام البيع`);
        }
        const add = it.side === "pair" ? it.qty * 2 : it.qty;
        const prev = needByKey.get(key);
        needByKey.set(key, { need: (prev?.need || 0) + add, name: it.name, sku: it.sku, productId: it.productId });
      }
      for (const row of needByKey.values()) {
        const live = cart.liveSellable(row.sku, row.productId);
        if (row.need > live + 0.001) {
          throw new Error(`الصنف «${row.name}» غير متاح إلا ${live.toLocaleString("ar-EG")} — المطلوب ${row.need}`);
        }
      }
      assertSalesStockAvailable(stockLines, { holdSessionId: cart.holdSessionId });
    } catch (stockErr) {
      toast.error((stockErr as Error).message);
      return;
    }
    const surplus = Math.max(0, Math.round(cart.tenderedNum - cart.totals.total));
    if (surplus > 0.009 && !overpayChoice) {
      setOverpayAsk({ paid: cart.tenderedNum, due: cart.totals.total, andPrint });
      return;
    }
    const overpayCredit = overpayChoice === "wallet" ? surplus : 0;
    const changeGiven = overpayChoice === "wallet" ? 0 : surplus;
    const amountStr = formatMoney(cart.totals.total);
    const status =
      cart.paidTowardInvoice <= 0 ? "unpaid" : cart.paidTowardInvoice + 0.001 >= cart.totals.total ? "paid" : "partial";
    const signature = JSON.stringify({
      customerId: customer.id,
      items: stockLines,
      totals: cart.totals,
      paidTowardInvoice: cart.paidTowardInvoice,
      paymentMethod: cart.paymentMethod,
      overpayCredit,
    });
    const reuseId =
      pendingCheckout.current && pendingCheckout.current.signature === signature
        ? pendingCheckout.current.invoiceId
        : "";
    const newId =
      reuseId || `POS-${String(invoices.length + 1).padStart(3, "0")}-${Date.now().toString().slice(-4)}`;
    pendingCheckout.current = { invoiceId: newId, signature };
    const newInv: SalesInvoiceRow = {
      id: newId,
      customerId: customer.id,
      customer: customer.name,
      type: saleType,
      subtotal: cart.totals.subtotal,
      discount: cart.totals.discount,
      tax: 0,
      amount: amountStr,
      date: todayIso(),
      status,
      confirmed: true,
      items: cart.lines.length,
      salesperson: cashierName || "نقطة البيع",
      statement: cart.note || `فاتورة نقطة بيع ${newId}`,
      invoiceItems,
      paidAmount: cart.paidTowardInvoice,
      overpayAmount: overpayCredit,
      creditAmount: cart.creditAmount,
      discountPct: cart.totals.discountPct,
      channel: "pos",
      paymentMethod: cart.paymentMethod,
      tenderedAmount: cart.tenderedNum,
      changeAmount: changeGiven,
      branch,
      warehouse,
    };
    if (posDiscountNeedsApproval(cart.totals.discount, auth.isAdmin)) {
      const holdKey = `POSDISC-${newId}`;
      rekeySessionHolds(cart.holdSessionId, holdKey);
      submitPosDiscountRequest({
        invoice: newInv,
        items: stockLines,
        customer: { id: customer.id, name: customer.name },
        holdSessionId: holdKey,
        requestedBy: cashierName || "نقطة البيع",
        overpayCredit,
      });
      setOverpayAsk(null);
      cart.setHoldSessionId(newHoldSessionId());
      resetSale();
      toast.success("الخصم بانتظار موافقة الأدمن — الفاتورة مش هتتقبل غير بعد الموافقة");
      return;
    }
    let remaining = [] as { sku: string; productId?: string; remaining: number }[];
    setCheckoutBusy(true);
    try {
      const committed = await commitPosSaleAuthoritative({
        invoice: newInv,
        items: stockLines,
        customer: { id: customer.id, name: customer.name },
        idempotencyKey: getOrCreatePosIdempotencyKey(newInv.id),
      });
      remaining = committed.remaining;
      broadcastPosStockRemaining(remaining);
      if (committed.errors.length) {
        toast.error(committed.errors.join(" · "));
      }
      if (overpayCredit > 0) {
        createCustomerAdvanceJournal({
          customer: { id: customer.id, name: customer.name },
          amount: overpayCredit,
          payTo: cart.paymentMethod === "cash" ? "cash" : "bank",
          statement: `فائض نقطة بيع ${newInv.id}`,
        });
        adjustCustomerWallet(customer.id, overpayCredit);
        setCustomers(listSalesParties());
      }
    } catch (err) {
      const message = (err as Error).message || "فشل إتمام البيع";
      setInvoices(loadPosInvoiceRows());
      if (!isRetryableCheckoutError(message)) {
        pendingCheckout.current = null;
      }
      toast.error(message.replace(/^NETWORK_AMBIGUOUS:/, "تعذر تأكيد البيع — السلة محفوظة. أعد المحاولة. "));
      return;
    } finally {
      setCheckoutBusy(false);
    }
    clearPosIdempotencyKey(newInv.id);
    pendingCheckout.current = null;
    cart.applyRemaining(remaining);
    releaseSessionHolds(cart.holdSessionId);
    cart.setHoldSessionId(newHoldSessionId());
    setInvoices(loadPosInvoiceRows());
    cart.bumpStock();
    setOverpayAsk(null);
    toast.success(
      overpayCredit > 0
        ? `تمت العملية — ${overpayCredit.toLocaleString("ar-EG")} ج.م فائض أُضيف لرصيد العميل`
        : status === "paid"
          ? changeGiven > 0
            ? `تمت العملية — الباقي ${changeGiven.toLocaleString("ar-EG")} ج.م`
            : "تمت عملية نقطة البيع — مدفوعة ومسحوبة من المخزون"
          : "تمت عملية نقطة البيع — مسجّلة مع باقي آجل"
    );
    if (andPrint) printPosReceipt(newInv);
    setReviewInvoice(newInv);
    resetSale();
    cart.bumpStock();
    } finally {
      checkoutLock.current = false;
    }
  };

  const selectedCustomer = customers.find((c) => c.id === customerId);

  return (
    <ErpHydrationGate status={status} onRetry={retry} skeleton={<PosSkeleton />}>
    <div className="space-y-4 pb-8">
      <PageHeader
        title="نقطة البيع POS"
        subtitle="كاشير مباشر: بحث بالباركود، سلة، تحصيل نقدي أو بطاقة، وطباعة إيصال — تُسمّع وتُصرف من المخزون فوراً"
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="عمليات اليوم" value={todayRows.length.toLocaleString("ar-EG")} icon={ShoppingCart} iconColor="bg-primary/10 text-primary" onClick={() => navigate("/sales/pos/invoices")} />
        <StatCard title="مبيعات اليوم" value={`${Math.round(todayTotal).toLocaleString("ar-EG")} ج.م`} icon={Wallet} iconColor="bg-success/10 text-success" />
        <StatCard title="المحصّل اليوم" value={`${Math.round(todayCash).toLocaleString("ar-EG")} ج.م`} icon={Banknote} iconColor="bg-success/10 text-success" />
        <StatCard title="آجل اليوم" value={`${Math.round(todayCredit).toLocaleString("ar-EG")} ج.م`} change="عملاء نقاط البيع" changeType="neutral" icon={Users} iconColor="bg-primary/10 text-primary" onClick={() => navigate("/sales/pos/customers")} />
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-bold">عمليات اليوم</p>
            <Button variant="ghost" size="sm" type="button" onClick={() => navigate("/sales/pos/invoices")}>
              عرض الكل
            </Button>
          </div>
          {todayRows.length === 0 ? (
            <p className="text-xs text-muted-foreground">لا توجد عمليات اليوم بعد — تظهر هنا فور إتمام البيع.</p>
          ) : (
            <div className="max-h-40 space-y-1 overflow-auto text-xs">
              {todayRows.slice(0, 12).map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1">
                  <span className="truncate font-semibold">{r.customer}</span>
                  <span className="shrink-0">{Math.round(posInvoiceAmount(r)).toLocaleString("ar-EG")} ج.م</span>
                  <span className="shrink-0 text-muted-foreground">
                    {(Number(r.creditAmount) || 0) > 0 ? `آجل ${Math.round(Number(r.creditAmount)).toLocaleString("ar-EG")}` : "مدفوعة"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <PosSaleWorkspace
        cart={cart}
        branch={branch}
        onBranchChange={setBranch}
        warehouse={warehouse}
        onWarehouseChange={setWarehouse}
        saleType={saleType}
        onSaleTypeChange={setSaleType}
        saleTypes={saleTypes}
        branchOptions={branchOptions}
        warehouseOptions={warehouseOptions}
        customers={customers}
        customerId={customerId}
        onCustomerChange={setCustomerId}
        onQuickAddCustomer={() => setQuickOpen(true)}
        cashierName={cashierName}
        isAdmin={auth.isAdmin}
        autoFocusSearch
        showDiscountApprovalHint
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-12" onClick={() => void completeSale(false)} disabled={checkoutDisabled} loading={checkoutBusy}>
              {checkoutBusy ? "جاري الإتمام..." : "إتمام البيع"}
            </Button>
            <Button className="h-12" variant="secondary" onClick={() => void completeSale(true)} disabled={checkoutDisabled} loading={checkoutBusy}>
              <Printer className="ml-1 h-4 w-4" /> إتمام وطباعة
            </Button>
          </div>
        }
      />

      <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>عميل نقطة بيع سريع</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>الاسم</Label><Input value={quickCustomer.name} onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={quickCustomer.phone} onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={saveQuickCustomer}>حفظ واختيار</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <InvoiceReviewDialog
        invoice={
          reviewInvoice
            ? {
                id: reviewInvoice.id,
                customer: reviewInvoice.customer,
                customerId: reviewInvoice.customerId,
                paymentMethod: POS_PAYMENT_LABELS[reviewInvoice.paymentMethod || "cash"],
                type: reviewInvoice.type,
                date: reviewInvoice.date,
                status: reviewInvoice.status,
                salesperson: reviewInvoice.salesperson,
                amount: reviewInvoice.amount,
                subtotal: reviewInvoice.subtotal,
                discount: reviewInvoice.discount,
                paidAmount: reviewInvoice.paidAmount,
                creditAmount: reviewInvoice.creditAmount,
                statement: reviewInvoice.statement,
                invoiceItems: reviewInvoice.invoiceItems,
              }
            : null
        }
        open={!!reviewInvoice}
        onClose={() => setReviewInvoice(null)}
      />

      <OverpaymentDialog
        open={Boolean(overpayAsk)}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid ?? 0}
        due={overpayAsk?.due ?? 0}
        partyName={selectedCustomer?.name}
        partyKind="customer"
        onChoose={(choice) => {
          const andPrint = overpayAsk?.andPrint ?? false;
          setOverpayAsk(null);
          void completeSale(andPrint, choice);
        }}
      />
    </div>
    </ErpHydrationGate>
  );
}
