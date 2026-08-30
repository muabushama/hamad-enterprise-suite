import { useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Boxes, Ship, FileCheck, Eye, Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { SearchableSelect } from "@/components/SearchableSelect";
import { OriginCountrySelect } from "@/components/OriginCountrySelect";
import { loadSuppliers } from "@/lib/suppliersStorage";

type Shipment = {
  id: string;
  supplierId?: string;
  supplier: string;
  origin: string;
  containers: number;
  currency: string;
  shippingCost: string;
  advancePayment?: string;
  finalPayment?: string;
  advanceDate?: string;
  finalDate?: string;
  eta: string;
  status: string;
};

const initialShipments: Shipment[] = [
  { id: "SHP-001", supplier: "Guangzhou Trading", origin: "الصين", containers: 3, currency: "USD", shippingCost: "8,500", advancePayment: "10,000", finalPayment: "15,000", advanceDate: "2026-03-01", finalDate: "2026-04-10", status: "shipped", eta: "2026-04-15" },
  { id: "SHP-002", supplier: "Istanbul Metals", origin: "تركيا", containers: 1, currency: "EUR", shippingCost: "3,200", advancePayment: "5,000", finalPayment: "7,000", advanceDate: "2026-02-20", finalDate: "2026-03-25", status: "customs", eta: "2026-04-02" },
  { id: "SHP-003", supplier: "Mumbai Exports", origin: "الهند", containers: 2, currency: "USD", shippingCost: "5,800", advancePayment: "8,000", finalPayment: "12,000", advanceDate: "2026-02-01", finalDate: "2026-03-15", status: "arrived", eta: "2026-03-28" },
];

const emptyForm = {
  supplierId: "",
  supplier: "",
  origin: "",
  containers: "",
  shippingCost: "",
  currency: "USD",
  advancePayment: "",
  finalPayment: "",
  advanceDate: "",
  finalDate: "",
  eta: "",
};

export default function ShipmentsPage() {
  const [shipments, setShipments] = usePersistentRows<Shipment>("erp_shipments_v1", initialShipments);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Shipment | null>(null);
  const [reviewItem, setReviewItem] = useState<Shipment | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<Shipment | null>(null);

  const suppliers = useMemo(() => loadSuppliers(), []);

  const applySupplier = (supplierId: string) => {
    const s = suppliers.find((x) => x.id === supplierId);
    setForm((f) => ({
      ...f,
      supplierId,
      supplier: s?.name || "",
      origin: s?.country || f.origin,
      currency: s?.currency || f.currency,
    }));
  };

  const openEdit = (row: Shipment) => {
    setEditItem(row);
    setForm({
      supplierId: row.supplierId || "",
      supplier: row.supplier,
      origin: row.origin,
      containers: String(row.containers),
      shippingCost: row.shippingCost.replace(/,/g, ""),
      currency: row.currency,
      advancePayment: (row.advancePayment ?? "").replace(/,/g, ""),
      finalPayment: (row.finalPayment ?? "").replace(/,/g, ""),
      advanceDate: row.advanceDate ?? "",
      finalDate: row.finalDate ?? "",
      eta: row.eta,
    });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم الشحنة" },
    { key: "supplier", label: "المورد" },
    { key: "origin", label: "بلد المنشأ" },
    { key: "containers", label: "عدد الحاويات" },
    { key: "shippingCost", label: "تكلفة الشحن" },
    { key: "currency", label: "العملة" },
    { key: "advancePayment", label: "دفعة مقدمة" },
    { key: "finalPayment", label: "دفعة نهائية" },
    { key: "eta", label: "تاريخ الوصول" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions", label: "إجراءات", render: (_: unknown, row: Shipment) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewItem(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (!form.supplier || !form.containers) { toast.error("اختر المورد وعدد الحاويات"); return; }
    const payload = {
      supplierId: form.supplierId,
      supplier: form.supplier,
      origin: form.origin,
      containers: Number(form.containers),
      currency: form.currency,
      shippingCost: form.shippingCost,
      advancePayment: form.advancePayment,
      finalPayment: form.finalPayment,
      advanceDate: form.advanceDate,
      finalDate: form.finalDate,
      eta: form.eta,
    };
    if (editItem) {
      setShipments(shipments.map((s) => (s.id === editItem.id ? { ...s, ...payload } : s)));
      toast.success("تم تعديل الشحنة");
    } else {
      setShipments([{ id: `SHP-${String(shipments.length + 1).padStart(3, "0")}`, status: "shipped", ...payload }, ...shipments]);
      toast.success("تم إضافة الشحنة");
    }
    setOpen(false); setEditItem(null); setForm({ ...emptyForm });
  };

  const openAdd = () => { setEditItem(null); setForm({ ...emptyForm }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الشحنات" subtitle="تتبع وإدارة الشحنات الواردة والدفعات المقدمة والنهائية" actionLabel="شحنة جديدة" onAction={openAdd} onPrint={() => printTable({ title: "الشحنات", columns, data: shipments })} />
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
                { label: "دفعة مقدمة", value: reviewItem.advancePayment ? `${reviewItem.advancePayment} ${reviewItem.currency}` : "—" },
                { label: "تاريخ الدفعة المقدمة", value: reviewItem.advanceDate || "—" },
                { label: "دفعة نهائية", value: reviewItem.finalPayment ? `${reviewItem.finalPayment} ${reviewItem.currency}` : "—" },
                { label: "تاريخ الدفعة النهائية", value: reviewItem.finalDate || "—" },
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
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "تعديل الشحنة" : "شحنة جديدة"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>المورد (اكتب أول حرف للاختيار)</Label>
              <SearchableSelect
                value={form.supplierId}
                onChange={applySupplier}
                options={suppliers.map((s) => ({ value: s.id, label: s.name, hint: `${s.country || ""}${s.currency ? ` · ${s.currency}` : ""}` }))}
                placeholder="اختر المورد"
                emptyText="لا يوجد مورد مطابق"
              />
              {form.supplier && (
                <p className="mt-1 text-xs text-muted-foreground">تم جلب بيانات المورد: {form.supplier} · {form.origin} · {form.currency}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>بلد المنشأ</Label>
                <OriginCountrySelect
                  value={form.origin}
                  onChange={(origin) => setForm({ ...form, origin: origin || "" })}
                  placeholder="ابحث عن بلد المنشأ…"
                />
              </div>
              <div><Label>عدد الحاويات</Label><Input type="number" min={1} value={form.containers} onChange={e => setForm({ ...form, containers: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>تكلفة الشحن</Label><Input type="number" min={0} value={form.shippingCost} onChange={e => setForm({ ...form, shippingCost: e.target.value })} /></div>
              <div><Label>العملة</Label>
                <Select value={form.currency} onValueChange={v => setForm({ ...form, currency: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="EUR">EUR</SelectItem><SelectItem value="CNY">CNY</SelectItem><SelectItem value="EGP">EGP</SelectItem></SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>دفعة مقدمة</Label><Input type="number" min={0} value={form.advancePayment} onChange={e => setForm({ ...form, advancePayment: e.target.value })} /></div>
              <div><Label>تاريخ الدفعة المقدمة</Label><Input type="date" value={form.advanceDate} onChange={e => setForm({ ...form, advanceDate: e.target.value })} /></div>
              <div><Label>دفعة نهائية</Label><Input type="number" min={0} value={form.finalPayment} onChange={e => setForm({ ...form, finalPayment: e.target.value })} /></div>
              <div><Label>تاريخ الدفعة النهائية</Label><Input type="date" value={form.finalDate} onChange={e => setForm({ ...form, finalDate: e.target.value })} /></div>
            </div>
            <div><Label>تاريخ الوصول المتوقع</Label><Input type="date" value={form.eta} onChange={e => setForm({ ...form, eta: e.target.value })} /></div>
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
            setShipments(shipments.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
