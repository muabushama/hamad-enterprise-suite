import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye } from "lucide-react";
import { toast } from "sonner";

const initialQuotes = [
  { id: "Q-001", customer: "شركة النور", amount: "95,000 ج.م", date: "2026-03-28", validUntil: "2026-04-15", status: "pending" },
  { id: "Q-002", customer: "مؤسسة الأمل", amount: "250,000 ج.م", date: "2026-03-25", validUntil: "2026-04-10", status: "completed" },
  { id: "Q-003", customer: "محلات السلام", amount: "18,000 ج.م", date: "2026-03-20", validUntil: "2026-04-05", status: "cancelled" },
];

const columns = [
  { key: "id", label: "رقم العرض" },
  { key: "customer", label: "العميل" },
  { key: "amount", label: "المبلغ" },
  { key: "date", label: "التاريخ" },
  { key: "validUntil", label: "صالح حتى" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
  { key: "actions", label: "إجراءات", render: () => <Button variant="ghost" size="icon" className="h-8 w-8"><Eye className="h-4 w-4" /></Button> },
];

export default function QuotesPage() {
  const [quotes, setQuotes] = useState(initialQuotes);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ customer: "", amount: "", validUntil: "" });

  const handleAdd = () => {
    if (!form.customer || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    setQuotes([{
      id: `Q-${String(quotes.length + 1).padStart(3, "0")}`,
      customer: form.customer, amount: `${form.amount} ج.م`,
      date: new Date().toISOString().split("T")[0],
      validUntil: form.validUntil || new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0],
      status: "pending",
    }, ...quotes]);
    setOpen(false);
    setForm({ customer: "", amount: "", validUntil: "" });
    toast.success("تم إضافة عرض السعر");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="عروض الأسعار" subtitle="إدارة عروض الأسعار المقدمة للعملاء" actionLabel="عرض سعر جديد" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={quotes} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>عرض سعر جديد</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} placeholder="اسم العميل" /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} placeholder="المبلغ بالجنيه" /></div>
            <div><Label>صالح حتى</Label><Input type="date" value={form.validUntil} onChange={e => setForm({...form, validUntil: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة العرض</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
