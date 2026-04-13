import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialSuppliers = [
  { id: "SUP-001", name: "Guangzhou Trading Co.", country: "الصين", phone: "+86 20 1234", currency: "USD", balance: "125,000", status: "active" },
  { id: "SUP-002", name: "Istanbul Metals Ltd.", country: "تركيا", phone: "+90 212 5678", currency: "EUR", balance: "85,000", status: "active" },
  { id: "SUP-003", name: "Mumbai Exports Pvt.", country: "الهند", phone: "+91 22 9012", currency: "USD", balance: "42,000", status: "active" },
  { id: "SUP-004", name: "Milan Fashion Group", country: "إيطاليا", phone: "+39 02 3456", currency: "EUR", balance: "0", status: "inactive" },
];

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [form, setForm] = useState({ name: "", country: "", phone: "", currency: "USD" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ name: row.name, country: row.country, phone: row.phone, currency: row.currency });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "كود المورد" },
    { key: "name", label: "الاسم" },
    { key: "country", label: "البلد" },
    { key: "phone", label: "الهاتف" },
    { key: "currency", label: "العملة" },
    { key: "balance", label: "الرصيد" },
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
    if (!form.name) { toast.error("يرجى ملء الاسم"); return; }
    if (editItem) {
      setSuppliers(suppliers.map(s => s.id === editItem.id ? { ...s, ...form } : s));
      toast.success("تم تعديل بيانات المورد");
    } else {
      setSuppliers([{ id: `SUP-${String(suppliers.length + 1).padStart(3, "0")}`, ...form, balance: "0", status: "active" }, ...suppliers]);
      toast.success("تم إضافة المورد");
    }
    setOpen(false); setEditItem(null); setForm({ name: "", country: "", phone: "", currency: "USD" });
  };

  const openAdd = () => { setEditItem(null); setForm({ name: "", country: "", phone: "", currency: "USD" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الموردين" subtitle="إدارة الموردين الخارجيين" actionLabel="مورد جديد" onAction={openAdd} onPrint={() => printTable({ title: "الموردين", columns, data: suppliers })} />
      <DataTable columns={columns} data={suppliers} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل المورد - {reviewItem?.name}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "كود المورد", value: reviewItem.id },
                { label: "الاسم", value: reviewItem.name },
                { label: "البلد", value: reviewItem.country },
                { label: "الهاتف", value: reviewItem.phone },
                { label: "العملة", value: reviewItem.currency },
                { label: "الرصيد", value: `${reviewItem.balance} ${reviewItem.currency}` },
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
          <DialogHeader><DialogTitle>{editItem ? "تعديل بيانات المورد" : "إضافة مورد جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>الاسم</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div><Label>البلد</Label><Input value={form.country} onChange={e => setForm({...form, country: e.target.value})} /></div>
            <div><Label>الهاتف</Label><Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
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
            setSuppliers(suppliers.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
