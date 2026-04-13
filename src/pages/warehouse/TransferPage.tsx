import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialTransfers = [
  { id: "TRF-001", item: "محرك كهربائي 5HP", from: "الدور 1 - باكية A-01", to: "الدور 3 - باكية C-05", qty: 10, date: "2026-03-28", by: "محمد أحمد" },
  { id: "TRF-002", item: "كابل نحاس 16mm", from: "الدور 3 - باكية C-02", to: "الدور 1 - باكية A-10", qty: 100, date: "2026-03-27", by: "علي حسن" },
];

export default function TransferPage() {
  const [transfers, setTransfers] = useState(initialTransfers);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ item: "", fromFloor: "الدور 1", fromBay: "", toFloor: "الدور 2", toBay: "", qty: "", by: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    const fromParts = row.from.split(" - ");
    const toParts = row.to.split(" - ");
    setEditItem(row);
    setForm({ item: row.item, fromFloor: fromParts[0] || "", fromBay: fromParts[1] || "", toFloor: toParts[0] || "", toBay: toParts[1] || "", qty: String(row.qty), by: row.by });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم النقل" },
    { key: "item", label: "الصنف" },
    { key: "from", label: "من" },
    { key: "to", label: "إلى" },
    { key: "qty", label: "الكمية" },
    { key: "date", label: "التاريخ" },
    { key: "by", label: "بواسطة" },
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
    if (!form.item || !form.qty) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setTransfers(transfers.map(t => t.id === editItem.id ? {
        ...t, item: form.item, from: `${form.fromFloor} - ${form.fromBay}`,
        to: `${form.toFloor} - ${form.toBay}`, qty: Number(form.qty), by: form.by,
      } : t));
      toast.success("تم تعديل عملية النقل");
    } else {
      setTransfers([{
        id: `TRF-${String(transfers.length + 1).padStart(3, "0")}`,
        item: form.item, from: `${form.fromFloor} - ${form.fromBay}`,
        to: `${form.toFloor} - ${form.toBay}`, qty: Number(form.qty),
        date: new Date().toISOString().split("T")[0], by: form.by,
      }, ...transfers]);
      toast.success("تم نقل البضاعة");
    }
    setOpen(false); setEditItem(null);
    setForm({ item: "", fromFloor: "الدور 1", fromBay: "", toFloor: "الدور 2", toBay: "", qty: "", by: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ item: "", fromFloor: "الدور 1", fromBay: "", toFloor: "الدور 2", toBay: "", qty: "", by: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="نقل البضاعة" subtitle="نقل البضاعة بين الأدوار والباكيات داخل المخزن" actionLabel="نقل جديد" onAction={openAdd} onPrint={() => printTable({ title: "نقل البضاعة", columns, data: transfers })} />
      <DataTable columns={columns} data={transfers} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{editItem ? "تعديل عملية النقل" : "نقل بضاعة"}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2"><Label>الصنف</Label><Input value={form.item} onChange={e => setForm({...form, item: e.target.value})} /></div>
            <div><Label>من - الدور</Label>
              <Select value={form.fromFloor} onValueChange={v => setForm({...form, fromFloor: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="الدور 1">الدور 1</SelectItem><SelectItem value="الدور 2">الدور 2</SelectItem><SelectItem value="الدور 3">الدور 3</SelectItem><SelectItem value="الدور 4">الدور 4</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>من - الباكية</Label><Input value={form.fromBay} onChange={e => setForm({...form, fromBay: e.target.value})} placeholder="مثال: A-01" /></div>
            <div><Label>إلى - الدور</Label>
              <Select value={form.toFloor} onValueChange={v => setForm({...form, toFloor: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="الدور 1">الدور 1</SelectItem><SelectItem value="الدور 2">الدور 2</SelectItem><SelectItem value="الدور 3">الدور 3</SelectItem><SelectItem value="الدور 4">الدور 4</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>إلى - الباكية</Label><Input value={form.toBay} onChange={e => setForm({...form, toBay: e.target.value})} placeholder="مثال: C-05" /></div>
            <div><Label>الكمية</Label><Input type="number" value={form.qty} onChange={e => setForm({...form, qty: e.target.value})} /></div>
            <div><Label>بواسطة</Label><Input value={form.by} onChange={e => setForm({...form, by: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "تنفيذ النقل"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setTransfers(transfers.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
