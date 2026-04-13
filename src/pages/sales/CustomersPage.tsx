import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialCustomers = [
  { id: "C-001", name: "شركة النور للتجارة", type: "B2B", category: "جملة", phone: "01012345678", balance: "45,000", status: "active", salesperson: "أحمد محمد" },
  { id: "C-002", name: "مؤسسة الأمل", type: "B2B", category: "نصف جملة", phone: "01112345678", balance: "128,500", status: "active", salesperson: "محمود علي" },
  { id: "C-003", name: "محلات السلام", type: "B2C", category: "قطاعي", phone: "01212345678", balance: "0", status: "active", salesperson: "أحمد محمد" },
  { id: "C-004", name: "شركة المستقبل", type: "B2B", category: "جملة الجملة", phone: "01512345678", balance: "89,200", status: "inactive", salesperson: "خالد حسن" },
  { id: "C-005", name: "ورشة الفنون", type: "B2C", category: "ورش", phone: "01012345999", balance: "12,000", status: "active", salesperson: "محمود علي" },
];

export default function CustomersPage() {
  const [customers, setCustomers] = useState(initialCustomers);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [form, setForm] = useState({ name: "", type: "B2B", category: "جملة", phone: "", salesperson: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ name: row.name, type: row.type, category: row.category, phone: row.phone, salesperson: row.salesperson });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "كود العميل" },
    { key: "name", label: "الاسم" },
    { key: "type", label: "النوع" },
    { key: "category", label: "التصنيف" },
    { key: "phone", label: "الهاتف" },
    { key: "salesperson", label: "البائع المسؤول" },
    { key: "balance", label: "الرصيد (ج.م)" },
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
    if (!form.name || !form.phone) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setCustomers(customers.map(c => c.id === editItem.id ? { ...c, ...form } : c));
      toast.success("تم تعديل بيانات العميل");
    } else {
      setCustomers([{ id: `C-${String(customers.length + 1).padStart(3, "0")}`, ...form, balance: "0", status: "active" }, ...customers]);
      toast.success("تم إضافة العميل بنجاح");
    }
    setOpen(false); setEditItem(null);
    setForm({ name: "", type: "B2B", category: "جملة", phone: "", salesperson: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ name: "", type: "B2B", category: "جملة", phone: "", salesperson: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="العملاء" subtitle="إدارة بيانات العملاء وحساباتهم" actionLabel="عميل جديد" onAction={openAdd} onPrint={() => printTable({ title: "العملاء", columns, data: customers })} />
      <DataTable columns={columns} data={customers} onRowClick={(row) => setReviewItem(row)} />

      {/* Review Dialog */}
      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل العميل - {reviewItem?.name}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "كود العميل", value: reviewItem.id },
                { label: "الاسم", value: reviewItem.name },
                { label: "النوع", value: reviewItem.type },
                { label: "التصنيف", value: reviewItem.category },
                { label: "الهاتف", value: reviewItem.phone },
                { label: "البائع المسؤول", value: reviewItem.salesperson },
                { label: "الرصيد", value: `${reviewItem.balance} ج.م` },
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

      {/* Add/Edit Dialog */}
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل بيانات العميل" : "إضافة عميل جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>اسم العميل</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div><Label>النوع</Label>
              <Select value={form.type} onValueChange={v => setForm({...form, type: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="B2B">B2B</SelectItem><SelectItem value="B2C">B2C</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>التصنيف</Label>
              <Select value={form.category} onValueChange={v => setForm({...form, category: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="جملة">جملة</SelectItem><SelectItem value="نصف جملة">نصف جملة</SelectItem>
                  <SelectItem value="جملة الجملة">جملة الجملة</SelectItem><SelectItem value="قطاعي">قطاعي</SelectItem>
                  <SelectItem value="ورش">الورش</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>الهاتف</Label><Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
            <div><Label>البائع المسؤول</Label><Input value={form.salesperson} onChange={e => setForm({...form, salesperson: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة العميل"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setCustomers(customers.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
