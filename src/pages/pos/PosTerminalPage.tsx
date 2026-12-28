import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Banknote, CreditCard, Landmark, Minus, Plus, Printer, Search, ShoppingCart, Trash2, Users, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InvoiceReviewDialog } from "@/components/InvoiceReviewDialog";
import { findBelowCostLines, getInvoiceTotalsFromLines, minAllowedPrice } from "@/components/InvoiceLinesSection";
import { useInvoiceSuggestions, type InvoiceLine, type InvoiceSuggestion } from "@/hooks/useInvoiceSuggestions";
import { useAuth } from "@/hooks/useAuth";
import { resolveCurrentUserDisplayName } from "@/lib/currentUserDisplay";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { activeSalesGroupNames, uniqueSaleTypeNames } from "@/lib/salesGroupsStorage";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  adjustCustomerWallet,
  type Customer,
} from "@/lib/customersStorage";
import { listSalesParties, findSalesParty } from "@/lib/partyOptions";
import { getJournalEntries, createCustomerAdvanceJournal } from "@/lib/journalEntries";
import { commitPosSale } from "@/lib/posSaleCommit";
import {
  posDiscountNeedsApproval,
  submitPosDiscountRequest,
} from "@/lib/posDiscountRequestsStorage";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { type OverpaymentChoice } from "@/lib/overpaymentDecision";
import { assertSalesStockAvailable } from "@/lib/invoiceStockOps";
import { STOCK_UPDATED_EVENT } from "@/lib/stockMovementsStorage";
import { hydratePosLiveQty, patchPosLiveQty, posStockKey, readPosLiveQty } from "@/lib/posLiveStock";
import { CATALOG_UPDATED_EVENT } from "@/lib/productCatalogStorage";
import {
  newHoldSessionId,
  upsertLineHold,
  releaseLineHold,
  releaseSessionHolds,
  rekeySessionHolds,
} from "@/lib/salesHoldStorage";
import { formatMoney, lineId, linesToStored } from "@/lib/invoiceFormUtils";
import { resolveProductWarehouseName } from "@/lib/productWarehouse";
import {
  POS_PAYMENT_LABELS,
  POS_WALK_IN_ID,
  POS_INVOICES_UPDATED_EVENT,
  ensurePosWalkInCustomer,
  loadPosInvoiceRows,
  posInvoiceAmount,
  type PosPaymentMethod,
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
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>("cash");
  const [tendered, setTendered] = useState("");
  const [note, setNote] = useState("");
  const [holdSessionId, setHoldSessionId] = useState(() => newHoldSessionId());
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({ name: "", phone: "" });
  const [reviewInvoice, setReviewInvoice] = useState<SalesInvoiceRow | null>(null);
  const [overpayAsk, setOverpayAsk] = useState<{ paid: number; due: number; andPrint: boolean } | null>(null);
  const [stockTick, setStockTick] = useState(0);
  const [liveQtyBySku, setLiveQtyBySku] = useState<Record<string, number>>({});

  const suggestions = useInvoiceSuggestions(search, saleType, undefined, {
    browseAll: true,
    limit: 72,
  });

  const totals = useMemo(
    () => getInvoiceTotalsFromLines(lines, "", undefined, discountAmount),
    [lines, discountAmount]
  );

  const stockKey = (sku?: string, productId?: string) => posStockKey(sku, productId);

  const liveSellable = (sku?: string, productId?: string) =>
    readPosLiveQty(liveQtyBySku, sku, productId, holdSessionId);

  /** الكمية المحجوزة في سلتنا الحالية — الزوج يستهلك قطعتين */
  const cartQtyBySku = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      const key = stockKey(l.sku, l.productId);
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + (l.side === "pair" ? l.qty * 2 : l.qty));
    }
    return map;
  }, [lines]);

  const sellableFor = (sku?: string, productId?: string) => liveSellable(sku, productId);
  const remainingFor = (sku?: string, productId?: string) => {
    const key = stockKey(sku, productId);
    return key ? Math.max(0, sellableFor(sku, productId) - (cartQtyBySku.get(key) || 0)) : 0;
  };

  const confirmBlocked = useMemo(() => {
    if (!lines.length) return true;
    const needByKey = new Map<string, { need: number; sku?: string; productId?: string }>();
    for (const l of lines) {
      const key = stockKey(l.sku, l.productId);
      if (!key) return true;
      const prev = needByKey.get(key);
      needByKey.set(key, {
        need: (prev?.need || 0) + (l.side === "pair" ? l.qty * 2 : l.qty),
        sku: l.sku,
        productId: l.productId,
      });
    }
    for (const row of needByKey.values()) {
      if (row.need > liveSellable(row.sku, row.productId) + 0.001) return true;
    }
    return false;
  }, [lines, liveQtyBySku, holdSessionId]);

  const paidDefault = totals.total;
  const tenderedNum = tendered === "" ? paidDefault : Math.max(0, Number(tendered) || 0);
  const changeAmount = Math.max(0, Math.round(tenderedNum - totals.total));
  const paidTowardInvoice = Math.min(tenderedNum, totals.total);
  const creditAmount = Math.max(0, totals.total - paidTowardInvoice);

  const todayRows = invoices.filter((r) => String(r.date || "").slice(0, 10) === todayIso());
  const todayTotal = todayRows.reduce((s, r) => s + posInvoiceAmount(r), 0);
  const todayCash = todayRows.reduce((s, r) => s + (Number(r.paidAmount) || 0), 0);
  const todayCredit = todayRows.reduce(
    (s, r) => s + (Number(r.creditAmount) || Math.max(0, posInvoiceAmount(r) - (Number(r.paidAmount) || 0))),
    0,
  );
  useEffect(() => {
    const refresh = () => setInvoices(loadPosInvoiceRows());
    const bumpStock = () => setStockTick((t) => t + 1);
    window.addEventListener(POS_INVOICES_UPDATED_EVENT, refresh);
    window.addEventListener(STOCK_UPDATED_EVENT, bumpStock);
    window.addEventListener(CATALOG_UPDATED_EVENT, bumpStock);
    return () => {
      window.removeEventListener(POS_INVOICES_UPDATED_EVENT, refresh);
      window.removeEventListener(STOCK_UPDATED_EVENT, bumpStock);
      window.removeEventListener(CATALOG_UPDATED_EVENT, bumpStock);
    };
  }, []);

  useEffect(() => {
    const keys = [
      ...suggestions.map((s) => ({ sku: s.line.sku, productId: s.line.productId })),
      ...lines.map((l) => ({ sku: l.sku, productId: l.productId })),
    ];
    setLiveQtyBySku((prev) => hydratePosLiveQty(prev, keys, holdSessionId));
  }, [suggestions, lines, holdSessionId, stockTick]);

  useEffect(() => {
    return () => releaseSessionHolds(holdSessionId);
  }, [holdSessionId]);

  const reserve = (line: InvoiceLine) => {
    if (!line.sku) return;
    upsertLineHold({
      sessionId: holdSessionId,
      lineId: line.id,
      sku: line.sku,
      productName: line.name,
      qty: line.side === "pair" ? line.qty * 2 : line.qty,
    });
  };

  const addSuggestion = (s: InvoiceSuggestion) => {
    if (!s.line.sku) {
      toast.error(`«${s.line.name}» غير مربوط بصنف في المخزون`);
      return;
    }
    const key = stockKey(s.line.sku, s.line.productId);
    const remaining = Math.max(0, liveSellable(s.line.sku, s.line.productId) - (key ? cartQtyBySku.get(key) || 0 : 0));
    const need = s.line.side === "pair" ? 2 : 1;
    if (remaining < need) {
      toast.error(`لا يوجد مخزون متاح لـ «${s.line.name}»`);
      return;
    }
    const incoming = {
      ...s.line,
      id: lineId(),
      qty: 1,
      branch,
      warehouse:
        s.line.warehouse ||
        resolveProductWarehouseName({ sku: s.line.sku, productId: s.line.productId }) ||
        warehouse,
    };
    const minP = minAllowedPrice(incoming);
    if (minP > 0 && incoming.price < minP - 0.001) {
      toast.error(`السعر أقل من سعر الشراء (${minP.toLocaleString("ar-EG")} ج.م)`);
      return;
    }
    setLines((prev) => {
      const existing = prev.find(
        (l) => l.sku && incoming.sku && l.sku === incoming.sku && l.unit === incoming.unit && !l.serial
      );
      if (existing) {
        const next = { ...existing, qty: existing.qty + 1 };
        try {
          reserve(next);
        } catch (err) {
          toast.error((err as Error).message);
          return prev;
        }
        return prev.map((l) => (l.id === existing.id ? next : l));
      }
      try {
        reserve(incoming);
      } catch (err) {
        toast.error((err as Error).message);
        return prev;
      }
      return [...prev, incoming];
    });
    setSearch("");
    searchRef.current?.focus();
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = suggestions.find(
      (s) =>
        s.line.sku?.toLowerCase() === q ||
        s.line.productId?.toLowerCase() === q ||
        s.line.supplierCode?.toLowerCase() === q
    );
    const pick = exact || suggestions[0];
    if (!pick) {
      toast.error("لا يوجد منتج مطابق");
      return;
    }
    addSuggestion(pick);
  };

  const patchQty = (id: string, qty: number) => {
    const nextQty = Math.max(1, qty);
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        if (l.sku) {
          const lineKey = stockKey(l.sku, l.productId);
          const others = prev.reduce((sum, row) => {
            if (stockKey(row.sku, row.productId) !== lineKey || row.id === l.id) return sum;
            return sum + (row.side === "pair" ? row.qty * 2 : row.qty);
          }, 0);
          const perUnit = l.side === "pair" ? 2 : 1;
          const limit = Math.max(0, Math.floor((liveSellable(l.sku, l.productId) - others) / perUnit));
          if (nextQty > limit) {
            toast.error(`الكمية المتاحة من «${l.name}» ${limit.toLocaleString("ar-EG")} فقط`);
            return l;
          }
        }
        const next = { ...l, qty: nextQty };
        try {
          reserve(next);
        } catch (err) {
          toast.error((err as Error).message);
          return l;
        }
        return next;
      })
    );
  };

  const removeLine = (id: string) => {
    releaseLineHold(holdSessionId, id);
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const resetCart = () => {
    releaseSessionHolds(holdSessionId);
    setHoldSessionId(newHoldSessionId());
    setLines([]);
    setDiscountAmount(0);
    setTendered("");
    setNote("");
    setPaymentMethod("cash");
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

  const completeSale = (andPrint = false, overpayChoice?: OverpaymentChoice) => {
    if (!lines.length) {
      toast.error("أضف أصنافاً إلى السلة");
      return;
    }
    const customer = findSalesParty(customerId) || customers.find((c) => c.id === customerId);
    if (!customer) {
      toast.error("اختر العميل");
      return;
    }
    const below = findBelowCostLines(lines);
    if (below.length) {
      toast.error(`سعر أقل من الشراء في «${below.map((l) => l.name).join("، ")}»`);
      return;
    }
    const invoiceItems = linesToStored(lines);
    const stockLines = lines.map((it) => ({
      sku: it.sku,
      productId: it.productId,
      name: it.name,
      qty: it.qty,
      side: it.side,
      sideKind: it.sideKind,
    }));
    // الفحص قبل أي قيد — قبل كده كان القيد بيتعمل ثم يتلغى لما الصرف يفشل
    try {
      const needByKey = new Map<string, { need: number; name: string; sku?: string; productId?: string }>();
      for (const it of stockLines) {
        const key = stockKey(it.sku, it.productId);
        if (!key) {
          throw new Error(`الصنف «${it.name}» غير مربوط بكود مخزون ولا يمكن إتمام البيع`);
        }
        const add = it.side === "pair" ? it.qty * 2 : it.qty;
        const prev = needByKey.get(key);
        needByKey.set(key, { need: (prev?.need || 0) + add, name: it.name, sku: it.sku, productId: it.productId });
      }
      for (const row of needByKey.values()) {
        const live = liveSellable(row.sku, row.productId);
        if (row.need > live + 0.001) {
          throw new Error(`الصنف «${row.name}» غير متاح إلا ${live.toLocaleString("ar-EG")} — المطلوب ${row.need}`);
        }
      }
      assertSalesStockAvailable(stockLines, { holdSessionId });
    } catch (stockErr) {
      toast.error((stockErr as Error).message);
      return;
    }
    // أي زيادة عن الإجمالي — كاش أو بطاقة — لازم اختيار: محفظة أو مبلغ الفاتورة فقط
    const surplus = Math.max(0, Math.round(tenderedNum - totals.total));
    if (surplus > 0.009 && !overpayChoice) {
      setOverpayAsk({ paid: tenderedNum, due: totals.total, andPrint });
      return;
    }
    const overpayCredit = overpayChoice === "wallet" ? surplus : 0;
    const changeGiven = overpayChoice === "wallet" ? 0 : surplus;
    const amountStr = formatMoney(totals.total);
    const status =
      paidTowardInvoice <= 0 ? "unpaid" : paidTowardInvoice + 0.001 >= totals.total ? "paid" : "partial";
    const newId = `POS-${String(invoices.length + 1).padStart(3, "0")}-${Date.now().toString().slice(-4)}`;
    const newInv: SalesInvoiceRow = {
      id: newId,
      customerId: customer.id,
      customer: customer.name,
      type: saleType,
      subtotal: totals.subtotal,
      discount: totals.discount,
      tax: 0,
      amount: amountStr,
      date: todayIso(),
      status,
      confirmed: true,
      items: lines.length,
      salesperson: cashierName || "نقطة البيع",
      statement: note || `فاتورة نقطة بيع ${newId}`,
      invoiceItems,
      paidAmount: paidTowardInvoice,
      overpayAmount: overpayCredit,
      creditAmount,
      discountPct: totals.discountPct,
      channel: "pos",
      paymentMethod,
      tenderedAmount: tenderedNum,
      changeAmount: changeGiven,
      branch,
      warehouse,
    };
    if (posDiscountNeedsApproval(totals.discount, auth.isAdmin)) {
      const holdKey = `POSDISC-${newId}`;
      rekeySessionHolds(holdSessionId, holdKey);
      submitPosDiscountRequest({
        invoice: newInv,
        items: stockLines,
        customer: { id: customer.id, name: customer.name },
        holdSessionId: holdKey,
        requestedBy: cashierName || "نقطة البيع",
        overpayCredit,
      });
      setOverpayAsk(null);
      setHoldSessionId(newHoldSessionId());
      setLines([]);
      setDiscountAmount(0);
      setTendered("");
      setNote("");
      setPaymentMethod("cash");
      setCustomerId(POS_WALK_IN_ID);
      toast.success("الخصم بانتظار موافقة الأدمن — الفاتورة مش هتتقبل غير بعد الموافقة");
      return;
    }
    let remaining = [] as { sku: string; productId?: string; remaining: number }[];
    try {
      const committed = commitPosSale({
        invoice: newInv,
        items: stockLines,
        customer: { id: customer.id, name: customer.name },
      });
      remaining = committed.remaining;
      if (committed.errors.length) {
        toast.error(committed.errors.join(" · "));
      }
      if (overpayCredit > 0) {
        createCustomerAdvanceJournal({
          customer: { id: customer.id, name: customer.name },
          amount: overpayCredit,
          payTo: paymentMethod === "cash" ? "cash" : "bank",
          statement: `فائض نقطة بيع ${newInv.id}`,
        });
        adjustCustomerWallet(customer.id, overpayCredit);
        setCustomers(listSalesParties());
      }
    } catch (err) {
      setInvoices(loadPosInvoiceRows());
      toast.error((err as Error).message);
      return;
    }
    setLiveQtyBySku((prev) => patchPosLiveQty(prev, remaining));
    releaseSessionHolds(holdSessionId);
    setHoldSessionId(newHoldSessionId());
    setInvoices(loadPosInvoiceRows());
    setStockTick((t) => t + 1);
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
    resetCart();
    setStockTick((t) => t + 1);
  };

  const selectedCustomer = customers.find((c) => c.id === customerId);

  return (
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

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Label>فرع النشاط</Label>
            <Select value={branch || "__none"} onValueChange={(v) => setBranch(v === "__none" ? "" : v)}>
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
            <Select value={warehouse || "__none"} onValueChange={(v) => setWarehouse(v === "__none" ? "" : v)}>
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
            <Select value={saleType} onValueChange={setSaleType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {uniqueSaleTypeNames(saleTypes).map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>الكاشير</Label>
            <Input value={cashierName || "نقطة البيع"} readOnly />
          </div>
          <div>
            <Label>العميل</Label>
            <div className="flex gap-2">
              <Select value={customerId} onValueChange={setCustomerId}>
                <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}{c.id === POS_WALK_IN_ID ? " (نقدي)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" onClick={() => setQuickOpen(true)}>جديد</Button>
            </div>
          </div>
        </CardContent>
      </Card>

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
                autoFocus
              />
            </div>
            <div className="grid max-h-[62vh] grid-cols-2 gap-2 overflow-auto sm:grid-cols-3 lg:grid-cols-4">
              {suggestions.map((s) => {
                const remaining = remainingFor(s.line.sku, s.line.productId);
                const soldOut = Boolean(s.line.sku) && remaining <= 0;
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
                {!auth.isAdmin ? (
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
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <RadioGroupItem value="cash" id="pay-cash" /><Banknote className="h-4 w-4" /> نقدي
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <RadioGroupItem value="card" id="pay-card" /><CreditCard className="h-4 w-4" /> بطاقة
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <RadioGroupItem value="bank" id="pay-bank" /><Landmark className="h-4 w-4" /> تحويل
                  </label>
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
              <div className="grid grid-cols-2 gap-2">
                <Button className="h-12" onClick={() => completeSale(false)} disabled={confirmBlocked}>
                  إتمام البيع
                </Button>
                <Button className="h-12" variant="secondary" onClick={() => completeSale(true)} disabled={confirmBlocked}>
                  <Printer className="ml-1 h-4 w-4" /> إتمام وطباعة
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                العميل الحالي: {selectedCustomer?.name || "—"} · {selectedCustomer?.phone || ""}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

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
          completeSale(andPrint, choice);
        }}
      />
    </div>
  );
}
