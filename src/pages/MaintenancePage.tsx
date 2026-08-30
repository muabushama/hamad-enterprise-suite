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
import { usePersistentRows } from "@/hooks/usePersistentRows";

const initialMaintenance = [
  { id: "MNT-001", asset: "سيارة نقل هيونداي", type: "صيانة دورية", cost: "3,200 ج.م", date: "2026-03-22", nextDate: "2026-06-22", status: "completed" },
  { id: "MNT-002", asset: "رافعة شوكية", type: "إصلاح طارئ", cost: "8,500 ج.م", date: "2026-03-20", nextDate: "-", status: "completed" },
  { id: "MNT-003", asset: "مكيفات المخزن", type: "صيانة دورية", cost: "2,000 ج.م", date: "2026-04-01", nextDate: "2026-07-01", status: "pending" },
];

export default function MaintenancePage() {
  const [maintenance, setMaintenance] = usePersistentRows("erp_maintenance_v1", initialMaintenance);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ asset: "", type: "صيانة دورية", cost: "", date: "", nextDate: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ asset: row.asset, type: row.type, cost: row.cost.replace(/[^\d]/g, ""), date: row.date, nextDate: row.nextDate === "-" ? "" : row.nextDate });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم" },
    { key: "asset", label: "الأصل" },
    { key: "type", label: "نوع الصيانة" },
    { key: "cost", label: "التكلفة" },
    { key: "date", label: "التاريخ" },
    { key: "nextDate", label: "الصيانة القادمة" },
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
    if (!form.asset || !form.cost) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setMaintenance(maintenance.map(m => m.id === editItem.id ? {
        ...m, asset: form.asset, type: form.type,
        cost: `${Number(form.cost).toLocaleString()} ج.م`,
        date: form.date, nextDate: form.nextDate || "-",
      } : m));
      toast.success("تم تعديل طلب الصيانة");
    } else {
      setMaintenance([{
        id: `MNT-${String(maintenance.length + 1).padStart(3, "0")}`,
        asset: form.asset, type: form.type,
        cost: `${Number(form.cost).toLocaleString()} ج.م`,
        date: form.date || new Date().toISOString().split("T")[0],
        nextDate: form.nextDate || "-", status: "pending",
      }, ...maintenance]);
      toast.success("تم تسجيل طلب الصيانة");
    }
    setOpen(false); setEditItem(null);
    setForm({ asset: "", type: "صيانة دورية", cost: "", date: "", nextDate: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ asset: "", type: "صيانة دورية", cost: "", date: "", nextDate: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="إدارة الصيانة" subtitle="جدولة ومتابعة صيانة الأصول والمعدات" actionLabel="طلب صيانة" onAction={openAdd} onPrint={() => printTable({ title: "إدارة الصيانة", columns, data: maintenance })} />
      <DataTable columns={columns} data={maintenance} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل طلب الصيانة" : "طلب صيانة جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>الأصل</Label><Input value={form.asset} onChange={e => setForm({...form, asset: e.target.value})} /></div>
            <div><Label>نوع الصيانة</Label>
              <Select value={form.type} onValueChange={v => setForm({...form, type: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="صيانة دورية">صيانة دورية</SelectItem><SelectItem value="إصلاح طارئ">إصلاح طارئ</SelectItem><SelectItem value="فحص">فحص</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>التكلفة</Label><Input type="number" value={form.cost} onChange={e => setForm({...form, cost: e.target.value})} /></div>
            <div><Label>التاريخ</Label><Input type="date" value={form.date} onChange={e => setForm({...form, date: e.target.value})} /></div>
            <div><Label>الصيانة القادمة</Label><Input type="date" value={form.nextDate} onChange={e => setForm({...form, nextDate: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "تسجيل"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setMaintenance(maintenance.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
