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

const initialExpenses = [
  { id: "EXP-001", category: "إيجارات", description: "إيجار مخزن رئيسي", amount: "25,000 ج.م", date: "2026-03-25", by: "المحاسب" },
  { id: "EXP-002", category: "رواتب", description: "رواتب شهر مارس", amount: "180,000 ج.م", date: "2026-03-25", by: "المدير المالي" },
  { id: "EXP-003", category: "نقل", description: "مصاريف نقل بضاعة", amount: "8,500 ج.م", date: "2026-03-24", by: "المحاسب" },
  { id: "EXP-004", category: "صيانة", description: "صيانة سيارة نقل", amount: "3,200 ج.م", date: "2026-03-22", by: "المحاسب" },
];

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState(initialExpenses);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ category: "إيجارات", description: "", amount: "", by: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ category: row.category, description: row.description, amount: row.amount.replace(/[^\d]/g, ""), by: row.by });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم" },
    { key: "category", label: "التصنيف" },
    { key: "description", label: "الوصف" },
    { key: "amount", label: "المبلغ" },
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
    if (!form.description || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setExpenses(expenses.map(ex => ex.id === editItem.id ? {
        ...ex, category: form.category, description: form.description,
        amount: `${Number(form.amount).toLocaleString()} ج.م`, by: form.by,
      } : ex));
      toast.success("تم تعديل المصروف");
    } else {
      setExpenses([{
        id: `EXP-${String(expenses.length + 1).padStart(3, "0")}`,
        category: form.category, description: form.description,
        amount: `${Number(form.amount).toLocaleString()} ج.م`,
        date: new Date().toISOString().split("T")[0], by: form.by,
      }, ...expenses]);
      toast.success("تم تسجيل المصروف");
    }
    setOpen(false); setEditItem(null);
    setForm({ category: "إيجارات", description: "", amount: "", by: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ category: "إيجارات", description: "", amount: "", by: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="المصروفات" subtitle="إدارة المصروفات العامة والتشغيلية" actionLabel="مصروف جديد" onAction={openAdd} onPrint={() => printTable({ title: "المصروفات", columns, data: expenses })} />
      <DataTable columns={columns} data={expenses} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل المصروف" : "مصروف جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>التصنيف</Label>
              <Select value={form.category} onValueChange={v => setForm({...form, category: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="إيجارات">إيجارات</SelectItem><SelectItem value="رواتب">رواتب</SelectItem>
                  <SelectItem value="نقل">نقل</SelectItem><SelectItem value="صيانة">صيانة</SelectItem>
                  <SelectItem value="كهرباء ومياه">كهرباء ومياه</SelectItem><SelectItem value="أخرى">أخرى</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>الوصف</Label><Input value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
            <div><Label>بواسطة</Label><Input value={form.by} onChange={e => setForm({...form, by: e.target.value})} /></div>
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
            setExpenses(expenses.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
