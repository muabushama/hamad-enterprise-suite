import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { DataTable } from "@/components/DataTable";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { DollarSign, TrendingUp, TrendingDown, ArrowUpLeft, ArrowDownLeft, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialTransactions = [
  { id: "TXN-001", type: "وارد", description: "تحصيل فاتورة INV-001", amount: "45,000 ج.م", date: "2026-03-28", by: "أحمد محمد" },
  { id: "TXN-002", type: "صادر", description: "مصاريف شحن SHP-002", amount: "15,000 ج.م", date: "2026-03-27", by: "المحاسب" },
  { id: "TXN-003", type: "وارد", description: "تحصيل فاتورة INV-004", amount: "89,200 ج.م", date: "2026-03-26", by: "أحمد محمد" },
  { id: "TXN-004", type: "صادر", description: "إيجار مخزن", amount: "25,000 ج.م", date: "2026-03-25", by: "المحاسب" },
  { id: "TXN-005", type: "صادر", description: "رواتب مارس", amount: "180,000 ج.م", date: "2026-03-25", by: "المدير المالي" },
];

export default function TreasuryPage() {
  const [transactions, setTransactions] = useState(initialTransactions);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ type: "وارد", description: "", amount: "", by: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ type: row.type, description: row.description, amount: row.amount.replace(/[^\d]/g, ""), by: row.by });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم العملية" },
    { key: "type", label: "النوع", render: (v: string) => (
      <span className={`flex items-center gap-1 font-medium ${v === "وارد" ? "text-success" : "text-destructive"}`}>
        {v === "وارد" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpLeft className="h-4 w-4" />}{v}
      </span>
    )},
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
      setTransactions(transactions.map(t => t.id === editItem.id ? {
        ...t, type: form.type, description: form.description,
        amount: `${Number(form.amount).toLocaleString()} ج.م`, by: form.by,
      } : t));
      toast.success("تم تعديل العملية");
    } else {
      setTransactions([{
        id: `TXN-${String(transactions.length + 1).padStart(3, "0")}`,
        type: form.type, description: form.description,
        amount: `${Number(form.amount).toLocaleString()} ج.م`,
        date: new Date().toISOString().split("T")[0], by: form.by,
      }, ...transactions]);
      toast.success("تم تسجيل العملية");
    }
    setOpen(false); setEditItem(null);
    setForm({ type: "وارد", description: "", amount: "", by: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ type: "وارد", description: "", amount: "", by: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الخزينة" subtitle="إدارة الخزينة والتدفقات النقدية" actionLabel="عملية جديدة" onAction={openAdd} onPrint={() => printTable({ title: "الخزينة", columns, data: transactions })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="رصيد الخزينة" value="2,340,000 ج.م" icon={DollarSign} iconColor="bg-success/10 text-success" />
        <StatCard title="الوارد (الشهر)" value="850,000 ج.م" icon={TrendingUp} iconColor="bg-info/10 text-info" />
        <StatCard title="الصادر (الشهر)" value="420,000 ج.م" icon={TrendingDown} iconColor="bg-warning/10 text-warning" />
      </div>
      <DataTable columns={columns} data={transactions} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل العملية" : "عملية خزينة جديدة"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>النوع</Label>
              <Select value={form.type} onValueChange={v => setForm({...form, type: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="وارد">وارد</SelectItem><SelectItem value="صادر">صادر</SelectItem></SelectContent>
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
            setTransactions(transactions.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
