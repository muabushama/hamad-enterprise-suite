import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialTickets = [
  { id: "TKT-001", customer: "شركة النور", subject: "مشكلة في المنتج", priority: "عالية", assignedTo: "خدمة العملاء", date: "2026-03-28", status: "pending" },
  { id: "TKT-002", customer: "مؤسسة الأمل", subject: "تأخير في التسليم", priority: "متوسطة", assignedTo: "المخازن", date: "2026-03-27", status: "pending" },
  { id: "TKT-003", customer: "محلات السلام", subject: "طلب استبدال", priority: "منخفضة", assignedTo: "خدمة العملاء", date: "2026-03-25", status: "completed" },
];

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState(initialTickets);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ customer: "", subject: "", priority: "متوسطة", assignedTo: "خدمة العملاء", details: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ customer: row.customer, subject: row.subject, priority: row.priority, assignedTo: row.assignedTo, details: "" });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم التذكرة" },
    { key: "customer", label: "العميل" },
    { key: "subject", label: "الموضوع" },
    { key: "priority", label: "الأولوية" },
    { key: "assignedTo", label: "مسند إلى" },
    { key: "date", label: "التاريخ" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions", label: "إجراءات", render: (_: any, row: any) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (!form.customer || !form.subject) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setTickets(tickets.map(t => t.id === editItem.id ? { ...t, customer: form.customer, subject: form.subject, priority: form.priority, assignedTo: form.assignedTo } : t));
      toast.success("تم تعديل التذكرة");
    } else {
      setTickets([{
        id: `TKT-${String(tickets.length + 1).padStart(3, "0")}`,
        customer: form.customer, subject: form.subject, priority: form.priority,
        assignedTo: form.assignedTo, date: new Date().toISOString().split("T")[0], status: "pending",
      }, ...tickets]);
      toast.success("تم إنشاء التذكرة");
    }
    setOpen(false); setEditItem(null);
    setForm({ customer: "", subject: "", priority: "متوسطة", assignedTo: "خدمة العملاء", details: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ customer: "", subject: "", priority: "متوسطة", assignedTo: "خدمة العملاء", details: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="خدمة العملاء" subtitle="إدارة شكاوى وطلبات العملاء" actionLabel="تذكرة جديدة" onAction={openAdd} onPrint={() => printTable({ title: "خدمة العملاء", columns, data: tickets })} />
      <DataTable columns={columns} data={tickets} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل التذكرة" : "تذكرة جديدة"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} /></div>
            <div><Label>الموضوع</Label><Input value={form.subject} onChange={e => setForm({...form, subject: e.target.value})} /></div>
            <div><Label>الأولوية</Label>
              <Select value={form.priority} onValueChange={v => setForm({...form, priority: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="عالية">عالية</SelectItem><SelectItem value="متوسطة">متوسطة</SelectItem><SelectItem value="منخفضة">منخفضة</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>مسند إلى</Label>
              <Select value={form.assignedTo} onValueChange={v => setForm({...form, assignedTo: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="خدمة العملاء">خدمة العملاء</SelectItem><SelectItem value="المبيعات">المبيعات</SelectItem><SelectItem value="المخازن">المخازن</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>التفاصيل</Label><Textarea value={form.details} onChange={e => setForm({...form, details: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إنشاء التذكرة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setTickets(tickets.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
