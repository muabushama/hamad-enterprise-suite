import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FileText, DollarSign, Clock, CheckCircle, Eye, Edit, Trash2 , Printer, Wallet } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { loadCustomers } from "@/lib/customersStorage";
import { loadSuppliers } from "@/lib/suppliersStorage";
import { listSalesParties, listPurchaseParties } from "@/lib/partyOptions";
import { applyInvoicePayment, outstandingInvoicesForParty } from "@/lib/invoiceOutstanding";
import { createCustomerReceiptJournal, createSupplierPaymentJournal } from "@/lib/journalEntries";
import { creditPartyOverpay } from "@/lib/partyPayments";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { needsOverpaymentDecision, type OverpaymentChoice } from "@/lib/overpaymentDecision";

const initialChecks = [
  { id: "CHK-001", type: "receivable", customer: "أحمد محمد", bank: "البنك الأهلي", checkNo: "125890", amount: 15000, dueDate: "2026-05-01", status: "pending", notes: "" },
  { id: "CHK-002", type: "receivable", customer: "محمود علي", bank: "بنك مصر", checkNo: "458712", amount: 25000, dueDate: "2026-04-20", status: "deposited", notes: "" },
  { id: "CHK-003", type: "payable", customer: "مورد قطع غيار", bank: "QNB", checkNo: "789456", amount: 45000, dueDate: "2026-05-15", status: "pending", notes: "دفعة ثانية" },
  { id: "CHK-004", type: "receivable", customer: "خالد إبراهيم", bank: "البنك الأهلي", checkNo: "963214", amount: 8000, dueDate: "2026-04-10", status: "bounced", notes: "مرتجع - رصيد غير كافي" },
  { id: "CHK-005", type: "receivable", customer: "سامي حسن", bank: "بنك CIB", checkNo: "147852", amount: 12000, dueDate: "2026-03-15", status: "collected", notes: "" },
  { id: "CHK-006", type: "payable", customer: "شركة الشحن", bank: "بنك مصر", checkNo: "321654", amount: 30000, dueDate: "2026-04-25", status: "pending", notes: "" },
];

const statusLabels: Record<string, string> = { pending: "قيد الانتظار", deposited: "تم الإيداع", collected: "تم التحصيل", bounced: "مرتجع", cancelled: "ملغي", cashed: "تم الصرف" };
const statusColors: Record<string, string> = { pending: "outline", deposited: "default", collected: "secondary", bounced: "destructive", cancelled: "outline", cashed: "secondary" };

export default function ChecksPage() {
  const [checks, setChecks] = usePersistentRows("erp_checks_v1", initialChecks);
  const [viewItem, setViewItem] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: "receivable", customer: "", bank: "", bankAccount: "", checkNo: "", amount: "", dueDate: "", status: "pending", notes: "", invoiceId: "", collectionChannel: "bank" });
  const [collectAmount, setCollectAmount] = useState("");
  const [overpayAsk, setOverpayAsk] = useState<{
    row: any;
    raw: string;
    paid: number;
    due: number;
  } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const columns = [
    { key: "id", label: "الكود" },
    { key: "type", label: "النوع", render: (v: string) => <Badge variant={v === "receivable" ? "default" : "secondary"}>{v === "receivable" ? "تحصيل" : "دفع"}</Badge> },
    { key: "customer", label: "الجهة" },
    { key: "bank", label: "البنك" },
    { key: "invoiceId", label: "الفاتورة", render: (v: string) => v || "—" },
    { key: "checkNo", label: "رقم الشيك" },
    { key: "amount", label: "المبلغ", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "dueDate", label: "تاريخ الاستحقاق" },
    { key: "status", label: "الحالة", render: (v: string) => <Badge variant={statusColors[v] as any}>{statusLabels[v]}</Badge> },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <div className="flex gap-1">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
      </div>
    )}
  ];

  const handleSave = () => {
    if (!form.customer || !form.checkNo) { toast.error("أدخل البيانات المطلوبة"); return; }
    setChecks([{ id: `CHK-${String(checks.length + 1).padStart(3, "0")}`, ...form, amount: Number(form.amount) || 0, collectedAmount: 0 }, ...checks]);
    setOpen(false);
    toast.success("تم إضافة الشيك");
  };

  const collectCheck = (
    row: typeof checks[0],
    raw?: string,
    overpayChoice?: OverpaymentChoice
  ) => {
    const remain = Math.max(0, Number(row.amount) - Number((row as { collectedAmount?: number }).collectedAmount || 0));
    if (remain <= 0 || row.status === "collected" || row.status === "cashed") {
      toast.info("الشيك محصّل بالفعل");
      return;
    }
    const requested = Number(raw || remain) || remain;
    // الزيادة فوق قيمة الشيك كانت تُقص صامتة — المستخدم يقرر تسجيلها رصيداً للطرف
    if (needsOverpaymentDecision(requested, remain) && !overpayChoice) {
      setOverpayAsk({ row, raw: raw || "", paid: requested, due: remain });
      return;
    }
    const amount = Math.min(remain, requested);
    const overpay = overpayChoice === "wallet" ? Math.max(0, Math.round(requested - remain)) : 0;
    if (amount <= 0) {
      toast.error("أدخل مبلغ التحصيل");
      return;
    }
    const payTo = (row as { collectionChannel?: string }).collectionChannel === "office" ? "cash" : "bank";
    if (row.type === "receivable") {
      const customer = loadCustomers().find((c) => c.name === row.customer) || listSalesParties().find((p) => p.name === row.customer);
      try {
        createCustomerReceiptJournal({
          customer: { id: customer?.id, name: row.customer },
          amount,
          payTo,
          reference: `CHK-${row.id}-${Date.now()}`,
          date: new Date().toISOString().split("T")[0],
          statement: row.bank ? `${row.bank} ${(row as { bankAccount?: string }).bankAccount || ""}` : undefined,
        });
      } catch (err) {
        toast.error((err as Error).message);
        return;
      }
      if ((row as { invoiceId?: string }).invoiceId) applyInvoicePayment("sales", (row as { invoiceId?: string }).invoiceId!, amount);
      if (overpay > 0) {
        creditPartyOverpay({
          partyKind: "customer",
          party: { id: customer?.id, name: row.customer },
          amount: overpay,
          channel: payTo,
          statement: `فائض تحصيل شيك ${row.checkNo}`,
        });
      }
    } else {
      const supplier = loadSuppliers().find((s) => s.name === row.customer || s.id === row.customer) || listPurchaseParties().find((p) => p.name === row.customer);
      try {
        createSupplierPaymentJournal({
          supplier: { id: supplier?.id, name: row.customer },
          amount,
          payFrom: payTo,
          reference: `CHK-${row.id}-${Date.now()}`,
          statement: row.bank ? `${row.bank} ${(row as { bankAccount?: string }).bankAccount || ""}` : undefined,
        });
      } catch (err) {
        toast.error((err as Error).message);
        return;
      }
      if ((row as { invoiceId?: string }).invoiceId) applyInvoicePayment("purchase", (row as { invoiceId?: string }).invoiceId!, amount);
      if (overpay > 0) {
        creditPartyOverpay({
          partyKind: "supplier",
          party: { id: supplier?.id, name: row.customer },
          amount: overpay,
          channel: payTo,
          statement: `فائض صرف شيك ${row.checkNo}`,
        });
      }
    }
    const collectedAmount = Number((row as { collectedAmount?: number }).collectedAmount || 0) + amount;
    const done = collectedAmount + 0.001 >= Number(row.amount);
    const status = done ? (row.type === "receivable" ? "collected" : "cashed") : "deposited";
    const next = { ...row, collectedAmount, status };
    setChecks((prev) => prev.map((c) => (c.id === row.id ? next : c)));
    setViewItem(next);
    setCollectAmount("");
    setOverpayAsk(null);
    toast.success(
      overpay > 0
        ? `تم التحصيل و ${overpay.toLocaleString("ar-EG")} ج.م فائض أُضيف لرصيد «${row.customer}»`
        : done
          ? "تم تحصيل/صرف الشيك بالكامل"
          : `تحصيل جزئي ${amount.toLocaleString("ar-EG")} ج.م`
    );
  };

  const receivable = checks.filter(c => c.type === "receivable");
  const payable = checks.filter(c => c.type === "payable");

  return (
    <div className="space-y-6">
      <PageHeader title="إدارة الشيكات" subtitle="تحصيل كلي أو جزئي — مكتب أو بنك — مع ربط جزء من الفاتورة" actionLabel="شيك جديد" onAction={() => { setForm({ type: "receivable", customer: "", bank: "", bankAccount: "", checkNo: "", amount: "", dueDate: "", status: "pending", notes: "", invoiceId: "", collectionChannel: "bank" }); setOpen(true); }} onPrint={() => printTable({ title: "إدارة الشيكات", columns, data: checks })} />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="شيكات تحصيل" value={`${receivable.filter(c => c.status === "pending").reduce((s, c) => s + c.amount, 0).toLocaleString()} ج.م`} icon={DollarSign} iconColor="bg-success/10 text-success" />
        <StatCard title="شيكات دفع" value={`${payable.filter(c => c.status === "pending").reduce((s, c) => s + c.amount, 0).toLocaleString()} ج.م`} icon={FileText} iconColor="bg-destructive/10 text-destructive" />
        <StatCard title="قيد الانتظار" value={String(checks.filter(c => c.status === "pending").length)} icon={Clock} iconColor="bg-warning/10 text-warning" />
        <StatCard title="شيكات مرتجعة" value={String(checks.filter(c => c.status === "bounced").length)} icon={CheckCircle} iconColor="bg-destructive/10 text-destructive" />
      </div>

      <Tabs defaultValue="all" dir="rtl">
        <TabsList><TabsTrigger value="all">الكل ({checks.length})</TabsTrigger><TabsTrigger value="receivable">تحصيل ({receivable.length})</TabsTrigger><TabsTrigger value="payable">دفع ({payable.length})</TabsTrigger></TabsList>
        <TabsContent value="all"><DataTable columns={columns} data={checks} onRowClick={row => setViewItem(row)} /></TabsContent>
        <TabsContent value="receivable"><DataTable columns={columns} data={receivable} onRowClick={row => setViewItem(row)} /></TabsContent>
        <TabsContent value="payable"><DataTable columns={columns} data={payable} onRowClick={row => setViewItem(row)} /></TabsContent>
      </Tabs>

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الشيك</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({ "الكود": viewItem.id, "النوع": viewItem.type === "receivable" ? "تحصيل" : "دفع", "الجهة": viewItem.customer, "البنك": viewItem.bank, "رقم الشيك": viewItem.checkNo, "المبلغ": `${viewItem.amount.toLocaleString()} ج.م`, "الاستحقاق": viewItem.dueDate, "الحالة": statusLabels[viewItem.status], "ملاحظات": viewItem.notes || "—" }).map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-border/50 pb-1.5">
                  <span className="text-sm text-muted-foreground">{k}</span>
                  <span className="text-sm font-medium">{v}</span>
                </div>
              ))}
            </div>
          )}
          {viewItem && !["collected", "cashed", "bounced", "cancelled"].includes(viewItem.status) && (
            <DialogFooter className="flex-col sm:flex-row gap-2">
              <Input type="number" value={collectAmount} onChange={(e) => setCollectAmount(e.target.value)} placeholder={`المتبقي ${Math.max(0, Number(viewItem.amount) - Number(viewItem.collectedAmount || 0))}`} />
              <Button onClick={() => collectCheck(viewItem, collectAmount)}>
                <Wallet className="h-4 w-4 ml-1" />
                {viewItem.type === "receivable" ? "تحصيل" : "صرف"} كلي/جزئي
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>إضافة شيك</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div><Label>النوع</Label><Select value={form.type} onValueChange={v => setForm({...form, type: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="receivable">تحصيل</SelectItem><SelectItem value="payable">دفع</SelectItem></SelectContent></Select></div>
            <div><Label>الجهة</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value, invoiceId: ""})} placeholder="اكتب الاسم فتظهر الفواتير" /></div>
            <div><Label>البنك</Label><Input value={form.bank} onChange={e => setForm({...form, bank: e.target.value})} /></div>
            <div><Label>رقم الحساب</Label><Input value={form.bankAccount} onChange={e => setForm({...form, bankAccount: e.target.value})} /></div>
            <div>
              <Label>قناة التحصيل</Label>
              <Select value={form.collectionChannel} onValueChange={v => setForm({...form, collectionChannel: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank">إرسال للبنك</SelectItem>
                  <SelectItem value="office">تحصيل بالمكتب</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.customer ? (
              <div className="col-span-2">
                <Label>فاتورة مستحقة (جزء من القيمة)</Label>
                <Select value={form.invoiceId || "none"} onValueChange={v => setForm({...form, invoiceId: v === "none" ? "" : v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون</SelectItem>
                    {outstandingInvoicesForParty(form.type === "payable" ? "purchase" : "sales", "", form.customer).map((i) => (
                      <SelectItem key={i.id} value={i.id}>{i.id} · متبقي {i.remaining.toLocaleString("ar-EG")}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div><Label>رقم الشيك</Label><Input value={form.checkNo} onChange={e => setForm({...form, checkNo: e.target.value})} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
            <div><Label>تاريخ الاستحقاق</Label><Input type="date" value={form.dueDate} onChange={e => setForm({...form, dueDate: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setChecks(checks.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />

      <OverpaymentDialog
        open={Boolean(overpayAsk)}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid ?? 0}
        due={overpayAsk?.due ?? 0}
        partyName={overpayAsk?.row?.customer}
        partyKind={overpayAsk?.row?.type === "payable" ? "supplier" : "customer"}
        onChoose={(choice) => {
          if (!overpayAsk) return;
          const { row, raw } = overpayAsk;
          setOverpayAsk(null);
          collectCheck(row, raw, choice);
        }}
      />
    </div>
  );
}
