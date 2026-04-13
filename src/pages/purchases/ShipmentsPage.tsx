import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Boxes, Ship, FileCheck, Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialShipments = [
  { id: "SHP-001", supplier: "Guangzhou Trading", origin: "الصين", containers: 3, currency: "USD", shippingCost: "8,500", status: "shipped", eta: "2026-04-15" },
  { id: "SHP-002", supplier: "Istanbul Metals", origin: "تركيا", containers: 1, currency: "EUR", shippingCost: "3,200", status: "customs", eta: "2026-04-02" },
  { id: "SHP-003", supplier: "Mumbai Exports", origin: "الهند", containers: 2, currency: "USD", shippingCost: "5,800", status: "arrived", eta: "2026-03-28" },
];

export default function ShipmentsPage() {
  const [shipments, setShipments] = useState(initialShipments);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [form, setForm] = useState({ supplier: "", origin: "", containers: "", shippingCost: "", currency: "USD", eta: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ supplier: row.supplier, origin: row.origin, containers: String(row.containers), shippingCost: row.shippingCost.replace(/,/g, ""), currency: row.currency, eta: row.eta });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم الشحنة" },
    { key: "supplier", label: "المورد" },
    { key: "origin", label: "بلد المنشأ" },
    { key: "containers", label: "عدد الحاويات" },
    { key: "shippingCost", label: "تكلفة الشحن" },
    { key: "currency", label: "العملة" },
    { key: "eta", label: "تاريخ الوصول المتوقع" },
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
    if (!form.supplier || !form.containers) { toast.error("يرجى ملء جميع الحقول"); return; }
    if (editItem) {
      setShipments(shipments.map(s => s.id === editItem.id ? { ...s, supplier: form.supplier, origin: form.origin, containers: Number(form.containers), currency: form.currency, shippingCost: form.shippingCost, eta: form.eta } : s));
      toast.success("تم تعديل الشحنة");
    } else {
      setShipments([{
        id: `SHP-${String(shipments.length + 1).padStart(3, "0")}`, supplier: form.supplier, origin: form.origin,
        containers: Number(form.containers), currency: form.currency, shippingCost: form.shippingCost, status: "shipped", eta: form.eta,
      }, ...shipments]);
      toast.success("تم إضافة الشحنة");
    }
    setOpen(false); setEditItem(null); setForm({ supplier: "", origin: "", containers: "", shippingCost: "", currency: "USD", eta: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ supplier: "", origin: "", containers: "", shippingCost: "", currency: "USD", eta: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الشحنات" subtitle="تتبع وإدارة الشحنات الواردة" actionLabel="شحنة جديدة" onAction={openAdd} onPrint={() => printTable({ title: "الشحنات", columns, data: shipments })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="شحنات في الطريق" value={String(shipments.filter(s => s.status === "shipped").length)} icon={Ship} iconColor="bg-info/10 text-info" />
        <StatCard title="بالجمارك" value={String(shipments.filter(s => s.status === "customs").length)} icon={FileCheck} iconColor="bg-warning/10 text-warning" />
        <StatCard title="إجمالي الحاويات" value={String(shipments.reduce((a, s) => a + s.containers, 0))} icon={Boxes} iconColor="bg-primary/10 text-primary" />
      </div>
      <DataTable columns={columns} data={shipments} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الشحنة - {reviewItem?.id}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "رقم الشحنة", value: reviewItem.id },
                { label: "المورد", value: reviewItem.supplier },
                { label: "بلد المنشأ", value: reviewItem.origin },
                { label: "عدد الحاويات", value: reviewItem.containers },
                { label: "تكلفة الشحن", value: `${reviewItem.shippingCost} ${reviewItem.currency}` },
                { label: "تاريخ الوصول", value: reviewItem.eta },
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
          <DialogHeader><DialogTitle>{editItem ? "تعديل الشحنة" : "شحنة جديدة"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>المورد</Label><Input value={form.supplier} onChange={e => setForm({...form, supplier: e.target.value})} /></div>
            <div><Label>بلد المنشأ</Label><Input value={form.origin} onChange={e => setForm({...form, origin: e.target.value})} /></div>
            <div><Label>عدد الحاويات</Label><Input type="number" value={form.containers} onChange={e => setForm({...form, containers: e.target.value})} /></div>
            <div><Label>تكلفة الشحن</Label><Input type="number" value={form.shippingCost} onChange={e => setForm({...form, shippingCost: e.target.value})} /></div>
            <div><Label>العملة</Label>
              <Select value={form.currency} onValueChange={v => setForm({...form, currency: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="EUR">EUR</SelectItem><SelectItem value="CNY">CNY</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>تاريخ الوصول المتوقع</Label><Input type="date" value={form.eta} onChange={e => setForm({...form, eta: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة الشحنة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setShipments(shipments.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
