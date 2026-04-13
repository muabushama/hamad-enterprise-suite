import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialCustoms = [
  { id: "CUS-001", shipment: "SHP-002", customsDuty: "45,000", taxes: "28,000", form4: "مكتمل", importCard: "2.5%", otherFees: "5,000", total: "78,000", status: "pending" },
  { id: "CUS-002", shipment: "SHP-003", customsDuty: "62,000", taxes: "38,000", form4: "مكتمل", importCard: "2.5%", otherFees: "8,000", total: "108,000", status: "completed" },
];

export default function CustomsPage() {
  const [customs, setCustoms] = useState(initialCustoms);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [form, setForm] = useState({ shipment: "", customsDuty: "", taxes: "", importCard: "2.5", otherFees: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ shipment: row.shipment, customsDuty: row.customsDuty.replace(/,/g, ""), taxes: row.taxes.replace(/,/g, ""), importCard: row.importCard.replace("%", ""), otherFees: row.otherFees.replace(/,/g, "") });
    setOpen(true);
  };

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
    if (!form.shipment || !form.customsDuty) { toast.error("يرجى ملء جميع الحقول"); return; }
    const total = Number(form.customsDuty) + Number(form.taxes) + Number(form.otherFees);
    if (editItem) {
      setCustoms(customs.map(c => c.id === editItem.id ? { ...c, shipment: form.shipment, customsDuty: form.customsDuty, taxes: form.taxes, importCard: `${form.importCard}%`, otherFees: form.otherFees, total: String(total) } : c));
      toast.success("تم تعديل الإفراج الجمركي");
    } else {
      setCustoms([{
        id: `CUS-${String(customs.length + 1).padStart(3, "0")}`, shipment: form.shipment, customsDuty: form.customsDuty,
        taxes: form.taxes, form4: "قيد المراجعة", importCard: `${form.importCard}%`, otherFees: form.otherFees, total: String(total), status: "pending",
      }, ...customs]);
      toast.success("تم إضافة إفراج جمركي");
    }
    setOpen(false); setEditItem(null); setForm({ shipment: "", customsDuty: "", taxes: "", importCard: "2.5", otherFees: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ shipment: "", customsDuty: "", taxes: "", importCard: "2.5", otherFees: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الجمارك والإفراج" subtitle="إدارة الإفراج الجمركي والضرائب ونموذج 4" actionLabel="إفراج جديد" onAction={openAdd} onPrint={() => printTable({ title: "الجمارك والإفراج", columns, data: customs })} />
      <DataTable columns={columns} data={customs} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الإفراج - {reviewItem?.id}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "رقم الإفراج", value: reviewItem.id },
                { label: "رقم الشحنة", value: reviewItem.shipment },
                { label: "الرسوم الجمركية", value: `${reviewItem.customsDuty} ج.م` },
                { label: "الضرائب", value: `${reviewItem.taxes} ج.م` },
                { label: "نموذج 4", value: reviewItem.form4 },
                { label: "البطاقة الاستيرادية", value: reviewItem.importCard },
                { label: "مصاريف أخرى", value: `${reviewItem.otherFees} ج.م` },
                { label: "الإجمالي", value: `${reviewItem.total} ج.م` },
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
          <DialogHeader><DialogTitle>{editItem ? "تعديل الإفراج الجمركي" : "إفراج جمركي جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>رقم الشحنة</Label><Input value={form.shipment} onChange={e => setForm({...form, shipment: e.target.value})} placeholder="SHP-XXX" /></div>
            <div><Label>الرسوم الجمركية</Label><Input type="number" value={form.customsDuty} onChange={e => setForm({...form, customsDuty: e.target.value})} /></div>
            <div><Label>الضرائب</Label><Input type="number" value={form.taxes} onChange={e => setForm({...form, taxes: e.target.value})} /></div>
            <div><Label>نسبة البطاقة الاستيرادية %</Label><Input type="number" value={form.importCard} onChange={e => setForm({...form, importCard: e.target.value})} /></div>
            <div><Label>مصاريف أخرى</Label><Input type="number" value={form.otherFees} onChange={e => setForm({...form, otherFees: e.target.value})} /></div>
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
            setCustoms(customs.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
