import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialEmployees = [
  { id: "EMP-001", name: "أحمد محمد علي", department: "المبيعات", position: "مندوب مبيعات", phone: "01012345678", salary: "8,000", joinDate: "2024-01-15", status: "active" },
  { id: "EMP-002", name: "محمود حسن إبراهيم", department: "المخازن", position: "مسؤول مخزن", phone: "01112345678", salary: "7,500", joinDate: "2023-06-01", status: "active" },
  { id: "EMP-003", name: "خالد أحمد محمد", department: "المشتريات", position: "مسؤول مشتريات", phone: "01212345678", salary: "9,000", joinDate: "2023-03-15", status: "active" },
  { id: "EMP-004", name: "سارة محمد علي", department: "المحاسبة", position: "محاسبة", phone: "01512345678", salary: "8,500", joinDate: "2024-02-01", status: "active" },
  { id: "EMP-005", name: "عمر حسين", department: "المخازن", position: "عامل مخزن", phone: "01012345999", salary: "5,000", joinDate: "2025-01-01", status: "active" },
];

export default function EmployeesPage() {
  const [employees, setEmployees] = useState(initialEmployees);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [form, setForm] = useState({ name: "", department: "المبيعات", position: "", phone: "", salary: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ name: row.name, department: row.department, position: row.position, phone: row.phone, salary: row.salary.replace(/,/g, "") });
    setOpen(true);
  };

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
      key: "actions", label: "إجراءات", render: (_: any, row: any) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewItem(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (!form.name) { toast.error("يرجى ملء الاسم"); return; }
    if (editItem) {
      setEmployees(employees.map(emp => emp.id === editItem.id ? { ...emp, ...form } : emp));
      toast.success("تم تعديل بيانات الموظف");
    } else {
      setEmployees([{ id: `EMP-${String(employees.length + 1).padStart(3, "0")}`, ...form, joinDate: new Date().toISOString().split("T")[0], status: "active" }, ...employees]);
      toast.success("تم إضافة الموظف");
    }
    setOpen(false); setEditItem(null);
  };

  const openAdd = () => { setEditItem(null); setForm({ name: "", department: "المبيعات", position: "", phone: "", salary: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الموظفين" subtitle="إدارة بيانات الموظفين والملفات الشخصية" actionLabel="موظف جديد" onAction={openAdd} onPrint={() => printTable({ title: "الموظفين", columns, data: employees })} />
      <DataTable columns={columns} data={employees} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>ملف الموظف - {reviewItem?.name}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "كود الموظف", value: reviewItem.id },
                { label: "الاسم", value: reviewItem.name },
                { label: "القسم", value: reviewItem.department },
                { label: "الوظيفة", value: reviewItem.position },
                { label: "الهاتف", value: reviewItem.phone },
                { label: "الراتب", value: `${reviewItem.salary} ج.م` },
                { label: "تاريخ التعيين", value: reviewItem.joinDate },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span className="text-sm font-medium">{value}</span>
                </div>
              ))}
              <div className="flex justify-between items-center py-2">
                <span className="text-sm text-muted-foreground">الحالة</span>
                <StatusBadge status={reviewItem.status} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل بيانات الموظف" : "إضافة موظف جديد"}</DialogTitle></DialogHeader>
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
            setEmployees(employees.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
