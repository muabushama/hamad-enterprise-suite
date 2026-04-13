import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialLeaves = [
  { id: 1, name: "أحمد محمد", type: "سنوية", from: "2026-04-01", to: "2026-04-05", days: 5, status: "pending" },
  { id: 2, name: "سارة محمد", type: "مرضية", from: "2026-03-28", to: "2026-03-29", days: 2, status: "completed" },
  { id: 3, name: "عمر حسين", type: "سنوية", from: "2026-04-10", to: "2026-04-15", days: 6, status: "pending" },
];

export default function LeavesPage() {
  const [leaves, setLeaves] = useState(initialLeaves);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ name: "", type: "سنوية", from: "", to: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ name: row.name, type: row.type, from: row.from, to: row.to });
    setOpen(true);
  };

  const columns = [
    { key: "name", label: "الموظف" },
    { key: "type", label: "نوع الإجازة" },
    { key: "from", label: "من" },
    { key: "to", label: "إلى" },
    { key: "days", label: "عدد الأيام" },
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
    if (!form.name || !form.from || !form.to) { toast.error("يرجى ملء جميع الحقول"); return; }
    const days = Math.ceil((new Date(form.to).getTime() - new Date(form.from).getTime()) / 86400000) + 1;
    if (editItem) {
      setLeaves(leaves.map(l => l.id === editItem.id ? { ...l, name: form.name, type: form.type, from: form.from, to: form.to, days } : l));
      toast.success("تم تعديل الإجازة");
    } else {
      setLeaves([{ id: leaves.length + 1, name: form.name, type: form.type, from: form.from, to: form.to, days, status: "pending" }, ...leaves]);
      toast.success("تم تقديم طلب الإجازة");
    }
    setOpen(false); setEditItem(null);
    setForm({ name: "", type: "سنوية", from: "", to: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ name: "", type: "سنوية", from: "", to: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الإجازات" subtitle="إدارة إجازات الموظفين - سنوية / مرضية" actionLabel="طلب إجازة" onAction={openAdd} onPrint={() => printTable({ title: "الإجازات", columns, data: leaves })} />
      <DataTable columns={columns} data={leaves} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل الإجازة" : "طلب إجازة"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>الموظف</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div><Label>نوع الإجازة</Label>
              <Select value={form.type} onValueChange={v => setForm({...form, type: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="سنوية">سنوية</SelectItem><SelectItem value="مرضية">مرضية</SelectItem><SelectItem value="طارئة">طارئة</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>من</Label><Input type="date" value={form.from} onChange={e => setForm({...form, from: e.target.value})} /></div>
            <div><Label>إلى</Label><Input type="date" value={form.to} onChange={e => setForm({...form, to: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "تقديم الطلب"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setLeaves(leaves.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
