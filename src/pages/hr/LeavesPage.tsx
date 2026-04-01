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

const initialLeaves = [
  { id: 1, name: "أحمد محمد", type: "سنوية", from: "2026-04-01", to: "2026-04-05", days: 5, status: "pending" },
  { id: 2, name: "سارة محمد", type: "مرضية", from: "2026-03-28", to: "2026-03-29", days: 2, status: "completed" },
  { id: 3, name: "عمر حسين", type: "سنوية", from: "2026-04-10", to: "2026-04-15", days: 6, status: "pending" },
];

const columns = [
  { key: "name", label: "الموظف" },
  { key: "type", label: "نوع الإجازة" },
  { key: "from", label: "من" },
  { key: "to", label: "إلى" },
  { key: "days", label: "عدد الأيام" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function LeavesPage() {
  const [leaves, setLeaves] = useState(initialLeaves);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", type: "سنوية", from: "", to: "" });

  const handleAdd = () => {
    if (!form.name || !form.from || !form.to) { toast.error("يرجى ملء جميع الحقول"); return; }
    const days = Math.ceil((new Date(form.to).getTime() - new Date(form.from).getTime()) / 86400000) + 1;
    setLeaves([{
      id: leaves.length + 1, name: form.name, type: form.type,
      from: form.from, to: form.to, days, status: "pending",
    }, ...leaves]);
    setOpen(false);
    setForm({ name: "", type: "سنوية", from: "", to: "" });
    toast.success("تم تقديم طلب الإجازة");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الإجازات" subtitle="إدارة إجازات الموظفين - سنوية / مرضية" actionLabel="طلب إجازة" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={leaves} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>طلب إجازة</DialogTitle></DialogHeader>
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
          <DialogFooter><Button onClick={handleAdd}>تقديم الطلب</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
