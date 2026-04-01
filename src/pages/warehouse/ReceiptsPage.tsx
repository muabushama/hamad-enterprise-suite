import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const initialReceipts = [
  { id: "REC-001", date: "2026-03-28", supplier: "Guangzhou Trading", items: 5, receivedBy: "محمد أحمد", warehouseManager: "خالد إبراهيم", status: "completed" },
  { id: "REC-002", date: "2026-03-25", supplier: "Istanbul Metals", items: 3, receivedBy: "علي حسن", warehouseManager: "خالد إبراهيم", status: "pending" },
];

const columns = [
  { key: "id", label: "رقم الإذن" },
  { key: "date", label: "التاريخ" },
  { key: "supplier", label: "المورد" },
  { key: "items", label: "عدد الأصناف" },
  { key: "receivedBy", label: "مستلم البضاعة" },
  { key: "warehouseManager", label: "مسؤول المخزن" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function ReceiptsPage() {
  const [receipts, setReceipts] = useState(initialReceipts);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ supplier: "", items: "", receivedBy: "", warehouseManager: "" });

  const handleAdd = () => {
    if (!form.supplier || !form.receivedBy) { toast.error("يرجى ملء جميع الحقول"); return; }
    setReceipts([{
      id: `REC-${String(receipts.length + 1).padStart(3, "0")}`,
      date: new Date().toISOString().split("T")[0],
      supplier: form.supplier, items: Number(form.items) || 0,
      receivedBy: form.receivedBy, warehouseManager: form.warehouseManager, status: "pending",
    }, ...receipts]);
    setOpen(false);
    setForm({ supplier: "", items: "", receivedBy: "", warehouseManager: "" });
    toast.success("تم إضافة إذن الاستلام");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="أذون الاستلام" subtitle="إدارة أذون استلام البضاعة بالمخزن" actionLabel="إذن استلام جديد" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={receipts} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>إذن استلام جديد</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>المورد</Label><Input value={form.supplier} onChange={e => setForm({...form, supplier: e.target.value})} /></div>
            <div><Label>عدد الأصناف</Label><Input type="number" value={form.items} onChange={e => setForm({...form, items: e.target.value})} /></div>
            <div><Label>مستلم البضاعة</Label><Input value={form.receivedBy} onChange={e => setForm({...form, receivedBy: e.target.value})} /></div>
            <div><Label>مسؤول المخزن</Label><Input value={form.warehouseManager} onChange={e => setForm({...form, warehouseManager: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
