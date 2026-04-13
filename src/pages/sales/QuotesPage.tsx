import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialQuotes = [
  { id: "Q-001", customer: "شركة النور", amount: "95,000 ج.م", date: "2026-03-28", validUntil: "2026-04-15", status: "pending" },
  { id: "Q-002", customer: "مؤسسة الأمل", amount: "250,000 ج.م", date: "2026-03-25", validUntil: "2026-04-10", status: "completed" },
  { id: "Q-003", customer: "محلات السلام", amount: "18,000 ج.م", date: "2026-03-20", validUntil: "2026-04-05", status: "cancelled" },
];

export default function QuotesPage() {
  const [quotes, setQuotes] = useState(initialQuotes);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [form, setForm] = useState({ customer: "", amount: "", validUntil: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ customer: row.customer, amount: row.amount.replace(/[^\d]/g, ""), validUntil: row.validUntil });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم العرض" },
    { key: "customer", label: "العميل" },
    { key: "amount", label: "المبلغ" },
    { key: "date", label: "التاريخ" },
    { key: "validUntil", label: "صالح حتى" },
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
    if (!form.customer || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setQuotes(quotes.map(q => q.id === editItem.id ? { ...q, customer: form.customer, amount: `${form.amount} ج.م`, validUntil: form.validUntil } : q));
      toast.success("تم تعديل عرض السعر");
    } else {
      setQuotes([{
        id: `Q-${String(quotes.length + 1).padStart(3, "0")}`, customer: form.customer, amount: `${form.amount} ج.م`,
        date: new Date().toISOString().split("T")[0],
        validUntil: form.validUntil || new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0], status: "pending",
      }, ...quotes]);
      toast.success("تم إضافة عرض السعر");
    }
    setOpen(false); setEditItem(null); setForm({ customer: "", amount: "", validUntil: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ customer: "", amount: "", validUntil: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="عروض الأسعار" subtitle="إدارة عروض الأسعار المقدمة للعملاء" actionLabel="عرض سعر جديد" onAction={openAdd} onPrint={() => printTable({ title: "عروض الأسعار", columns, data: quotes })} />
      <DataTable columns={columns} data={quotes} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل عرض السعر - {reviewItem?.id}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "رقم العرض", value: reviewItem.id },
                { label: "العميل", value: reviewItem.customer },
                { label: "المبلغ", value: reviewItem.amount },
                { label: "التاريخ", value: reviewItem.date },
                { label: "صالح حتى", value: reviewItem.validUntil },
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
          <DialogHeader><DialogTitle>{editItem ? "تعديل عرض السعر" : "عرض سعر جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
            <div><Label>صالح حتى</Label><Input type="date" value={form.validUntil} onChange={e => setForm({...form, validUntil: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة العرض"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setQuotes(quotes.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
