import { useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Eye, Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { SearchableSelect } from "@/components/SearchableSelect";

type CustomsRow = {
  id: string;
  shipment: string;
  invoiceNo?: string;
  customsItem?: string;
  customsDuty: string;
  taxes: string;
  importCard: string;
  window?: string;
  otherFees: string;
  total: string;
  form4?: string;
  status: string;
};

type ShipmentLite = { id: string; supplier?: string };

const initialCustoms: CustomsRow[] = [
  { id: "CUS-001", shipment: "SHP-002", invoiceNo: "INV-IMP-2201", customsItem: "8471.30", customsDuty: "45,000", taxes: "0", importCard: "2.5%", window: "1,200", otherFees: "5,000", total: "51,200", form4: "مكتمل", status: "pending" },
  { id: "CUS-002", shipment: "SHP-003", invoiceNo: "INV-IMP-2202", customsItem: "8544.49", customsDuty: "62,000", taxes: "0", importCard: "2.5%", window: "1,500", otherFees: "8,000", total: "71,500", form4: "مكتمل", status: "completed" },
];

const emptyForm = {
  shipment: "",
  invoiceNo: "",
  customsItem: "",
  customsDuty: "",
  importCard: "2.5",
  window: "",
  otherFees: "",
};

function num(v: string) {
  return Number(String(v).replace(/,/g, "")) || 0;
}

export default function CustomsPage() {
  const [customs, setCustoms] = usePersistentRows<CustomsRow>("erp_customs_v1", initialCustoms);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<CustomsRow | null>(null);
  const [reviewItem, setReviewItem] = useState<CustomsRow | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<CustomsRow | null>(null);

  const shipments = useMemo<ShipmentLite[]>(() => {
    try {
      const raw = localStorage.getItem("erp_shipments_v1");
      const parsed = raw ? (JSON.parse(raw) as ShipmentLite[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [open]);

  const openEdit = (row: CustomsRow) => {
    setEditItem(row);
    setForm({
      shipment: row.shipment,
      invoiceNo: row.invoiceNo ?? "",
      customsItem: row.customsItem ?? "",
      customsDuty: row.customsDuty.replace(/,/g, ""),
      importCard: row.importCard.replace("%", ""),
      window: (row.window ?? "").replace(/,/g, ""),
      otherFees: row.otherFees.replace(/,/g, ""),
    });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم الإفراج" },
    { key: "shipment", label: "رقم الشحنة" },
    { key: "invoiceNo", label: "رقم الفاتورة" },
    { key: "customsItem", label: "البند الجمركي" },
    { key: "customsDuty", label: "الرسوم الجمركية (ج.م)" },
    { key: "importCard", label: "نسبة البطاقة الاستيرادية" },
    { key: "window", label: "النافذة (ج.م)" },
    { key: "otherFees", label: "مصاريف أخرى (ج.م)" },
    { key: "total", label: "الإجمالي (ج.م)" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions", label: "إجراءات", render: (_: unknown, row: CustomsRow) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewItem(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (!form.shipment || !form.customsDuty) { toast.error("حدد رقم الشحنة والرسوم الجمركية"); return; }
    const total = num(form.customsDuty) + num(form.window) + num(form.otherFees);
    const payload = {
      shipment: form.shipment,
      invoiceNo: form.invoiceNo,
      customsItem: form.customsItem,
      customsDuty: form.customsDuty,
      taxes: "0",
      importCard: `${form.importCard}%`,
      window: form.window,
      otherFees: form.otherFees,
      total: String(total),
    };
    if (editItem) {
      setCustoms(customs.map((c) => (c.id === editItem.id ? { ...c, ...payload } : c)));
      toast.success("تم تعديل الإفراج الجمركي");
    } else {
      setCustoms([{ id: `CUS-${String(customs.length + 1).padStart(3, "0")}`, form4: "قيد المراجعة", status: "pending", ...payload }, ...customs]);
      toast.success("تم إضافة إفراج جمركي");
    }
    setOpen(false); setEditItem(null); setForm({ ...emptyForm });
  };

  const openAdd = () => { setEditItem(null); setForm({ ...emptyForm }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الجمارك والإفراج" subtitle="إدارة الإفراج الجمركي: البند الجمركي، البطاقة الاستيرادية، النافذة والمصاريف" actionLabel="إفراج جديد" onAction={openAdd} onPrint={() => printTable({ title: "الجمارك والإفراج", columns, data: customs })} />
      <DataTable columns={columns} data={customs} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الإفراج - {reviewItem?.id}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "رقم الإفراج", value: reviewItem.id },
                { label: "رقم الشحنة", value: reviewItem.shipment },
                { label: "رقم الفاتورة", value: reviewItem.invoiceNo || "—" },
                { label: "البند الجمركي", value: reviewItem.customsItem || "—" },
                { label: "الرسوم الجمركية", value: `${reviewItem.customsDuty} ج.م` },
                { label: "نسبة البطاقة الاستيرادية", value: reviewItem.importCard },
                { label: "النافذة", value: `${reviewItem.window || 0} ج.م` },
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
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "تعديل الإفراج الجمركي" : "إفراج جمركي جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>رقم الشحنة</Label>
                {shipments.length > 0 ? (
                  <SearchableSelect
                    value={form.shipment}
                    onChange={(v) => setForm({ ...form, shipment: v })}
                    options={shipments.map((s) => ({ value: s.id, label: s.id, hint: s.supplier }))}
                    placeholder="اختر الشحنة"
                    emptyText="لا توجد شحنات"
                  />
                ) : (
                  <Input value={form.shipment} onChange={e => setForm({ ...form, shipment: e.target.value })} placeholder="SHP-XXX" />
                )}
              </div>
              <div><Label>رقم الفاتورة</Label><Input value={form.invoiceNo} onChange={e => setForm({ ...form, invoiceNo: e.target.value })} placeholder="INV-XXX" /></div>
            </div>
            <div><Label>البند الجمركي</Label><Input value={form.customsItem} onChange={e => setForm({ ...form, customsItem: e.target.value })} placeholder="مثال: 8471.30" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>الرسوم الجمركية</Label><Input type="number" min={0} value={form.customsDuty} onChange={e => setForm({ ...form, customsDuty: e.target.value })} /></div>
              <div><Label>نسبة البطاقة الاستيرادية %</Label><Input type="number" min={0} value={form.importCard} onChange={e => setForm({ ...form, importCard: e.target.value })} /></div>
              <div><Label>النافذة</Label><Input type="number" min={0} value={form.window} onChange={e => setForm({ ...form, window: e.target.value })} /></div>
            </div>
            <div><Label>مصاريف أخرى</Label><Input type="number" min={0} value={form.otherFees} onChange={e => setForm({ ...form, otherFees: e.target.value })} /></div>
            <div className="flex justify-between items-center text-sm font-bold border-t pt-2">
              <span>الإجمالي (رسوم + نافذة + مصاريف)</span>
              <span>{(num(form.customsDuty) + num(form.window) + num(form.otherFees)).toLocaleString("en-US")} ج.م</span>
            </div>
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
            setCustoms(customs.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
