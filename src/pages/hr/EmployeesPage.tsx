import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit } from "lucide-react";
import { toast } from "sonner";

const initialEmployees = [
  { id: "EMP-001", name: "أحمد محمد علي", department: "المبيعات", position: "مندوب مبيعات", phone: "01012345678", salary: "8,000", joinDate: "2024-01-15", status: "active" },
  { id: "EMP-002", name: "محمود حسن إبراهيم", department: "المخازن", position: "مسؤول مخزن", phone: "01112345678", salary: "7,500", joinDate: "2023-06-01", status: "active" },
  { id: "EMP-003", name: "خالد أحمد محمد", department: "المشتريات", position: "مسؤول مشتريات", phone: "01212345678", salary: "9,000", joinDate: "2023-03-15", status: "active" },
  { id: "EMP-004", name: "سارة محمد علي", department: "المحاسبة", position: "محاسبة", phone: "01512345678", salary: "8,500", joinDate: "2024-02-01", status: "active" },
  { id: "EMP-005", name: "عمر حسين", department: "المخازن", position: "عامل مخزن", phone: "01012345999", salary: "5,000", joinDate: "2025-01-01", status: "active" },
];

const columns = [
  { key: "id", label: "كود الموظف" },
  { key: "name", label: "الاسم" },
  { key: "department", label: "القسم" },
  { key: "position", label: "الوظيفة" },
  { key: "phone", label: "الهاتف" },
  { key: "salary", label: "الراتب (ج.م)" },
  { key: "joinDate", label: "تاريخ التعيين" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
  {
    key: "actions", label: "إجراءات", render: () => (
      <div className="flex gap-1">
        <Button variant="ghost" size="icon" className="h-8 w-8"><Eye className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8"><Edit className="h-4 w-4" /></Button>
      </div>
    )
  },
];

export default function EmployeesPage() {
  const [employees, setEmployees] = useState(initialEmployees);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", department: "المبيعات", position: "", phone: "", salary: "" });

  const handleAdd = () => {
    if (!form.name) { toast.error("يرجى ملء الاسم"); return; }
    setEmployees([{
      id: `EMP-${String(employees.length + 1).padStart(3, "0")}`,
      ...form, joinDate: new Date().toISOString().split("T")[0], status: "active",
    }, ...employees]);
    setOpen(false);
    setForm({ name: "", department: "المبيعات", position: "", phone: "", salary: "" });
    toast.success("تم إضافة الموظف");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الموظفين" subtitle="إدارة بيانات الموظفين والملفات الشخصية" actionLabel="موظف جديد" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={employees} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>إضافة موظف جديد</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>الاسم</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div><Label>القسم</Label>
              <Select value={form.department} onValueChange={v => setForm({...form, department: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="المبيعات">المبيعات</SelectItem><SelectItem value="المشتريات">المشتريات</SelectItem>
                  <SelectItem value="المخازن">المخازن</SelectItem><SelectItem value="المحاسبة">المحاسبة</SelectItem>
                  <SelectItem value="الإدارة">الإدارة</SelectItem><SelectItem value="خدمة العملاء">خدمة العملاء</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>الوظيفة</Label><Input value={form.position} onChange={e => setForm({...form, position: e.target.value})} /></div>
            <div><Label>الهاتف</Label><Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
            <div><Label>الراتب</Label><Input type="number" value={form.salary} onChange={e => setForm({...form, salary: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
