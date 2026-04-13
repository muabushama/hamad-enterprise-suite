import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialReturns = [
  { id: "RET-001", invoice: "INV-002", customer: "مؤسسة الأمل", amount: "5,000 ج.م", date: "2026-03-28", reason: "عيب صناعة", status: "completed" },
  { id: "RET-002", invoice: "INV-004", customer: "شركة المستقبل", amount: "12,000 ج.م", date: "2026-03-25", reason: "خطأ في الطلب", status: "pending" },
];

export default function ReturnsPage() {
  const [returns, setReturns] = useState(initialReturns);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [form, setForm] = useState({ invoice: "", customer: "", amount: "", reason: "عيب صناعة" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ invoice: row.invoice, customer: row.customer, amount: row.amount.replace(/[^\d]/g, ""), reason: row.reason });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم المرتجع" },
    { key: "invoice", label: "رقم الفاتورة" },
    { key: "customer", label: "العميل" },
    { key: "amount", label: "المبلغ" },
    { key: "reason", label: "السبب" },
    { key: "date", label: "التاريخ" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions", label: "إجراءات", render: (_: any, row: any) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewItem(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (!form.invoice || !form.customer || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setReturns(returns.map(r => r.id === editItem.id ? { ...r, invoice: form.invoice, customer: form.customer, amount: `${form.amount} ج.م`, reason: form.reason } : r));
      toast.success("تم تعديل المرتجع");
    } else {
      setReturns([{
        id: `RET-${String(returns.length + 1).padStart(3, "0")}`, invoice: form.invoice, customer: form.customer,
        amount: `${form.amount} ج.م`, date: new Date().toISOString().split("T")[0], reason: form.reason, status: "pending",
      }, ...returns]);
      toast.success("تم إضافة المرتجع");
    }
    setOpen(false); setEditItem(null); setForm({ invoice: "", customer: "", amount: "", reason: "عيب صناعة" });
  };

  const openAdd = () => { setEditItem(null); setForm({ invoice: "", customer: "", amount: "", reason: "عيب صناعة" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="المرتجعات" subtitle="إدارة مرتجعات المبيعات" actionLabel="مرتجع جديد" onAction={openAdd} onPrint={() => printTable({ title: "المرتجعات", columns, data: returns })} />
      <DataTable columns={columns} data={returns} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل المرتجع - {reviewItem?.id}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "رقم المرتجع", value: reviewItem.id },
                { label: "رقم الفاتورة", value: reviewItem.invoice },
                { label: "العميل", value: reviewItem.customer },
                { label: "المبلغ", value: reviewItem.amount },
                { label: "السبب", value: reviewItem.reason },
                { label: "التاريخ", value: reviewItem.date },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span className="text-sm font-medium">{value}</span>
                </div>
              ))}
              <div className="flex justify-between items-center py-2">
                <span className="text-sm text-muted-foreground">الحالة</span>
                <StatusBadge status={reviewItem.status} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل المرتجع" : "مرتجع جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>رقم الفاتورة</Label><Input value={form.invoice} onChange={e => setForm({...form, invoice: e.target.value})} placeholder="INV-XXX" /></div>
            <div><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
            <div><Label>السبب</Label>
              <Select value={form.reason} onValueChange={v => setForm({...form, reason: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="عيب صناعة">عيب صناعة</SelectItem><SelectItem value="خطأ في الطلب">خطأ في الطلب</SelectItem>
                  <SelectItem value="تلف أثناء الشحن">تلف أثناء الشحن</SelectItem><SelectItem value="أخرى">أخرى</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة المرتجع"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setReturns(returns.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
