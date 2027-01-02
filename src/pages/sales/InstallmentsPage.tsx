import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CreditCard, DollarSign, Clock, AlertTriangle, Eye, Edit, Trash2 , Printer, Wallet } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  adjustCustomerWallet,
  type Customer,
} from "@/lib/customersStorage";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { createCustomerAdvanceJournal, createCustomerReceiptJournal, createSalesInvoiceJournal } from "@/lib/journalEntries";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { needsOverpaymentDecision, splitPayment, type OverpaymentChoice } from "@/lib/overpaymentDecision";

const initialInstallments: Array<{
  id: string;
  invoiceId: string;
  customerId?: string;
  customer: string;
  product: string;
  totalAmount: number;
  downPayment: number;
  remaining: number;
  installmentCount: number;
  monthlyAmount: number;
  interestRate: number;
  paidCount: number;
  startDate: string;
  nextDue: string;
  status: string;
}> = [];

export default function InstallmentsPage() {
  const [items, setItems] = usePersistentRows("erp_installments_v1", initialInstallments);
  const [viewItem, setViewItem] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [form, setForm] = useState({
    customerId: "",
    customer: "",
    product: "",
    totalAmount: "",
    downPayment: "",
    installmentCount: "12",
    interestRate: "0",
    invoiceId: "",
    startDate: new Date().toISOString().split("T")[0],
  });
  const [customers, setCustomers] = usePersistentRows<Customer>("erp_customers_v1", []);
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({ name: "", phone: "", category: "جملة" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);
  const [overpayAsk, setOverpayAsk] = useState<{ paid: number; due: number } | null>(null);

  const columns = [
    { key: "id", label: "رقم القسط" },
    { key: "customer", label: "العميل" },
    { key: "startDate", label: "التاريخ" },
    { key: "product", label: "المنتج" },
    { key: "totalAmount", label: "الإجمالي", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "monthlyAmount", label: "القسط الشهري", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "paidCount", label: "المسدد", render: (v: number, r: any) => `${v}/${r.installmentCount}` },
    { key: "nextDue", label: "الاستحقاق التالي", render: (v: string) => v || "—" },
    { key: "status", label: "الحالة", render: (v: string) => <Badge variant={v === "active" ? "default" : v === "completed" ? "secondary" : "destructive"}>{v === "active" ? "نشط" : v === "completed" ? "مكتمل" : "متأخر"}</Badge> },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
    )}
  ];

  const handleSave = async (overpayChoice?: OverpaymentChoice) => {
    const customer = customers.find((c) => c.id === form.customerId);
    if (!customer) { toast.error("اختر العميل من القائمة"); return; }
    const totalAmount = Number(form.totalAmount) || 0;
    const downPaymentRaw = Number(form.downPayment) || 0;
    if (needsOverpaymentDecision(downPaymentRaw, totalAmount) && !overpayChoice) {
      setOverpayAsk({ paid: downPaymentRaw, due: totalAmount });
      return;
    }
    const choice = overpayChoice || "ignore";
    const { applied, overpay } = splitPayment(downPaymentRaw, totalAmount);
    const credit = choice === "wallet" ? overpay : 0;
    const downPayment = applied;
    const installmentCount = Number(form.installmentCount) || 12;
    const interestRate = Number(form.interestRate) || 0;
    const remaining = Math.max(0, totalAmount - downPayment);
    const monthlyAmount =
      remaining <= 0 ? 0 : Math.round(remaining * (1 + interestRate / 100) / installmentCount);
    const startDate = form.startDate || new Date().toISOString().split("T")[0];
    const newId = `INS-${String(items.length + 1).padStart(3, "0")}`;
    const linkedInvoice = form.invoiceId?.trim();
    const saleRef = linkedInvoice || `INS-SALE-${newId}`;
    try {
      // إن لم تُربط بفاتورة موجودة: أنشئ قيد مبيعات (ذمم) ثم المقدم كتحصيل
      if (!linkedInvoice) {
        await createSalesInvoiceJournal({
          invoiceId: saleRef,
          customer: { id: customer.id, name: customer.name },
          subtotal: totalAmount,
          discount: 0,
          tax: 0,
          date: startDate,
          statement: `بيع بالتقسيط - ${form.product || newId}`,
        });
      }
      if (downPayment > 0) {
        await createCustomerReceiptJournal({
          customer: { id: customer.id, name: customer.name },
          amount: downPayment,
          payTo: "bank",
          reference: `INS-DP-${newId}`,
          date: startDate,
          statement: `مقدم أقساط ${newId}`,
        });
      }
      if (credit > 0) {
        await createCustomerAdvanceJournal({
          customer: { id: customer.id, name: customer.name },
          amount: credit,
          payTo: "bank",
          date: startDate,
          statement: `فائض مقدم أقساط ${newId}`,
        });
        adjustCustomerWallet(customer.id, credit);
      }
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    setItems([{
      id: newId,
      invoiceId: saleRef,
      customerId: customer.id,
      customer: customer.name,
      product: form.product,
      totalAmount,
      downPayment,
      remaining,
      installmentCount,
      monthlyAmount,
      interestRate,
      paidCount: remaining <= 0 ? installmentCount : 0,
      startDate,
      nextDue: remaining <= 0 ? "" : new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0],
      status: remaining <= 0 ? "completed" : "active",
    }, ...items]);
    setOverpayAsk(null);
    setOpen(false);
    toast.success(
      credit > 0
        ? `تم إنشاء الجدول وإضافة ${credit.toLocaleString()} ج.م لرصيد العميل`
        : `تم إنشاء جدول أقساط: ${installmentCount} قسط × ${monthlyAmount.toLocaleString()} ج.م${downPayment > 0 ? " وتم تسجيل المقدم" : ""}`
    );
  };

  const payInstallment = (row: typeof items[0]) => {
    if (paying) return;
    if (row.status === "completed" || row.paidCount >= row.installmentCount) {
      toast.info("جميع الأقساط مسددة");
      return;
    }
    const customer = customers.find((c) => c.id === row.customerId || c.name === row.customer);
    if (!customer) {
      toast.error(`العميل «${row.customer}» غير موجود في قائمة العملاء — أضفه أو صحّح اسمه قبل تسجيل القسط`);
      return;
    }
    if (!(row.monthlyAmount > 0)) {
      toast.error("قيمة القسط صفر — صحّح الإجمالي أو عدد الأقساط أولاً");
      return;
    }
    setPaying(true);
    try {
      createCustomerReceiptJournal({
        customer: { id: customer.id, name: customer.name },
        amount: row.monthlyAmount,
        payTo: "bank",
        reference: `INS-PAY-${row.id}-${row.paidCount + 1}`,
        date: new Date().toISOString().split("T")[0],
      });
    } catch (err) {
      setPaying(false);
      toast.error((err as Error).message);
      return;
    }
    const nextPaid = row.paidCount + 1;
    const completed = nextPaid >= row.installmentCount;
    const nextDue = completed
      ? ""
      : new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0];
    setItems((prev) =>
      prev.map((i) =>
        i.id === row.id
          ? { ...i, paidCount: nextPaid, status: completed ? "completed" : i.status, nextDue }
          : i
      )
    );
    // الديالوج كان بيفضل مفتوح على نسخة قديمة من الصف فيبان إن مفيش حاجة اتسجّلت
    setViewItem(null);
    setPaying(false);
    toast.success(`تم تسجيل قسط ${nextPaid} بمبلغ ${row.monthlyAmount.toLocaleString()} ج.م`);
  };

  const totalRemaining = items.filter(i => i.status !== "completed").reduce((s, i) => s + (i.remaining - i.paidCount * i.monthlyAmount), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="نظام الأقساط" subtitle="جدولة دفعات العملاء وتتبع الأقساط" actionLabel="قسط جديد" onAction={() => { setForm({ customerId: "", customer: "", product: "", totalAmount: "", downPayment: "", installmentCount: "12", interestRate: "0", invoiceId: "", startDate: new Date().toISOString().split("T")[0] }); setOpen(true); }} onPrint={() => printTable({ title: "نظام الأقساط", columns, data: items })} />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="إجمالي العقود" value={String(items.length)} icon={CreditCard} iconColor="bg-primary/10 text-primary" />
        <StatCard title="عقود نشطة" value={String(items.filter(i => i.status === "active").length)} icon={Clock} iconColor="bg-info/10 text-info" />
        <StatCard title="متأخرات" value={String(items.filter(i => i.status === "overdue").length)} icon={AlertTriangle} iconColor="bg-destructive/10 text-destructive" />
        <StatCard title="مبالغ مستحقة" value={`${totalRemaining.toLocaleString()} ج.م`} icon={DollarSign} iconColor="bg-warning/10 text-warning" />
      </div>
      <DataTable columns={columns} data={items} onRowClick={row => setViewItem(row)} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل القسط - {viewItem?.customer}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {[
                { label: "رقم القسط", value: viewItem.id },
                { label: "رقم الفاتورة", value: viewItem.invoiceId },
                { label: "العميل", value: viewItem.customer },
                { label: "تاريخ العقد", value: viewItem.startDate || "—" },
                { label: "المنتج", value: viewItem.product },
                { label: "الإجمالي", value: `${viewItem.totalAmount.toLocaleString()} ج.م` },
                { label: "المقدم", value: `${viewItem.downPayment.toLocaleString()} ج.م` },
                { label: "المتبقي", value: `${viewItem.remaining.toLocaleString()} ج.م` },
                { label: "عدد الأقساط", value: viewItem.installmentCount },
                { label: "القسط الشهري", value: `${viewItem.monthlyAmount.toLocaleString()} ج.م` },
                { label: "نسبة الفائدة", value: `${viewItem.interestRate}%` },
                { label: "أقساط مسددة", value: `${viewItem.paidCount}/${viewItem.installmentCount}` },
                { label: "الاستحقاق التالي", value: viewItem.nextDue || "مكتمل" },
              ].map(r => (
                <div key={r.label} className="flex justify-between border-b border-border/50 pb-1.5">
                  <span className="text-sm text-muted-foreground">{r.label}</span>
                  <span className="text-sm font-medium">{r.value}</span>
                </div>
              ))}
            </div>
          )}
          {viewItem && viewItem.status !== "completed" && viewItem.paidCount < viewItem.installmentCount && (
            <DialogFooter>
              <Button type="button" disabled={paying} onClick={() => payInstallment(viewItem)}>
                <Wallet className="h-4 w-4 ml-1" />
                تسجيل قسط ({viewItem.monthlyAmount.toLocaleString()} ج.م)
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>عقد تقسيط جديد</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2">
              <Label>العميل</Label>
              <SearchableSelect
                value={form.customerId}
                onChange={(v) => {
                  const c = customers.find((x) => x.id === v);
                  setForm({ ...form, customerId: v, customer: c?.name || "" });
                }}
                options={customers.map((c) => ({ value: c.id, label: c.name, hint: c.phone || "" }))}
                placeholder="اختر العميل"
                emptyText="لا يوجد عميل"
                onQuickAdd={() => setQuickCustomerOpen(true)}
                quickAddLabel="إضافة عميل"
              />
            </div>
            <div className="col-span-2"><Label>المنتج</Label><Input value={form.product} onChange={e => setForm({...form, product: e.target.value})} /></div>
            <div><Label>تاريخ العقد</Label><Input type="date" value={form.startDate} onChange={e => setForm({...form, startDate: e.target.value})} /></div>
            <div><Label>رقم الفاتورة</Label><Input value={form.invoiceId} onChange={e => setForm({...form, invoiceId: e.target.value})} /></div>
            <div><Label>الإجمالي</Label><Input type="number" value={form.totalAmount} onChange={e => setForm({...form, totalAmount: e.target.value})} /></div>
            <div><Label>المقدم</Label><Input type="number" value={form.downPayment} onChange={e => setForm({...form, downPayment: e.target.value})} /></div>
            <div><Label>عدد الأقساط</Label><Input type="number" value={form.installmentCount} onChange={e => setForm({...form, installmentCount: e.target.value})} /></div>
            <div><Label>نسبة الفائدة %</Label><Input type="number" value={form.interestRate} onChange={e => setForm({...form, interestRate: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>إنشاء جدول الأقساط</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>إضافة عميل</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>الاسم</Label><Input value={quickCustomer.name} onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={quickCustomer.phone} onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button onClick={() => {
              if (!quickCustomer.name.trim() || !quickCustomer.phone.trim()) { toast.error("أدخل الاسم والهاتف"); return; }
              const newCustomer: Customer = {
                id: nextCustomerId(customers),
                name: quickCustomer.name.trim(),
                type: "B2C",
                category: quickCustomer.category,
                phone: quickCustomer.phone.trim(),
                balance: "0",
                openingBalance: "0",
                status: "active",
                salesperson: "غير محدد",
              };
              const next = [newCustomer, ...customers];
              setCustomers(next);
              saveCustomers(next);
              setForm((f) => ({ ...f, customerId: newCustomer.id, customer: newCustomer.name }));
              setQuickCustomerOpen(false);
              toast.success("تمت إضافة العميل");
            }}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setItems(items.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />

      <OverpaymentDialog
        open={!!overpayAsk}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid || 0}
        due={overpayAsk?.due || 0}
        partyName={form.customer}
        partyKind="customer"
        onChoose={(choice) => handleSave(choice)}
      />
    </div>
  );
}
