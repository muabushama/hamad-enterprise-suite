import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { UserCheck, Clock, AlertTriangle, Edit , Printer} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";

const initialAttendance = [
  { id: 1, name: "أحمد محمد", department: "المبيعات", checkIn: "08:05", checkOut: "17:00", status: "active", date: "2026-03-28" },
  { id: 2, name: "محمود حسن", department: "المخازن", checkIn: "08:30", checkOut: "17:15", status: "active", date: "2026-03-28" },
  { id: 3, name: "خالد أحمد", department: "المشتريات", checkIn: "09:15", checkOut: "-", status: "pending", date: "2026-03-28" },
  { id: 4, name: "سارة محمد", department: "المحاسبة", checkIn: "-", checkOut: "-", status: "inactive", date: "2026-03-28" },
];

export default function AttendancePage() {
  const [attendance, setAttendance] = useState(initialAttendance);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ checkIn: "", checkOut: "" });

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ checkIn: row.checkIn === "-" ? "" : row.checkIn, checkOut: row.checkOut === "-" ? "" : row.checkOut });
    setOpen(true);
  };

  const columns = [
    { key: "name", label: "الاسم" },
    { key: "department", label: "القسم" },
    { key: "date", label: "التاريخ" },
    { key: "checkIn", label: "الحضور" },
    { key: "checkOut", label: "الانصراف" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v === "active" ? "active" : v === "pending" ? "pending" : "inactive"} /> },
    {
      key: "actions", label: "إجراءات", render: (_: any, row: any) => (
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
      )
    },
  ];

  const handleSave = () => {
    if (!editItem) return;
    const status = form.checkIn && form.checkOut ? "active" : form.checkIn ? "pending" : "inactive";
    setAttendance(attendance.map(a => a.id === editItem.id ? {
      ...a, checkIn: form.checkIn || "-", checkOut: form.checkOut || "-", status,
    } : a));
    toast.success("تم تعديل بيانات الحضور");
    setOpen(false); setEditItem(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الحضور والانصراف" subtitle="تسجيل ومتابعة حضور وانصراف الموظفين" onPrint={() => printTable({ title: "الحضور والانصراف", columns, data: attendance })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="حاضرون اليوم" value={String(attendance.filter(a => a.status === "active").length)} icon={UserCheck} iconColor="bg-success/10 text-success" />
        <StatCard title="متأخرون" value={String(attendance.filter(a => a.status === "pending").length)} icon={Clock} iconColor="bg-warning/10 text-warning" />
        <StatCard title="غائبون" value={String(attendance.filter(a => a.status === "inactive").length)} icon={AlertTriangle} iconColor="bg-destructive/10 text-destructive" />
      </div>
      <DataTable columns={columns} data={attendance} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تعديل حضور {editItem?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>وقت الحضور</Label><Input type="time" value={form.checkIn} onChange={e => setForm({...form, checkIn: e.target.value})} /></div>
            <div><Label>وقت الانصراف</Label><Input type="time" value={form.checkOut} onChange={e => setForm({...form, checkOut: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>حفظ التعديلات</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
