import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialDispatches = [
  { id: "DSP-001", date: "2026-03-28", invoice: "INV-001", items: 12, preparedBy: "سامي خالد", approvedBy: "المدير", status: "completed" },
  { id: "DSP-002", date: "2026-03-27", invoice: "INV-002", items: 8, preparedBy: "محمد أحمد", approvedBy: "المدير", status: "pending" },
];

export default function DispatchPage() {
  const [dispatches, setDispatches] = useState(initialDispatches);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ invoice: "", items: "", preparedBy: "", approvedBy: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ invoice: row.invoice, items: String(row.items), preparedBy: row.preparedBy, approvedBy: row.approvedBy });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم الإذن" },
    { key: "date", label: "التاريخ" },
    { key: "invoice", label: "رقم الفاتورة" },
    { key: "items", label: "عدد الأصناف" },
    { key: "preparedBy", label: "التجهيز بواسطة" },
    { key: "approvedBy", label: "الاعتماد" },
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
    if (!form.invoice || !form.preparedBy) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setDispatches(dispatches.map(d => d.id === editItem.id ? { ...d, invoice: form.invoice, items: Number(form.items) || 0, preparedBy: form.preparedBy, approvedBy: form.approvedBy } : d));
      toast.success("تم تعديل إذن الصرف");
    } else {
      setDispatches([{
        id: `DSP-${String(dispatches.length + 1).padStart(3, "0")}`,
        date: new Date().toISOString().split("T")[0],
        invoice: form.invoice, items: Number(form.items) || 0,
        preparedBy: form.preparedBy, approvedBy: form.approvedBy, status: "pending",
      }, ...dispatches]);
      toast.success("تم إضافة إذن الصرف");
    }
    setOpen(false); setEditItem(null);
    setForm({ invoice: "", items: "", preparedBy: "", approvedBy: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ invoice: "", items: "", preparedBy: "", approvedBy: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="أذون الصرف" subtitle="إدارة أذون صرف البضاعة من المخزن" actionLabel="إذن صرف جديد" onAction={openAdd} onPrint={() => printTable({ title: "أذون الصرف", columns, data: dispatches })} />
      <DataTable columns={columns} data={dispatches} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل إذن الصرف" : "إذن صرف جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>رقم الفاتورة</Label><Input value={form.invoice} onChange={e => setForm({...form, invoice: e.target.value})} placeholder="INV-XXX" /></div>
            <div><Label>عدد الأصناف</Label><Input type="number" value={form.items} onChange={e => setForm({...form, items: e.target.value})} /></div>
            <div><Label>التجهيز بواسطة</Label><Input value={form.preparedBy} onChange={e => setForm({...form, preparedBy: e.target.value})} /></div>
            <div><Label>الاعتماد</Label><Input value={form.approvedBy} onChange={e => setForm({...form, approvedBy: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setDispatches(dispatches.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
