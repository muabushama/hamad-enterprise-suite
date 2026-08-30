import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Edit, Trash2, Printer } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { createExpenseJournal } from "@/lib/journalEntries";
import { EXPENSE_CATEGORY_OPTIONS } from "@/lib/accountingOperations";
import { usePersistentRows } from "@/hooks/usePersistentRows";

type ExpenseRow = {
  id: string;
  category: string;
  description: string;
  amount: string;
  date: string;
  by: string;
  payFrom: "cash" | "bank";
};

const initialExpenses: ExpenseRow[] = [
  { id: "EXP-001", category: "إيجار", description: "إيجار مخزن رئيسي", amount: "25,000 ج.م", date: "2026-03-25", by: "المحاسب", payFrom: "cash" },
  { id: "EXP-002", category: "مرتبات", description: "رواتب شهر مارس", amount: "180,000 ج.م", date: "2026-03-25", by: "المدير المالي", payFrom: "bank" },
  { id: "EXP-003", category: "نقل وشحن", description: "مصاريف نقل بضاعة", amount: "8,500 ج.م", date: "2026-03-24", by: "المحاسب", payFrom: "cash" },
  { id: "EXP-004", category: "صيانة", description: "صيانة سيارة نقل", amount: "3,200 ج.م", date: "2026-03-22", by: "المحاسب", payFrom: "cash" },
];

export default function ExpensesPage() {
  const [expenses, setExpenses] = usePersistentRows<ExpenseRow>("erp_expenses_v1", initialExpenses);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<ExpenseRow | null>(null);
  const [form, setForm] = useState({
    category: "إيجار",
    description: "",
    amount: "",
    by: "",
    payFrom: "cash" as "cash" | "bank",
  });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<ExpenseRow | null>(null);

  const openEdit = (row: ExpenseRow) => {
    setEditItem(row);
    setForm({
      category: row.category,
      description: row.description,
      amount: row.amount.replace(/[^\d]/g, ""),
      by: row.by,
      payFrom: row.payFrom,
    });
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
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: ExpenseRow) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ),
    },
  ];

  const handleSave = () => {
    if (!form.description || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    const amountNum = Number(form.amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) { toast.error("المبلغ غير صالح"); return; }

    if (editItem) {
      try {
        createExpenseJournal(editItem.id, form.category, amountNum, form.payFrom);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "تعذر تحديث القيد");
        return;
      }
      setExpenses(expenses.map((ex) => ex.id === editItem.id ? {
        ...ex,
        category: form.category,
        description: form.description,
        amount: `${amountNum.toLocaleString("ar-EG")} ج.م`,
        by: form.by,
        payFrom: form.payFrom,
      } : ex));
      toast.success("تم تعديل المصروف وتحديث القيد المحاسبي");
    } else {
      const newId = `EXP-${String(expenses.length + 1).padStart(3, "0")}`;
      try {
        createExpenseJournal(newId, form.category, amountNum, form.payFrom);
        setExpenses([{
          id: newId,
          category: form.category,
          description: form.description,
          amount: `${amountNum.toLocaleString("ar-EG")} ج.م`,
          date: new Date().toISOString().split("T")[0],
          by: form.by,
          payFrom: form.payFrom,
        }, ...expenses]);
        toast.success("تم تسجيل المصروف وترحيل القيد المحاسبي");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "تعذر ترحيل القيد");
      }
    }
    setOpen(false);
    setEditItem(null);
    setForm({ category: "إيجار", description: "", amount: "", by: "", payFrom: "cash" });
  };

  const openAdd = () => {
    setEditItem(null);
    setForm({ category: "إيجار", description: "", amount: "", by: "", payFrom: "cash" });
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="المصروفات" subtitle="إدارة المصروفات مع ترحيل قيود تلقائية (5xx / 1461)" actionLabel="مصروف جديد" onAction={openAdd} onPrint={() => printTable({ title: "المصروفات", columns, data: expenses })} />
      <DataTable columns={columns} data={expenses} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل المصروف" : "مصروف جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>التصنيف</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORY_OPTIONS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الدفع من</Label>
              <Select value={form.payFrom} onValueChange={(v: "cash" | "bank") => setForm({ ...form, payFrom: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">الصندوق (1461)</SelectItem>
                  <SelectItem value="bank">البنك (1462)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>الوصف</Label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
            <div><Label>بواسطة</Label><Input value={form.by} onChange={(e) => setForm({ ...form, by: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "تسجيل وترحيل"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setExpenses(expenses.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
