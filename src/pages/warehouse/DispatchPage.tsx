import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const initialDispatches = [
  { id: "DSP-001", date: "2026-03-28", invoice: "INV-001", items: 12, preparedBy: "سامي خالد", approvedBy: "المدير", status: "completed" },
  { id: "DSP-002", date: "2026-03-27", invoice: "INV-002", items: 8, preparedBy: "محمد أحمد", approvedBy: "المدير", status: "pending" },
];

const columns = [
  { key: "id", label: "رقم الإذن" },
  { key: "date", label: "التاريخ" },
  { key: "invoice", label: "رقم الفاتورة" },
  { key: "items", label: "عدد الأصناف" },
  { key: "preparedBy", label: "التجهيز بواسطة" },
  { key: "approvedBy", label: "الاعتماد" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function DispatchPage() {
  const [dispatches, setDispatches] = useState(initialDispatches);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ invoice: "", items: "", preparedBy: "", approvedBy: "" });

  const handleAdd = () => {
    if (!form.invoice || !form.preparedBy) { toast.error("يرجى ملء جميع الحقول"); return; }
    setDispatches([{
      id: `DSP-${String(dispatches.length + 1).padStart(3, "0")}`,
      date: new Date().toISOString().split("T")[0],
      invoice: form.invoice, items: Number(form.items) || 0,
      preparedBy: form.preparedBy, approvedBy: form.approvedBy, status: "pending",
    }, ...dispatches]);
    setOpen(false);
    setForm({ invoice: "", items: "", preparedBy: "", approvedBy: "" });
    toast.success("تم إضافة إذن الصرف");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="أذون الصرف" subtitle="إدارة أذون صرف البضاعة من المخزن" actionLabel="إذن صرف جديد" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={dispatches} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>إذن صرف جديد</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>رقم الفاتورة</Label><Input value={form.invoice} onChange={e => setForm({...form, invoice: e.target.value})} placeholder="INV-XXX" /></div>
            <div><Label>عدد الأصناف</Label><Input type="number" value={form.items} onChange={e => setForm({...form, items: e.target.value})} /></div>
            <div><Label>التجهيز بواسطة</Label><Input value={form.preparedBy} onChange={e => setForm({...form, preparedBy: e.target.value})} /></div>
            <div><Label>الاعتماد</Label><Input value={form.approvedBy} onChange={e => setForm({...form, approvedBy: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
