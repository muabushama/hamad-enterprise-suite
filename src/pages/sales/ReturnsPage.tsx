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

const initialReturns = [
  { id: "RET-001", invoice: "INV-002", customer: "مؤسسة الأمل", amount: "5,000 ج.م", date: "2026-03-28", reason: "عيب صناعة", status: "completed" },
  { id: "RET-002", invoice: "INV-004", customer: "شركة المستقبل", amount: "12,000 ج.م", date: "2026-03-25", reason: "خطأ في الطلب", status: "pending" },
];

const columns = [
  { key: "id", label: "رقم المرتجع" },
  { key: "invoice", label: "رقم الفاتورة" },
  { key: "customer", label: "العميل" },
  { key: "amount", label: "المبلغ" },
  { key: "reason", label: "السبب" },
  { key: "date", label: "التاريخ" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function ReturnsPage() {
  const [returns, setReturns] = useState(initialReturns);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ invoice: "", customer: "", amount: "", reason: "عيب صناعة" });

  const handleAdd = () => {
    if (!form.invoice || !form.customer || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    setReturns([{
      id: `RET-${String(returns.length + 1).padStart(3, "0")}`,
      invoice: form.invoice, customer: form.customer, amount: `${form.amount} ج.م`,
      date: new Date().toISOString().split("T")[0], reason: form.reason, status: "pending",
    }, ...returns]);
    setOpen(false);
    setForm({ invoice: "", customer: "", amount: "", reason: "عيب صناعة" });
    toast.success("تم إضافة المرتجع");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="المرتجعات" subtitle="إدارة مرتجعات المبيعات" actionLabel="مرتجع جديد" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={returns} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>مرتجع جديد</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>رقم الفاتورة</Label><Input value={form.invoice} onChange={e => setForm({...form, invoice: e.target.value})} placeholder="INV-XXX" /></div>
            <div><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
            <div><Label>السبب</Label>
              <Select value={form.reason} onValueChange={v => setForm({...form, reason: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="عيب صناعة">عيب صناعة</SelectItem>
                  <SelectItem value="خطأ في الطلب">خطأ في الطلب</SelectItem>
                  <SelectItem value="تلف أثناء الشحن">تلف أثناء الشحن</SelectItem>
                  <SelectItem value="أخرى">أخرى</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة المرتجع</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
