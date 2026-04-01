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

const initialMaintenance = [
  { id: "MNT-001", asset: "سيارة نقل هيونداي", type: "صيانة دورية", cost: "3,200 ج.م", date: "2026-03-22", nextDate: "2026-06-22", status: "completed" },
  { id: "MNT-002", asset: "رافعة شوكية", type: "إصلاح طارئ", cost: "8,500 ج.م", date: "2026-03-20", nextDate: "-", status: "completed" },
  { id: "MNT-003", asset: "مكيفات المخزن", type: "صيانة دورية", cost: "2,000 ج.م", date: "2026-04-01", nextDate: "2026-07-01", status: "pending" },
];

const columns = [
  { key: "id", label: "رقم" },
  { key: "asset", label: "الأصل" },
  { key: "type", label: "نوع الصيانة" },
  { key: "cost", label: "التكلفة" },
  { key: "date", label: "التاريخ" },
  { key: "nextDate", label: "الصيانة القادمة" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function MaintenancePage() {
  const [maintenance, setMaintenance] = useState(initialMaintenance);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ asset: "", type: "صيانة دورية", cost: "", date: "", nextDate: "" });

  const handleAdd = () => {
    if (!form.asset || !form.cost) { toast.error("يرجى ملء جميع الحقول"); return; }
    setMaintenance([{
      id: `MNT-${String(maintenance.length + 1).padStart(3, "0")}`,
      asset: form.asset, type: form.type,
      cost: `${Number(form.cost).toLocaleString()} ج.م`,
      date: form.date || new Date().toISOString().split("T")[0],
      nextDate: form.nextDate || "-", status: "pending",
    }, ...maintenance]);
    setOpen(false);
    setForm({ asset: "", type: "صيانة دورية", cost: "", date: "", nextDate: "" });
    toast.success("تم تسجيل طلب الصيانة");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="إدارة الصيانة" subtitle="جدولة ومتابعة صيانة الأصول والمعدات" actionLabel="طلب صيانة" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={maintenance} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>طلب صيانة جديد</DialogTitle></DialogHeader>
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
          <DialogFooter><Button onClick={handleAdd}>تسجيل</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
