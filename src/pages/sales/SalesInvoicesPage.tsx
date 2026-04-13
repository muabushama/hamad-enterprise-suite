import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit, Trash2, Printer } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { InvoiceReviewDialog } from "@/components/InvoiceReviewDialog";
import { createSalesInvoiceJournal } from "@/lib/journalEntries";

const initialInvoices = [
  { id: "INV-001", customer: "شركة النور للتجارة", type: "جملة", amount: "45,000", date: "2026-03-28", status: "paid", items: 12, salesperson: "أحمد محمد" },
  { id: "INV-002", customer: "مؤسسة الأمل", type: "نصف جملة", amount: "128,500", date: "2026-03-27", status: "partial", items: 25, salesperson: "محمود علي" },
  { id: "INV-003", customer: "محلات السلام", type: "قطاعي", amount: "32,000", date: "2026-03-26", status: "unpaid", items: 8, salesperson: "أحمد محمد" },
  { id: "INV-004", customer: "شركة المستقبل", type: "جملة الجملة", amount: "89,200", date: "2026-03-25", status: "paid", items: 45, salesperson: "خالد حسن" },
  { id: "INV-005", customer: "مصنع الإتقان", type: "ورش", amount: "215,000", date: "2026-03-24", status: "pending", items: 60, salesperson: "محمود علي" },
  { id: "INV-006", customer: "تجارة الخير", type: "جملة", amount: "67,800", date: "2026-03-23", status: "paid", items: 18, salesperson: "أحمد محمد" },
];

export default function SalesInvoicesPage() {
  const [invoices, setInvoices] = useState(initialInvoices);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ customer: "", type: "جملة", amount: "", salesperson: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);
  const [reviewInvoice, setReviewInvoice] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ customer: row.customer, type: row.type, amount: row.amount.replace(/,/g, ""), salesperson: row.salesperson });
    setOpen(true);
  };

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
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewInvoice(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewInvoice(row); }}><Printer className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (!form.customer || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setInvoices(invoices.map(inv => inv.id === editItem.id ? { ...inv, customer: form.customer, type: form.type, amount: form.amount, salesperson: form.salesperson } : inv));
      toast.success("تم تعديل الفاتورة بنجاح");
    } else {
      const newInv = {
        id: `INV-${String(invoices.length + 1).padStart(3, "0")}`,
        customer: form.customer, type: form.type, amount: form.amount,
        date: new Date().toISOString().split("T")[0], status: "unpaid",
        items: 0, salesperson: form.salesperson || "غير محدد",
      };
      setInvoices([newInv, ...invoices]);
      // Auto journal entry
      createSalesInvoiceJournal(newInv.id, form.customer, Number(form.amount));
      toast.success("تم إضافة الفاتورة وترحيل القيد المحاسبي تلقائياً");
    }
    setOpen(false);
    setEditItem(null);
    setForm({ customer: "", type: "جملة", amount: "", salesperson: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ customer: "", type: "جملة", amount: "", salesperson: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="فواتير البيع" subtitle="إدارة جميع فواتير البيع" actionLabel="فاتورة جديدة" onAction={openAdd} onPrint={() => printTable({ title: "فواتير البيع", columns, data: invoices })} />
      <DataTable columns={columns} data={invoices} onRowClick={(row) => setReviewInvoice(row)} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل الفاتورة" : "فاتورة بيع جديدة"}</DialogTitle></DialogHeader>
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
            <div><Label>البائع</Label><Input value={form.salesperson} onChange={e => setForm({...form, salesperson: e.target.value})} placeholder="اسم البائع" /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة الفاتورة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <InvoiceReviewDialog invoice={reviewInvoice} open={!!reviewInvoice} onClose={() => setReviewInvoice(null)} />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setInvoices(invoices.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
