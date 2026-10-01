import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eye, Edit, Trash2, Pause, Ban, RotateCcw, FileInput, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { InvoiceLinesSection, getInvoiceTotalsFromLines } from "@/components/InvoiceLinesSection";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  type Customer,
} from "@/lib/customersStorage";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import type { InvoiceLine } from "@/hooks/useInvoiceSuggestions";
import {
  loadSalesInvoiceRows,
  saveSalesInvoiceRows,
  upsertSalesInvoiceDoc,
  nextSalesInvoiceId,
  type StoredInvoiceItem,
} from "@/lib/salesInvoicesStorage";
import { createSalesInvoiceJournal, upsertCustomerReceiptJournal, voidInvoiceWithRelatedPayments } from "@/lib/journalEntries";
import { creditPartyOverpay } from "@/lib/partyPayments";
import { InvoicePaymentDialog, type InvoicePaymentResult } from "@/components/finance/InvoicePaymentDialog";
import { applySalesInvoiceStock, assertSalesStockAvailable } from "@/lib/invoiceStockOps";
import { catalogPriceForSaleType, inventorySalePrice } from "@/lib/invoicePricing";
import { loadCatalog, DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { loadInventory, DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import {
  formatMoney,
  linesToStored,
  storedToLines,
  parseAmount,
} from "@/lib/invoiceFormUtils";

type QuoteStatus = "valid" | "postponed" | "voided" | "converted";
type ArchiveTab = "valid" | "postponed" | "voided";

type QuoteRow = {
  id: string;
  customerId?: string;
  customer: string;
  type: string;
  subtotal: number;
  discount: number;
  tax: number;
  amount: string;
  date: string;
  validUntil: string;
  validDays?: number;
  status: string;
  salesperson?: string;
  statement?: string;
  invoiceItems?: StoredInvoiceItem[];
  items: number;
  invoiceId?: string;
};

const EMPTY_QUOTES: QuoteRow[] = [];
const DURATION_PRESETS = [7, 15, 30, 60] as const;

const emptyForm = {
  customerId: "",
  customer: "",
  type: "جملة",
  amount: "",
  date: "",
  validDays: "15",
  validUntil: "",
  salesperson: "",
  statement: "",
};

function todayIso() {
  return new Date().toISOString().split("T")[0];
}

function addDays(dateIso: string, days: number) {
  const d = new Date(`${dateIso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return todayIso();
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0];
}

function daysBetween(from: string, to: string) {
  const a = new Date(`${from}T12:00:00`).getTime();
  const b = new Date(`${to}T12:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 15;
  return Math.max(1, Math.round((b - a) / 86400000));
}

function isExpired(validUntil: string) {
  return !!validUntil && validUntil < todayIso();
}

function normalizeStatus(status: string): QuoteStatus {
  if (status === "postponed") return "postponed";
  if (status === "voided" || status === "cancelled") return "voided";
  if (status === "converted") return "converted";
  return "valid";
}

function normalizeQuote(q: QuoteRow): QuoteRow {
  const status = normalizeStatus(String(q?.status || "valid"));
  const date = q?.date || todayIso();
  const validDays = q?.validDays || (q?.validUntil ? daysBetween(date, q.validUntil) : 15);
  const validUntil = q?.validUntil || addDays(date, validDays);
  return {
    ...q,
    id: q?.id || "Q-000",
    customer: q?.customer || "—",
    type: q?.type || "جملة",
    amount: q?.amount || "0",
    items: Number(q?.items) || q?.invoiceItems?.length || 0,
    status,
    date,
    validDays,
    validUntil,
  };
}

function displayStatus(row: QuoteRow) {
  const status = normalizeStatus(row.status);
  if (status === "valid" && isExpired(row.validUntil)) return "expired";
  return status;
}

function nextQuoteId(rows: QuoteRow[]) {
  let max = 0;
  for (const row of rows) {
    const m = /^Q-(\d+)$/i.exec(row.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `Q-${String(max + 1).padStart(3, "0")}`;
}

function repriceLines(lines: InvoiceLine[], saleType: string): InvoiceLine[] {
  const catalog = loadCatalog(DEFAULT_CATALOG);
  const inventory = loadInventory(DEFAULT_INVENTORY);
  return lines.map((l) => {
    const cat = catalog.find(
      (p) => p.id === l.sku || p.sku === l.sku || p.warehouseSku === l.sku || p.nameAr === l.name
    );
    if (cat) return { ...l, price: catalogPriceForSaleType(cat, saleType) };
    const inv = inventory.find((i) => i.id === l.sku || i.productCode === l.sku || i.name === l.name);
    if (inv) return { ...l, price: inventorySalePrice(inv) };
    return l;
  });
}

export default function QuotesPage() {
  const navigate = useNavigate();
  const [quotes, setQuotes] = usePersistentRows<QuoteRow>("erp_quotes_v1", EMPTY_QUOTES);
  const [tab, setTab] = useState<ArchiveTab>("valid");
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<QuoteRow | null>(null);
  const [reviewItem, setReviewItem] = useState<QuoteRow | null>(null);
  const [convertAsk, setConvertAsk] = useState<{
    quote: QuoteRow;
    total: number;
    customerName: string;
  } | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<QuoteRow | null>(null);
  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({ name: "", phone: "", category: "جملة" });

  useEffect(() => {
    setQuotes((prev) => {
      let changed = false;
      const next = prev.map((q) => {
        const n = normalizeQuote(q);
        if (
          n.status !== q.status ||
          n.validDays !== q.validDays ||
          n.validUntil !== q.validUntil ||
          n.date !== q.date
        ) {
          changed = true;
        }
        return n;
      });
      return changed ? next : prev;
    });
  }, [setQuotes]);

  const safeQuotes = useMemo(
    () => quotes.filter((q) => q && typeof q === "object" && !Array.isArray(q) && typeof (q as QuoteRow).id === "string"),
    [quotes],
  );

  const counts = useMemo(() => {
    const list = safeQuotes.map(normalizeQuote);
    return {
      valid: list.filter((q) => q.status === "valid" || q.status === "converted").length,
      postponed: list.filter((q) => q.status === "postponed").length,
      voided: list.filter((q) => q.status === "voided").length,
    };
  }, [safeQuotes]);

  const visibleQuotes = useMemo(() => {
    return safeQuotes.map(normalizeQuote).filter((q) => {
      if (tab === "valid") return q.status === "valid" || q.status === "converted";
      return q.status === tab;
    });
  }, [safeQuotes, tab]);

  const setQuoteStatus = (row: QuoteRow, status: QuoteStatus) => {
    setQuotes((prev) => prev.map((q) => (q.id === row.id ? { ...normalizeQuote(q), status } : q)));
    const labels: Record<QuoteStatus, string> = {
      valid: "تم إعادة العرض إلى السارية",
      postponed: "تم تأجيل عرض السعر",
      voided: "تم إلغاء عرض السعر",
      converted: "تم تحويل عرض السعر لفاتورة",
    };
    toast.success(labels[status]);
  };

  const openEdit = (row: QuoteRow) => {
    const q = normalizeQuote(row);
    setEditItem(q);
    setForm({
      customerId: q.customerId || "",
      customer: q.customer,
      type: q.type || "جملة",
      amount: String(q.subtotal || parseAmount(q.amount)),
      date: q.date,
      validDays: String(q.validDays || 15),
      validUntil: q.validUntil,
      salesperson: q.salesperson || "",
      statement: q.statement || "",
    });
    setLines(storedToLines(q.invoiceItems));
    setOpen(true);
  };

  const applyDuration = (date: string, daysRaw: string, customUntil?: string) => {
    if (daysRaw === "custom") {
      return { validDays: "custom", validUntil: customUntil || addDays(date || todayIso(), 15) };
    }
    const days = Number(daysRaw) || 15;
    return { validDays: String(days), validUntil: addDays(date || todayIso(), days) };
  };

  /** فحص العرض قبل عرض ديالوج الدفع — نفس الأخطاء القديمة بدون أي قيد */
  const convertToInvoice = (row: QuoteRow) => {
    const q = normalizeQuote(row);
    if (q.status === "converted" && q.invoiceId) {
      toast.error(`العرض محوّل مسبقاً إلى ${q.invoiceId}`);
      navigate(`/sales/invoices/${q.invoiceId}/edit`);
      return;
    }
    if (q.status === "voided") {
      toast.error("لا يمكن تحويل عرض ملغى — أعد تفعيله أولاً");
      return;
    }
    const customer = customers.find((c) => c.id === q.customerId) || customers.find((c) => c.name === q.customer);
    if (!customer) {
      toast.error("العميل غير موجود — عدّل العرض واختر العميل");
      return;
    }
    setConvertAsk({ quote: q, total: Math.max(0, q.subtotal - q.discount), customerName: customer.name });
  };

  const performConvert = (row: QuoteRow, payment: InvoicePaymentResult) => {
    const q = normalizeQuote(row);
    const customer = customers.find((c) => c.id === q.customerId) || customers.find((c) => c.name === q.customer);
    if (!customer) {
      toast.error("العميل غير موجود — عدّل العرض واختر العميل");
      return;
    }
    const invoiceItems = q.invoiceItems || [];
    const existing = loadSalesInvoiceRows();
    const newId = nextSalesInvoiceId(existing);
    const newInv = {
      id: newId,
      customerId: customer.id,
      customer: customer.name,
      type: q.type,
      subtotal: q.subtotal,
      discount: q.discount,
      tax: 0,
      amount: formatMoney(q.subtotal - q.discount),
      date: todayIso(),
      status:
        payment.paidAmount <= 0
          ? "unpaid"
          : payment.paidAmount + 0.001 >= q.subtotal - q.discount
            ? "paid"
            : "partial",
      confirmed: true,
      items: q.items || invoiceItems.length || 1,
      salesperson: q.salesperson || "غير محدد",
      statement: q.statement || `من عرض سعر ${q.id}`,
      invoiceItems,
      channel: "sales" as const,
      paidAmount: payment.paidAmount,
      overpayAmount: payment.overpay,
      creditAmount: Math.max(0, q.subtotal - q.discount - payment.paidAmount),
    };
    try {
      if (invoiceItems.length) assertSalesStockAvailable(invoiceItems);
      createSalesInvoiceJournal({
        invoiceId: newId,
        customer: { id: customer.id, name: customer.name },
        subtotal: q.subtotal,
        discount: q.discount,
        tax: 0,
        statement: newInv.statement,
      });
      if (payment.paidAmount > 0) {
        upsertCustomerReceiptJournal({
          customer: { id: customer.id, name: customer.name },
          amount: payment.paidAmount,
          payTo: payment.payTo,
          reference: `PAY-${newId}`,
          statement: `تحصيل فاتورة ${newId} من عرض ${q.id}`,
        });
      }
      if (payment.overpay > 0) {
        creditPartyOverpay({
          partyKind: "customer",
          party: { id: customer.id, name: customer.name },
          amount: payment.overpay,
          channel: payment.payTo,
          statement: `فائض تحصيل فاتورة ${newId}`,
        });
      }
      try {
        if (invoiceItems.length) {
          applySalesInvoiceStock({
            invoiceId: newId,
            items: invoiceItems.map((it) => ({
              sku: it.sku,
              name: it.name,
              qty: it.qty,
              side: it.side,
              sideKind: it.sideKind,
            })),
            note: customer.name,
            date: newInv.date,
          });
        }
      } catch (stockErr) {
        voidInvoiceWithRelatedPayments(newId, "sales");
        if (payment.overpay > 0) {
          creditPartyOverpay({
            partyKind: "customer",
            party: { id: customer.id, name: customer.name },
            amount: payment.overpay,
            channel: payment.payTo,
            reverse: true,
            statement: `تسوية فائض ${newId} بعد فشل الصرف`,
          });
        }
        throw stockErr;
      }
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    saveSalesInvoiceRows([newInv, ...existing]);
    upsertSalesInvoiceDoc(newInv);
    const converted: QuoteRow = { ...q, status: "converted", invoiceId: newId };
    setQuotes((prev) => prev.map((item) => (item.id === q.id ? converted : item)));
    setReviewItem(converted);
    setConvertAsk(null);
    toast.success(
      payment.overpay > 0
        ? `تم تحويل العرض إلى فاتورة ${newId} و ${payment.overpay.toLocaleString("ar-EG")} ج.م فائض لرصيد العميل`
        : `تم تحويل العرض إلى فاتورة ${newId}`
    );
  };

  const columns = [
    { key: "id", label: "رقم العرض" },
    { key: "customer", label: "العميل" },
    { key: "type", label: "نوع البيع" },
    { key: "items", label: "عدد الأصناف" },
    { key: "amount", label: "الإجمالي" },
    { key: "date", label: "التاريخ" },
    { key: "validUntil", label: "صالح حتى" },
    { key: "status", label: "الحالة", render: (_: string, row: QuoteRow) => <StatusBadge status={displayStatus(row)} /> },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: QuoteRow) => {
        const q = normalizeQuote(row);
        return (
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" title="عرض" onClick={(e) => { e.stopPropagation(); setReviewItem(q); }}>
              <Eye className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" title="تعديل" onClick={(e) => { e.stopPropagation(); openEdit(q); }}>
              <Edit className="h-4 w-4" />
            </Button>
            {q.status === "valid" && (
              <>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-warning" title="تأجيل" onClick={(e) => { e.stopPropagation(); setQuoteStatus(q, "postponed"); }}>
                  <Pause className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" title="إلغاء" onClick={(e) => { e.stopPropagation(); setQuoteStatus(q, "voided"); }}>
                  <Ban className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-success" title="تحويل لفاتورة" onClick={(e) => { e.stopPropagation(); convertToInvoice(q); }}>
                  <FileInput className="h-4 w-4" />
                </Button>
              </>
            )}
            {(q.status === "postponed" || q.status === "voided") && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-success" title="إعادة تفعيل" onClick={(e) => { e.stopPropagation(); setQuoteStatus(q, "valid"); }}>
                <RotateCcw className="h-4 w-4" />
              </Button>
            )}
            {q.status === "postponed" && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" title="إلغاء" onClick={(e) => { e.stopPropagation(); setQuoteStatus(q, "voided"); }}>
                <Ban className="h-4 w-4" />
              </Button>
            )}
            {q.status === "voided" && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-warning" title="تأجيل" onClick={(e) => { e.stopPropagation(); setQuoteStatus(q, "postponed"); }}>
                <Pause className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" title="حذف" onClick={(e) => { e.stopPropagation(); setDeleteItem(q); setDeleteOpen(true); }}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        );
      },
    },
  ];

  const handleSave = () => {
    const customer = customers.find((c) => c.id === form.customerId);
    if (!customer) { toast.error("اختر العميل"); return; }
    const fromLines = lines.length > 0;
    const { subtotal, discount, tax, total } = getInvoiceTotalsFromLines(lines, form.amount);
    if (!subtotal) { toast.error("أضف أصنافاً أو أدخل مبلغ العرض"); return; }
    const date = form.date || todayIso();
    const days = form.validDays === "custom" ? daysBetween(date, form.validUntil || addDays(date, 15)) : Number(form.validDays) || 15;
    const validUntil = form.validUntil || addDays(date, days);
    const payload: QuoteRow = {
      id: editItem?.id || nextQuoteId(quotes),
      customerId: customer.id,
      customer: customer.name,
      type: form.type,
      subtotal,
      discount,
      tax,
      amount: `${formatMoney(total)} ج.م`,
      date,
      validUntil,
      validDays: days,
      status: editItem ? normalizeStatus(editItem.status) : "valid",
      salesperson: form.salesperson,
      statement: form.statement,
      invoiceItems: fromLines ? linesToStored(lines) : undefined,
      items: fromLines ? lines.length : 1,
      invoiceId: editItem?.invoiceId,
    };
    if (editItem) {
      setQuotes(quotes.map((q) => (q.id === editItem.id ? payload : q)));
      toast.success("تم تعديل عرض السعر");
    } else {
      setQuotes([payload, ...quotes]);
      toast.success("تم إضافة عرض السعر");
    }
    setOpen(false);
    setEditItem(null);
    setLines([]);
    setForm({ ...emptyForm });
  };

  const refreshPrices = (row: QuoteRow) => {
    const nextLines = repriceLines(storedToLines(row.invoiceItems), row.type || "جملة");
    const { subtotal, discount, tax, total } = getInvoiceTotalsFromLines(nextLines, String(row.subtotal || parseAmount(row.amount)));
    const updated: QuoteRow = {
      ...normalizeQuote(row),
      invoiceItems: nextLines.length ? linesToStored(nextLines) : row.invoiceItems,
      items: nextLines.length || row.items,
      subtotal,
      discount,
      tax,
      amount: `${formatMoney(total)} ج.م`,
    };
    setQuotes((prev) => prev.map((q) => (q.id === row.id ? updated : q)));
    setReviewItem(updated);
    setLines(nextLines);
    toast.success("تم تحديث الأسعار من الكتالوج");
  };

  const openAdd = () => {
    const date = todayIso();
    setEditItem(null);
    setForm({ ...emptyForm, date, validDays: "15", validUntil: addDays(date, 15) });
    setLines([]);
    setOpen(true);
  };

  const saveQuickCustomer = () => {
    if (!quickCustomer.name.trim() || !quickCustomer.phone.trim()) {
      toast.error("أدخل اسم العميل والهاتف");
      return;
    }
    const newCustomer: Customer = {
      id: nextCustomerId(customers),
      name: quickCustomer.name.trim(),
      type: "B2C",
      category: quickCustomer.category,
      phone: quickCustomer.phone.trim(),
      balance: "0",
      openingBalance: "0",
      status: "active",
      salesperson: form.salesperson || "غير محدد",
    };
    const next = [newCustomer, ...customers];
    setCustomers(next);
    saveCustomers(next);
    setForm((f) => ({ ...f, customerId: newCustomer.id, customer: newCustomer.name }));
    setQuickCustomer({ name: "", phone: "", category: "جملة" });
    setQuickCustomerOpen(false);
    toast.success("تمت إضافة العميل");
  };

  const review = reviewItem ? normalizeQuote(reviewItem) : null;
  const expiredReview = !!review && review.status === "valid" && isExpired(review.validUntil);

  return (
    <div className="space-y-6">
      <PageHeader
        title="عروض الأسعار"
        subtitle="عرض سعر بمدة صلاحية — يمكن تحويله لفاتورة أو تأجيله أو إلغاؤه دون تسميع حساب العميل"
        actionLabel="عرض سعر جديد"
        onAction={openAdd}
        onPrint={() => printTable({ title: "عروض الأسعار", columns, data: visibleQuotes })}
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as ArchiveTab)}>
        <TabsList className="grid w-full max-w-xl grid-cols-3">
          <TabsTrigger value="valid">سارية ({counts.valid})</TabsTrigger>
          <TabsTrigger value="postponed">مؤجلة ({counts.postponed})</TabsTrigger>
          <TabsTrigger value="voided">ملغية ({counts.voided})</TabsTrigger>
        </TabsList>
      </Tabs>

      <DataTable
        columns={columns}
        data={visibleQuotes}
        exportTitle={`عروض الأسعار — ${tab === "valid" ? "سارية" : tab === "postponed" ? "مؤجلة" : "ملغية"}`}
        emptyMessage={tab === "valid" ? "لا توجد عروض سارية" : tab === "postponed" ? "لا توجد عروض مؤجلة" : "لا توجد عروض ملغية"}
        onRowClick={(row) => setReviewItem(row)}
      />

      <Dialog open={!!review} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>تفاصيل عرض السعر - {review?.id}</DialogTitle>
            <DialogDescription>بيانات العرض والأصناف وإجراءات التحويل أو الإلغاء</DialogDescription>
          </DialogHeader>
          {review && (
            <div className="space-y-3 py-4">
              {expiredReview && (
                <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                  انتهت مدة العرض في {review.validUntil}. يمكن تحديث الأسعار من الكتالوج ثم التعديل أو التحويل لفاتورة.
                  <Button size="sm" variant="outline" className="mt-2 gap-2" onClick={() => refreshPrices(review)}>
                    <RefreshCw className="h-4 w-4" />
                    تحديث الأسعار من الكتالوج
                  </Button>
                </div>
              )}
              {[
                { label: "رقم العرض", value: review.id },
                { label: "العميل", value: review.customer },
                { label: "نوع البيع", value: review.type },
                { label: "الإجمالي", value: review.amount },
                { label: "التاريخ", value: review.date },
                { label: "المدة (أيام)", value: String(review.validDays || daysBetween(review.date, review.validUntil)) },
                { label: "صالح حتى", value: review.validUntil },
                { label: "رقم الفاتورة", value: review.invoiceId || "—" },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span className="text-sm font-medium">{value}</span>
                </div>
              ))}
              {review.invoiceItems?.length ? (
                <div className="pt-2">
                  <p className="text-sm font-medium mb-2">الأصناف</p>
                  <div className="space-y-1 text-sm">
                    {review.invoiceItems.map((it, i) => (
                      <div key={i} className="flex justify-between border-b border-border/30 py-1">
                        <span>{it.name} × {it.qty} {it.unit}</span>
                        <span>{it.total} ج.م</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="flex justify-between items-center py-2">
                <span className="text-sm text-muted-foreground">الحالة</span>
                <StatusBadge status={displayStatus(review)} />
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button variant="outline" onClick={() => openEdit(review)}>تعديل</Button>
                {review.status === "valid" && (
                  <>
                    <Button variant="outline" onClick={() => convertToInvoice(review)}>تحويل لفاتورة</Button>
                    <Button variant="outline" onClick={() => setQuoteStatus(review, "postponed")}>تأجيل</Button>
                    <Button variant="destructive" onClick={() => setQuoteStatus(review, "voided")}>إلغاء</Button>
                  </>
                )}
                {review.status === "postponed" && (
                  <>
                    <Button variant="outline" onClick={() => setQuoteStatus(review, "valid")}>إعادة تفعيل</Button>
                    <Button variant="outline" onClick={() => convertToInvoice(review)}>تحويل لفاتورة</Button>
                    <Button variant="destructive" onClick={() => setQuoteStatus(review, "voided")}>إلغاء</Button>
                  </>
                )}
                {review.status === "voided" && (
                  <>
                    <Button variant="outline" onClick={() => setQuoteStatus(review, "valid")}>إعادة تفعيل</Button>
                    <Button variant="outline" onClick={() => setQuoteStatus(review, "postponed")}>نقل للمؤجلة</Button>
                  </>
                )}
                {review.invoiceId && (
                  <Button variant="outline" onClick={() => navigate(`/sales/invoices/${review.invoiceId}/edit`)}>
                    فتح الفاتورة
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setEditItem(null); setLines([]); } }}>
        <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem ? "تعديل عرض السعر" : "عرض سعر جديد"}</DialogTitle>
            <DialogDescription>اختر العميل والأصناف ومدة صلاحية العرض</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>العميل</Label>
                <SearchableSelect
                  value={form.customerId}
                  onChange={(v) => {
                    const c = customers.find((x) => x.id === v);
                    setForm({ ...form, customerId: v, customer: c?.name || "" });
                  }}
                  options={customers.map((c) => ({
                    value: c.id,
                    label: c.name,
                    hint: c.phone || "",
                  }))}
                  placeholder="اختر العميل"
                  emptyText="لا يوجد عميل"
                  onQuickAdd={() => setQuickCustomerOpen(true)}
                  quickAddLabel="إضافة عميل"
                />
              </div>
              <div>
                <Label>نوع البيع</Label>
                <Select value={form.type} onValueChange={(v) => { setForm({ ...form, type: v }); if (lines.length) setLines(repriceLines(lines, v)); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="جملة">جملة</SelectItem>
                    <SelectItem value="نصف جملة">نصف جملة</SelectItem>
                    <SelectItem value="جملة الجملة">جملة الجملة</SelectItem>
                    <SelectItem value="قطاعي">قطاعي</SelectItem>
                    <SelectItem value="ورش">الورش</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <Label>البائع</Label>
                <Input value={form.salesperson} onChange={(e) => setForm({ ...form, salesperson: e.target.value })} />
              </div>
              <div>
                <Label>تاريخ العرض</Label>
                <Input
                  type="date"
                  value={form.date}
                  onChange={(e) => {
                    const date = e.target.value;
                    const next = applyDuration(date, form.validDays, form.validUntil);
                    setForm({ ...form, date, ...next });
                  }}
                />
              </div>
              <div>
                <Label>مدة الصلاحية</Label>
                <Select
                  value={form.validDays}
                  onValueChange={(v) => {
                    const next = applyDuration(form.date || todayIso(), v, form.validUntil);
                    setForm({ ...form, ...next });
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DURATION_PRESETS.map((d) => (
                      <SelectItem key={d} value={String(d)}>{d} يوماً</SelectItem>
                    ))}
                    <SelectItem value="custom">تاريخ محدد</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>صالح حتى</Label>
                <Input
                  type="date"
                  value={form.validUntil}
                  onChange={(e) => setForm({
                    ...form,
                    validUntil: e.target.value,
                    validDays: "custom",
                  })}
                />
              </div>
            </div>
            {editItem && normalizeStatus(editItem.status) === "valid" && isExpired(form.validUntil) && (
              <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm flex flex-wrap items-center justify-between gap-2">
                <span>انتهت مدة العرض — حدّث الأسعار من الكتالوج قبل الحفظ إن تغيّرت.</span>
                <Button size="sm" variant="outline" className="gap-2" onClick={() => setLines(repriceLines(lines, form.type))}>
                  <RefreshCw className="h-4 w-4" />
                  تحديث الأسعار
                </Button>
              </div>
            )}
            <InvoiceLinesSection
              saleType={form.type}
              lines={lines}
              onLinesChange={setLines}
              fallbackAmount={form.amount}
              onFallbackAmountChange={(v) => setForm({ ...form, amount: v })}
              customerId={form.customerId}
              customerName={form.customer}
            />
            <div><Label>بيان</Label><Input value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة العرض"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>إضافة عميل</DialogTitle>
            <DialogDescription>عميل سريع لربط عرض السعر</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>الاسم</Label><Input value={quickCustomer.name} onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={quickCustomer.phone} onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={saveQuickCustomer}>حفظ</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setQuotes(quotes.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />

      <InvoicePaymentDialog
        open={Boolean(convertAsk)}
        onOpenChange={(v) => { if (!v) setConvertAsk(null); }}
        total={convertAsk?.total ?? 0}
        partyName={convertAsk?.customerName}
        title="تحويل عرض السعر إلى فاتورة"
        confirmLabel="تحويل وتسجيل الدفع"
        onConfirm={(payment) => {
          if (!convertAsk) return;
          performConvert(convertAsk.quote, payment);
        }}
      />
    </div>
  );
}
