import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CreditCard, DollarSign, Clock, CheckCircle, Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { currencySelectOptions, getExchangeRate, toEGP } from "@/lib/currencyRatesStorage";

const initialLCs = [
  { id: "LC-2026-001", bank: "البنك الأهلي المصري", supplier: "Yadeea Motors - الصين", amount: 50000, currency: "USD", exchangeRate: 50.5, amountEGP: 2525000, status: "active", openDate: "2026-01-15", expiryDate: "2026-07-15", shipmentRef: "SHP-001", notes: "اسكوترات كهربائية - 200 وحدة" },
  { id: "LC-2026-002", bank: "بنك مصر", supplier: "Giant Bicycles - تايوان", amount: 35000, currency: "USD", exchangeRate: 50.2, amountEGP: 1757000, status: "shipped", openDate: "2026-02-01", expiryDate: "2026-08-01", shipmentRef: "SHP-003", notes: "دراجات هوائية - 150 وحدة" },
  { id: "LC-2026-003", bank: "البنك الأهلي المصري", supplier: "Jinpeng - الصين", amount: 80000, currency: "USD", exchangeRate: 50.8, amountEGP: 4064000, status: "cleared", openDate: "2025-11-10", expiryDate: "2026-05-10", shipmentRef: "SHP-002", notes: "تروسيكلات - 100 وحدة" },
  { id: "LC-2026-004", bank: "بنك QNB", supplier: "Tianjin Parts Co.", amount: 15000, currency: "USD", exchangeRate: 50.3, amountEGP: 754500, status: "pending", openDate: "2026-03-20", expiryDate: "2026-09-20", shipmentRef: "", notes: "قطع غيار متنوعة" },
  { id: "LC-2026-005", bank: "البنك الأهلي المصري", supplier: "Yadea Group - الصين", amount: 120000, currency: "EUR", exchangeRate: 55.2, amountEGP: 6624000, status: "draft", openDate: "2026-04-01", expiryDate: "2026-10-01", shipmentRef: "", notes: "اسكوترات موديل جديد" },
];

const statusLabels: Record<string, string> = {
  draft: "مسودة", pending: "قيد الفتح", active: "نشط", shipped: "تم الشحن", cleared: "تم التخليص", closed: "مغلق", expired: "منتهي"
};

export default function LCsPage() {
  const [lcs, setLCs] = usePersistentRows("erp_lcs_v1", initialLCs);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [viewItem, setViewItem] = useState<any>(null);
  const [form, setForm] = useState({ bank: "", supplier: "", amount: "", currency: "USD", exchangeRate: "", status: "draft", openDate: "", expiryDate: "", shipmentRef: "", notes: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const columns = [
    { key: "id", label: "رقم الاعتماد" },
    { key: "bank", label: "البنك" },
    { key: "supplier", label: "المورد" },
    { key: "amount", label: "المبلغ", render: (v: number, row: any) => `${v.toLocaleString()} ${row.currency}` },
    { key: "amountEGP", label: "المعادل بالجنيه", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "openDate", label: "تاريخ الفتح" },
    { key: "expiryDate", label: "تاريخ الانتهاء" },
    { key: "status", label: "الحالة", render: (v: string) => <Badge variant={v === "active" ? "default" : v === "cleared" ? "secondary" : "outline"}>{statusLabels[v]}</Badge> },
    { key: "actions", label: "إجراءات", render: (_: any, row: any) => (
      <div className="flex gap-1">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
      </div>
    )}
  ];

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ bank: row.bank, supplier: row.supplier, amount: String(row.amount), currency: row.currency, exchangeRate: String(row.exchangeRate), status: row.status, openDate: row.openDate, expiryDate: row.expiryDate, shipmentRef: row.shipmentRef, notes: row.notes });
    setOpen(true);
  };

  const handleSave = () => {
    if (!form.bank || !form.supplier) { toast.error("يرجى ملء البيانات المطلوبة"); return; }
    const amount = Number(form.amount) || 0;
    const exchangeRate = Number(form.exchangeRate) || getExchangeRate(form.currency);
    const amountEGP = toEGP(amount, form.currency) || Math.round(amount * exchangeRate);
    if (editItem) {
      setLCs(lcs.map(l => l.id === editItem.id ? { ...l, ...form, amount, exchangeRate, amountEGP } : l));
      toast.success("تم التعديل");
    } else {
      setLCs([{ id: `LC-2026-${String(lcs.length + 1).padStart(3, "0")}`, ...form, amount, exchangeRate, amountEGP }, ...lcs]);
      toast.success(`تم إضافة الاعتماد — المعادل ${amountEGP.toLocaleString()} ج.م`);
    }
    setOpen(false); setEditItem(null);
  };

  const openAdd = () => {
    const cur = "USD";
    setEditItem(null);
    setForm({
      bank: "",
      supplier: "",
      amount: "",
      currency: cur,
      exchangeRate: String(getExchangeRate(cur)),
      status: "draft",
      openDate: new Date().toISOString().split("T")[0],
      expiryDate: "",
      shipmentRef: "",
      notes: "",
    });
    setOpen(true);
  };

  const totalUSD = lcs.filter(l => l.currency === "USD").reduce((s, l) => s + l.amount, 0);
  const totalEGP = lcs.reduce((s, l) => s + l.amountEGP, 0);
  const activeCount = lcs.filter(l => ["active", "shipped"].includes(l.status)).length;

  return (
    <div className="space-y-6">
      <PageHeader title="الاعتمادات المستندية" subtitle="إدارة دورة الاعتماد المستندي بالكامل" actionLabel="اعتماد جديد" onAction={openAdd} onPrint={() => printTable({ title: "الاعتمادات المستندية", columns, data: lcs })} />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="إجمالي بالدولار" value={`$${totalUSD.toLocaleString()}`} icon={DollarSign} iconColor="bg-primary/10 text-primary" />
        <StatCard title="إجمالي بالجنيه" value={`${totalEGP.toLocaleString()} ج.م`} icon={CreditCard} iconColor="bg-info/10 text-info" />
        <StatCard title="اعتمادات نشطة" value={String(activeCount)} icon={Clock} iconColor="bg-warning/10 text-warning" />
        <StatCard title="تم التخليص" value={String(lcs.filter(l => l.status === "cleared").length)} icon={CheckCircle} iconColor="bg-success/10 text-success" />
      </div>
      <DataTable columns={columns} data={lcs} onRowClick={(row) => setViewItem(row)} />

      {/* View Dialog */}
      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الاعتماد - {viewItem?.id}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "رقم الاعتماد", value: viewItem.id },
                { label: "البنك", value: viewItem.bank },
                { label: "المورد", value: viewItem.supplier },
                { label: "المبلغ", value: `${viewItem.amount.toLocaleString()} ${viewItem.currency}` },
                { label: "سعر الصرف", value: viewItem.exchangeRate },
                { label: "المعادل بالجنيه", value: `${viewItem.amountEGP.toLocaleString()} ج.م` },
                { label: "تاريخ الفتح", value: viewItem.openDate },
                { label: "تاريخ الانتهاء", value: viewItem.expiryDate },
                { label: "مرجع الشحنة", value: viewItem.shipmentRef || "—" },
                { label: "الحالة", value: statusLabels[viewItem.status] },
                { label: "ملاحظات", value: viewItem.notes || "—" },
              ].map(r => (
                <div key={r.label} className="flex justify-between border-b border-border/50 pb-2">
                  <span className="text-sm text-muted-foreground">{r.label}</span>
                  <span className="text-sm font-medium">{r.value}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add/Edit Dialog */}
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "تعديل اعتماد" : "اعتماد مستندي جديد"}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2"><Label>البنك</Label><Input value={form.bank} onChange={e => setForm({...form, bank: e.target.value})} /></div>
            <div className="col-span-2"><Label>المورد</Label><Input value={form.supplier} onChange={e => setForm({...form, supplier: e.target.value})} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
            <div><Label>العملة</Label>
              <Select value={form.currency} onValueChange={v => setForm({...form, currency: v, exchangeRate: String(getExchangeRate(v))})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {currencySelectOptions(false).map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>سعر الصرف</Label><Input type="number" step="0.01" value={form.exchangeRate} onChange={e => setForm({...form, exchangeRate: e.target.value})} /></div>
            <div><Label>الحالة</Label>
              <Select value={form.status} onValueChange={v => setForm({...form, status: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(statusLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>تاريخ الفتح</Label><Input type="date" value={form.openDate} onChange={e => setForm({...form, openDate: e.target.value})} /></div>
            <div><Label>تاريخ الانتهاء</Label><Input type="date" value={form.expiryDate} onChange={e => setForm({...form, expiryDate: e.target.value})} /></div>
            <div className="col-span-2"><Label>مرجع الشحنة</Label><Input value={form.shipmentRef} onChange={e => setForm({...form, shipmentRef: e.target.value})} /></div>
            <div className="col-span-2"><Label>ملاحظات</Label><Textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setLCs(lcs.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
