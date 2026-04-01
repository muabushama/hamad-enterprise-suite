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

const initialInvoices = [
  { id: "PO-001", supplier: "مورد صيني - Guangzhou Trading", currency: "USD", amount: "25,000", amountEGP: "1,225,000", date: "2026-03-20", shippingType: "FOB", status: "paid" },
  { id: "PO-002", supplier: "مورد تركي - Istanbul Metals", currency: "EUR", amount: "18,500", amountEGP: "985,000", date: "2026-03-15", shippingType: "EX WORK", status: "partial" },
  { id: "PO-003", supplier: "مورد هندي - Mumbai Exports", currency: "USD", amount: "42,000", amountEGP: "2,058,000", date: "2026-03-10", shippingType: "CIF", status: "unpaid" },
];

const columns = [
  { key: "id", label: "رقم الفاتورة" },
  { key: "supplier", label: "المورد" },
  { key: "currency", label: "العملة" },
  { key: "amount", label: "المبلغ" },
  { key: "amountEGP", label: "بالجنيه المصري" },
  { key: "shippingType", label: "نوع الشحن" },
  { key: "date", label: "التاريخ" },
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

export default function PurchaseInvoicesPage() {
  const [invoices, setInvoices] = useState(initialInvoices);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ supplier: "", currency: "USD", amount: "", shippingType: "FOB" });

  const handleAdd = () => {
    if (!form.supplier || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    const rate = form.currency === "USD" ? 49 : form.currency === "EUR" ? 53 : 0.59;
    setInvoices([{
      id: `PO-${String(invoices.length + 1).padStart(3, "0")}`,
      supplier: form.supplier, currency: form.currency, amount: form.amount,
      amountEGP: String(Math.round(Number(form.amount) * rate).toLocaleString()),
      date: new Date().toISOString().split("T")[0], shippingType: form.shippingType, status: "unpaid",
    }, ...invoices]);
    setOpen(false);
    toast.success("تم إضافة فاتورة الشراء");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="فواتير الشراء" subtitle="إدارة فواتير المشتريات والاستيراد" actionLabel="فاتورة شراء جديدة" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={invoices} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>فاتورة شراء جديدة</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>المورد</Label><Input value={form.supplier} onChange={e => setForm({...form, supplier: e.target.value})} /></div>
            <div><Label>العملة</Label>
              <Select value={form.currency} onValueChange={v => setForm({...form, currency: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="USD">دولار أمريكي</SelectItem><SelectItem value="EUR">يورو</SelectItem><SelectItem value="CNY">يوان صيني</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>نوع الشحن</Label>
              <Select value={form.shippingType} onValueChange={v => setForm({...form, shippingType: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="FOB">FOB</SelectItem><SelectItem value="CIF">CIF</SelectItem><SelectItem value="EX WORK">EX WORK</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
