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
import { CreditCard, DollarSign, Clock, AlertTriangle, Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialInstallments = [
  { id: "INS-001", invoiceId: "INV-2026-015", customer: "أحمد محمد", product: "اسكوتر Yadea T9", totalAmount: 35000, downPayment: 5000, remaining: 30000, installmentCount: 12, monthlyAmount: 2500, interestRate: 0, paidCount: 4, nextDue: "2026-05-01", status: "active" },
  { id: "INS-002", invoiceId: "INV-2026-022", customer: "محمود علي", product: "تروسيكل Jinpeng", totalAmount: 85000, downPayment: 15000, remaining: 70000, installmentCount: 18, monthlyAmount: 3889, interestRate: 5, paidCount: 2, nextDue: "2026-05-15", status: "active" },
  { id: "INS-003", invoiceId: "INV-2026-008", customer: "سامي حسن", product: "دراجة هوائية Giant", totalAmount: 12000, downPayment: 2000, remaining: 10000, installmentCount: 6, monthlyAmount: 1667, interestRate: 0, paidCount: 6, nextDue: "", status: "completed" },
  { id: "INS-004", invoiceId: "INV-2026-030", customer: "خالد إبراهيم", product: "اسكوتر كهربائي", totalAmount: 28000, downPayment: 3000, remaining: 25000, installmentCount: 10, monthlyAmount: 2500, interestRate: 0, paidCount: 1, nextDue: "2026-04-20", status: "overdue" },
];

export default function InstallmentsPage() {
  const [items, setItems] = useState(initialInstallments);
  const [viewItem, setViewItem] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ customer: "", product: "", totalAmount: "", downPayment: "", installmentCount: "12", interestRate: "0", invoiceId: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const columns = [
    { key: "id", label: "رقم القسط" },
    { key: "customer", label: "العميل" },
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

  const handleSave = () => {
    if (!form.customer) { toast.error("أدخل اسم العميل"); return; }
    const totalAmount = Number(form.totalAmount) || 0;
    const downPayment = Number(form.downPayment) || 0;
    const installmentCount = Number(form.installmentCount) || 12;
    const interestRate = Number(form.interestRate) || 0;
    const remaining = totalAmount - downPayment;
    const monthlyAmount = Math.round(remaining * (1 + interestRate / 100) / installmentCount);
    setItems([{
      id: `INS-${String(items.length + 1).padStart(3, "0")}`, invoiceId: form.invoiceId,
      customer: form.customer, product: form.product, totalAmount, downPayment, remaining,
      installmentCount, monthlyAmount, interestRate, paidCount: 0,
      nextDue: new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0], status: "active"
    }, ...items]);
    setOpen(false);
    toast.success(`تم إنشاء جدول أقساط: ${installmentCount} قسط × ${monthlyAmount.toLocaleString()} ج.م`);
  };

  const totalRemaining = items.filter(i => i.status !== "completed").reduce((s, i) => s + (i.remaining - i.paidCount * i.monthlyAmount), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="نظام الأقساط" subtitle="جدولة دفعات العملاء وتتبع الأقساط" actionLabel="قسط جديد" onAction={() => { setForm({ customer: "", product: "", totalAmount: "", downPayment: "", installmentCount: "12", interestRate: "0", invoiceId: "" }); setOpen(true); }} onPrint={() => printTable({ title: "نظام الأقساط", columns, data: items })} />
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
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>عقد تقسيط جديد</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2"><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} /></div>
            <div className="col-span-2"><Label>المنتج</Label><Input value={form.product} onChange={e => setForm({...form, product: e.target.value})} /></div>
            <div><Label>الإجمالي</Label><Input type="number" value={form.totalAmount} onChange={e => setForm({...form, totalAmount: e.target.value})} /></div>
            <div><Label>المقدم</Label><Input type="number" value={form.downPayment} onChange={e => setForm({...form, downPayment: e.target.value})} /></div>
            <div><Label>عدد الأقساط</Label><Input type="number" value={form.installmentCount} onChange={e => setForm({...form, installmentCount: e.target.value})} /></div>
            <div><Label>نسبة الفائدة %</Label><Input type="number" value={form.interestRate} onChange={e => setForm({...form, interestRate: e.target.value})} /></div>
            <div className="col-span-2"><Label>رقم الفاتورة</Label><Input value={form.invoiceId} onChange={e => setForm({...form, invoiceId: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>إنشاء جدول الأقساط</Button></DialogFooter>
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
    </div>
  );
}
