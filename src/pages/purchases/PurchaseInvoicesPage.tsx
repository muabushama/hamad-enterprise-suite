import { useState, useRef } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { createPurchaseInvoiceJournal } from "@/lib/journalEntries";

const initialInvoices = [
  { id: "PO-001", supplier: "مورد صيني - Guangzhou Trading", currency: "USD", amount: "25,000", amountEGP: "1,225,000", date: "2026-03-20", shippingType: "FOB", status: "paid" },
  { id: "PO-002", supplier: "مورد تركي - Istanbul Metals", currency: "EUR", amount: "18,500", amountEGP: "985,000", date: "2026-03-15", shippingType: "EX WORK", status: "partial" },
  { id: "PO-003", supplier: "مورد هندي - Mumbai Exports", currency: "USD", amount: "42,000", amountEGP: "2,058,000", date: "2026-03-10", shippingType: "CIF", status: "unpaid" },
];

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between items-center py-2 border-b border-border/50 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium">{value}</span>
    </div>
  );
}

export default function PurchaseInvoicesPage() {
  const [invoices, setInvoices] = useState(initialInvoices);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ supplier: "", currency: "USD", amount: "", shippingType: "FOB" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);
  const [reviewInv, setReviewInv] = useState<any>(null);
  const printRef = useRef<HTMLDivElement>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ supplier: row.supplier, currency: row.currency, amount: row.amount.replace(/,/g, ""), shippingType: row.shippingType });
    setOpen(true);
  };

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
      key: "actions", label: "إجراءات", render: (_: any, row: any) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewInv(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const pw = window.open("", "_blank");
    if (!pw) return;
    pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>فاتورة شراء ${reviewInv?.id}</title><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet"><style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Cairo',sans-serif;direction:rtl;padding:20px;color:#1a1a2e}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eee}.label{color:#666;font-size:13px}.val{font-weight:600;font-size:13px}.header{background:#1a1a2e;color:white;padding:20px;border-radius:8px 8px 0 0;display:flex;justify-content:space-between;align-items:center}</style></head><body>${content.innerHTML}</body></html>`);
    pw.document.close();
    setTimeout(() => pw.print(), 500);
  };

  const handleSave = () => {
    if (!form.supplier || !form.amount) { toast.error("يرجى ملء جميع الحقول"); return; }
    const rate = form.currency === "USD" ? 49 : form.currency === "EUR" ? 53 : 0.59;
    if (editItem) {
      setInvoices(invoices.map(inv => inv.id === editItem.id ? {
        ...inv, supplier: form.supplier, currency: form.currency, amount: form.amount,
        amountEGP: String(Math.round(Number(form.amount) * rate).toLocaleString()), shippingType: form.shippingType,
      } : inv));
      toast.success("تم تعديل فاتورة الشراء");
    } else {
      const newInv = {
        id: `PO-${String(invoices.length + 1).padStart(3, "0")}`,
        supplier: form.supplier, currency: form.currency, amount: form.amount,
        amountEGP: String(Math.round(Number(form.amount) * rate).toLocaleString()),
        date: new Date().toISOString().split("T")[0], shippingType: form.shippingType, status: "unpaid",
      };
      setInvoices([newInv, ...invoices]);
      createPurchaseInvoiceJournal(newInv.id, form.supplier, Math.round(Number(form.amount) * rate));
      toast.success("تم إضافة فاتورة الشراء وترحيل القيد المحاسبي تلقائياً");
    }
    setOpen(false); setEditItem(null);
    setForm({ supplier: "", currency: "USD", amount: "", shippingType: "FOB" });
  };

  const openAdd = () => { setEditItem(null); setForm({ supplier: "", currency: "USD", amount: "", shippingType: "FOB" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="فواتير الشراء" subtitle="إدارة فواتير المشتريات والاستيراد" actionLabel="فاتورة شراء جديدة" onAction={openAdd} onPrint={() => printTable({ title: "فواتير الشراء", columns, data: invoices })} />
      <DataTable columns={columns} data={invoices} onRowClick={(row) => setReviewInv(row)} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل فاتورة الشراء" : "فاتورة شراء جديدة"}</DialogTitle></DialogHeader>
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
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!reviewInv} onOpenChange={() => setReviewInv(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>مراجعة فاتورة الشراء {reviewInv?.id}</span>
              <Button onClick={handlePrint} className="gap-2" size="sm"><Printer className="h-4 w-4" />طباعة</Button>
            </DialogTitle>
          </DialogHeader>
          {reviewInv && (
            <div ref={printRef}>
              <div style={{ border: "2px solid #1a1a2e", borderRadius: "12px", overflow: "hidden" }}>
                <div style={{ background: "#1a1a2e", color: "white", padding: "20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div><div style={{ fontSize: "18px", fontWeight: 800 }}>أبناء محمد التمنه</div><div style={{ fontSize: "11px", opacity: 0.8 }}>فاتورة مشتريات</div></div>
                  <div style={{ background: "rgba(255,255,255,0.15)", padding: "6px 14px", borderRadius: "8px", fontWeight: 700 }}>{reviewInv.id}</div>
                </div>
                <div style={{ padding: "16px 20px" }}>
                  <DetailRow label="المورد" value={reviewInv.supplier} />
                  <DetailRow label="العملة" value={<Badge variant="outline">{reviewInv.currency}</Badge>} />
                  <DetailRow label="المبلغ بالعملة" value={`${reviewInv.amount} ${reviewInv.currency}`} />
                  <DetailRow label="المبلغ بالجنيه" value={<span className="font-bold text-primary">{reviewInv.amountEGP} ج.م</span>} />
                  <DetailRow label="نوع الشحن" value={<Badge variant="outline">{reviewInv.shippingType}</Badge>} />
                  <DetailRow label="التاريخ" value={reviewInv.date} />
                  <DetailRow label="الحالة" value={<StatusBadge status={reviewInv.status} />} />
                </div>
                <div style={{ padding: "12px 20px", textAlign: "center", fontSize: "11px", color: "#999", borderTop: "1px solid #eee" }}>
                  أبناء محمد التمنه للاستيراد والتصدير © 2026
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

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
