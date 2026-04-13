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

const initialReceipts = [
  { id: "REC-001", date: "2026-03-28", supplier: "Guangzhou Trading", items: 5, receivedBy: "محمد أحمد", warehouseManager: "خالد إبراهيم", status: "completed" },
  { id: "REC-002", date: "2026-03-25", supplier: "Istanbul Metals", items: 3, receivedBy: "علي حسن", warehouseManager: "خالد إبراهيم", status: "pending" },
];

export default function ReceiptsPage() {
  const [receipts, setReceipts] = useState(initialReceipts);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ supplier: "", items: "", receivedBy: "", warehouseManager: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ supplier: row.supplier, items: String(row.items), receivedBy: row.receivedBy, warehouseManager: row.warehouseManager });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم الإذن" },
    { key: "date", label: "التاريخ" },
    { key: "supplier", label: "المورد" },
    { key: "items", label: "عدد الأصناف" },
    { key: "receivedBy", label: "مستلم البضاعة" },
    { key: "warehouseManager", label: "مسؤول المخزن" },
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
    if (!form.supplier || !form.receivedBy) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setReceipts(receipts.map(r => r.id === editItem.id ? { ...r, supplier: form.supplier, items: Number(form.items) || 0, receivedBy: form.receivedBy, warehouseManager: form.warehouseManager } : r));
      toast.success("تم تعديل إذن الاستلام");
    } else {
      setReceipts([{
        id: `REC-${String(receipts.length + 1).padStart(3, "0")}`,
        date: new Date().toISOString().split("T")[0],
        supplier: form.supplier, items: Number(form.items) || 0,
        receivedBy: form.receivedBy, warehouseManager: form.warehouseManager, status: "pending",
      }, ...receipts]);
      toast.success("تم إضافة إذن الاستلام");
    }
    setOpen(false); setEditItem(null);
    setForm({ supplier: "", items: "", receivedBy: "", warehouseManager: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ supplier: "", items: "", receivedBy: "", warehouseManager: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="أذون الاستلام" subtitle="إدارة أذون استلام البضاعة بالمخزن" actionLabel="إذن استلام جديد" onAction={openAdd} onPrint={() => printTable({ title: "أذون الاستلام", columns, data: receipts })} />
      <DataTable columns={columns} data={receipts} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل إذن الاستلام" : "إذن استلام جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>المورد</Label><Input value={form.supplier} onChange={e => setForm({...form, supplier: e.target.value})} /></div>
            <div><Label>عدد الأصناف</Label><Input type="number" value={form.items} onChange={e => setForm({...form, items: e.target.value})} /></div>
            <div><Label>مستلم البضاعة</Label><Input value={form.receivedBy} onChange={e => setForm({...form, receivedBy: e.target.value})} /></div>
            <div><Label>مسؤول المخزن</Label><Input value={form.warehouseManager} onChange={e => setForm({...form, warehouseManager: e.target.value})} /></div>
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
            setReceipts(receipts.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
