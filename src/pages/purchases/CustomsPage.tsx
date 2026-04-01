import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const initialCustoms = [
  { id: "CUS-001", shipment: "SHP-002", customsDuty: "45,000", taxes: "28,000", form4: "مكتمل", importCard: "2.5%", otherFees: "5,000", total: "78,000", status: "pending" },
  { id: "CUS-002", shipment: "SHP-003", customsDuty: "62,000", taxes: "38,000", form4: "مكتمل", importCard: "2.5%", otherFees: "8,000", total: "108,000", status: "completed" },
];

const columns = [
  { key: "id", label: "رقم الإفراج" },
  { key: "shipment", label: "رقم الشحنة" },
  { key: "customsDuty", label: "الرسوم الجمركية (ج.م)" },
  { key: "taxes", label: "الضرائب (ج.م)" },
  { key: "form4", label: "نموذج 4" },
  { key: "importCard", label: "نسبة البطاقة الاستيرادية" },
  { key: "otherFees", label: "مصاريف أخرى (ج.م)" },
  { key: "total", label: "الإجمالي (ج.م)" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function CustomsPage() {
  const [customs, setCustoms] = useState(initialCustoms);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ shipment: "", customsDuty: "", taxes: "", importCard: "2.5", otherFees: "" });

  const handleAdd = () => {
    if (!form.shipment || !form.customsDuty) { toast.error("يرجى ملء جميع الحقول"); return; }
    const total = Number(form.customsDuty) + Number(form.taxes) + Number(form.otherFees);
    setCustoms([{
      id: `CUS-${String(customs.length + 1).padStart(3, "0")}`,
      shipment: form.shipment, customsDuty: form.customsDuty, taxes: form.taxes,
      form4: "قيد المراجعة", importCard: `${form.importCard}%`, otherFees: form.otherFees,
      total: String(total), status: "pending",
    }, ...customs]);
    setOpen(false);
    setForm({ shipment: "", customsDuty: "", taxes: "", importCard: "2.5", otherFees: "" });
    toast.success("تم إضافة إفراج جمركي");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الجمارك والإفراج" subtitle="إدارة الإفراج الجمركي والضرائب ونموذج 4" actionLabel="إفراج جديد" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={customs} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>إفراج جمركي جديد</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>رقم الشحنة</Label><Input value={form.shipment} onChange={e => setForm({...form, shipment: e.target.value})} placeholder="SHP-XXX" /></div>
            <div><Label>الرسوم الجمركية</Label><Input type="number" value={form.customsDuty} onChange={e => setForm({...form, customsDuty: e.target.value})} /></div>
            <div><Label>الضرائب</Label><Input type="number" value={form.taxes} onChange={e => setForm({...form, taxes: e.target.value})} /></div>
            <div><Label>نسبة البطاقة الاستيرادية %</Label><Input type="number" value={form.importCard} onChange={e => setForm({...form, importCard: e.target.value})} /></div>
            <div><Label>مصاريف أخرى</Label><Input type="number" value={form.otherFees} onChange={e => setForm({...form, otherFees: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
