import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";

const initialInvoices = [
  { id: "INV-001", customer: "شركة النور للتجارة", type: "جملة", amount: "45,000", date: "2026-03-28", status: "paid", items: 12 },
  { id: "INV-002", customer: "مؤسسة الأمل", type: "نصف جملة", amount: "128,500", date: "2026-03-27", status: "partial", items: 25 },
  { id: "INV-003", customer: "محلات السلام", type: "قطاعي", amount: "32,000", date: "2026-03-26", status: "unpaid", items: 8 },
  { id: "INV-004", customer: "شركة المستقبل", type: "جملة الجملة", amount: "89,200", date: "2026-03-25", status: "paid", items: 45 },
  { id: "INV-005", customer: "مصنع الإتقان", type: "ورش", amount: "215,000", date: "2026-03-24", status: "pending", items: 60 },
  { id: "INV-006", customer: "تجارة الخير", type: "جملة", amount: "67,800", date: "2026-03-23", status: "paid", items: 18 },
];

const columns = [
  { key: "id", label: "رقم الفاتورة" },
  { key: "customer", label: "العميل" },
  { key: "type", label: "نوع البيع" },
  { key: "items", label: "عدد الأصناف" },
  { key: "amount", label: "المبلغ (ج.م)" },
  { key: "date", label: "التاريخ" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
  {
    key: "actions", label: "إجراءات", render: (_: any, row: any) => (
      <div className="flex gap-1">
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary"><Eye className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary"><Edit className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
      </div>
    )
  },
];

export default function SalesInvoicesPage() {
  const [invoices, setInvoices] = useState(initialInvoices);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ customer: "", type: "جملة", amount: "" });

  const handleAdd = () => {
    if (!form.customer || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    const newInv = {
      id: `INV-${String(invoices.length + 1).padStart(3, "0")}`,
      customer: form.customer,
      type: form.type,
      amount: form.amount,
      date: new Date().toISOString().split("T")[0],
      status: "unpaid",
      items: 0,
    };
    setInvoices([newInv, ...invoices]);
    setOpen(false);
    setForm({ customer: "", type: "جملة", amount: "" });
    toast.success("تم إضافة الفاتورة بنجاح");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="فواتير البيع" subtitle="إدارة جميع فواتير البيع" actionLabel="فاتورة جديدة" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={invoices} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>فاتورة بيع جديدة</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} placeholder="اسم العميل" /></div>
            <div><Label>نوع البيع</Label>
              <Select value={form.type} onValueChange={v => setForm({...form, type: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="جملة">جملة</SelectItem>
                  <SelectItem value="نصف جملة">نصف جملة</SelectItem>
                  <SelectItem value="جملة الجملة">جملة الجملة</SelectItem>
                  <SelectItem value="قطاعي">قطاعي</SelectItem>
                  <SelectItem value="ورش">الورش</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} placeholder="المبلغ بالجنيه" /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة الفاتورة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
