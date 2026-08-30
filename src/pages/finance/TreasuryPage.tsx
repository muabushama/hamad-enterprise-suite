import { useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { DataTable } from "@/components/DataTable";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { DollarSign, TrendingUp, TrendingDown, ArrowUpLeft, ArrowDownLeft, Edit, Trash2, Printer } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { createPaymentJournal, createReceiptJournal, getAccountCurrentBalanceRaw } from "@/lib/journalEntries";
import { usePersistentRows } from "@/hooks/usePersistentRows";

type TreasuryRow = {
  id: string;
  type: "وارد" | "صادر";
  description: string;
  amount: string;
  date: string;
  by: string;
  payVia: "cash" | "bank";
};

const initialTransactions: TreasuryRow[] = [
  { id: "TXN-001", type: "وارد", description: "تحصيل فاتورة INV-001", amount: "45,000 ج.م", date: "2026-03-28", by: "أحمد محمد", payVia: "bank" },
  { id: "TXN-002", type: "صادر", description: "مصاريف شحن SHP-002", amount: "15,000 ج.م", date: "2026-03-27", by: "المحاسب", payVia: "cash" },
  { id: "TXN-003", type: "وارد", description: "تحصيل فاتورة INV-004", amount: "89,200 ج.م", date: "2026-03-26", by: "أحمد محمد", payVia: "bank" },
];

function parseAmount(s: string): number {
  return Number(s.replace(/[^\d]/g, "")) || 0;
}

export default function TreasuryPage() {
  const [transactions, setTransactions] = usePersistentRows<TreasuryRow>("erp_treasury_transactions_v1", initialTransactions);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<TreasuryRow | null>(null);
  const [form, setForm] = useState({
    type: "وارد" as "وارد" | "صادر",
    description: "",
    amount: "",
    by: "",
    payVia: "bank" as "cash" | "bank",
  });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<TreasuryRow | null>(null);

  const cashBalance = useMemo(() => {
    // يشمل الرصيد الافتتاحي + حركة القيود لحسابات النقدية (صندوق/بنوك)
    return ["1461", "1462", "1463"].reduce(
      (sum, code) => sum + getAccountCurrentBalanceRaw(code),
      0
    );
  }, [transactions]);

  const monthIn = useMemo(
    () => transactions.filter((t) => t.type === "وارد").reduce((s, t) => s + parseAmount(t.amount), 0),
    [transactions]
  );
  const monthOut = useMemo(
    () => transactions.filter((t) => t.type === "صادر").reduce((s, t) => s + parseAmount(t.amount), 0),
    [transactions]
  );

  const openEdit = (row: TreasuryRow) => {
    setEditItem(row);
    setForm({
      type: row.type,
      description: row.description,
      amount: row.amount.replace(/[^\d]/g, ""),
      by: row.by,
      payVia: row.payVia,
    });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم العملية" },
    {
      key: "type",
      label: "النوع",
      render: (v: string) => (
        <span className={`flex items-center gap-1 font-medium ${v === "وارد" ? "text-success" : "text-destructive"}`}>
          {v === "وارد" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpLeft className="h-4 w-4" />}{v}
        </span>
      ),
    },
    { key: "description", label: "الوصف" },
    { key: "amount", label: "المبلغ" },
    { key: "date", label: "التاريخ" },
    { key: "by", label: "بواسطة" },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: TreasuryRow) => (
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
      setTransactions(transactions.map((t) => t.id === editItem.id ? {
        ...t,
        type: form.type,
        description: form.description,
        amount: `${amountNum.toLocaleString("ar-EG")} ج.م`,
        by: form.by,
        payVia: form.payVia,
      } : t));
      toast.success("تم تعديل العملية");
    } else {
      const newId = `TXN-${String(transactions.length + 1).padStart(3, "0")}`;
      try {
        if (form.type === "وارد") {
          createReceiptJournal(newId, form.description, amountNum, form.payVia);
        } else {
          createPaymentJournal(newId, form.description, amountNum, form.payVia);
        }
        setTransactions([{
          id: newId,
          type: form.type,
          description: form.description,
          amount: `${amountNum.toLocaleString("ar-EG")} ج.م`,
          date: new Date().toISOString().split("T")[0],
          by: form.by,
          payVia: form.payVia,
        }, ...transactions]);
        toast.success("تم تسجيل العملية وترحيل القيد المحاسبي");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "تعذر ترحيل القيد");
      }
    }
    setOpen(false);
    setEditItem(null);
    setForm({ type: "وارد", description: "", amount: "", by: "", payVia: "bank" });
  };

  const openAdd = () => {
    setEditItem(null);
    setForm({ type: "وارد", description: "", amount: "", by: "", payVia: "bank" });
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الخزينة" subtitle="تدفقات نقدية مرتبطة بحسابات 146 (صندوق/بنك)" actionLabel="عملية جديدة" onAction={openAdd} onPrint={() => printTable({ title: "الخزينة", columns, data: transactions })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="رصيد النقدية (146)" value={`${Math.round(cashBalance).toLocaleString("ar-EG")} ج.م`} icon={DollarSign} iconColor="bg-success/10 text-success" />
        <StatCard title="الوارد (مسجّل)" value={`${Math.round(monthIn).toLocaleString("ar-EG")} ج.م`} icon={TrendingUp} iconColor="bg-info/10 text-info" />
        <StatCard title="الصادر (مسجّل)" value={`${Math.round(monthOut).toLocaleString("ar-EG")} ج.م`} icon={TrendingDown} iconColor="bg-warning/10 text-warning" />
      </div>
      <DataTable columns={columns} data={transactions} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل العملية" : "عملية خزينة جديدة"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>النوع</Label>
              <Select value={form.type} onValueChange={(v: "وارد" | "صادر") => setForm({ ...form, type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="وارد">وارد (قبض)</SelectItem>
                  <SelectItem value="صادر">صادر (صرف)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>عبر</Label>
              <Select value={form.payVia} onValueChange={(v: "cash" | "bank") => setForm({ ...form, payVia: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank">البنك (1462)</SelectItem>
                  <SelectItem value="cash">الصندوق (1461)</SelectItem>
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
            setTransactions(transactions.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
