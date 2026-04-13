import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { Warehouse, Package, AlertTriangle, Eye, Edit, Trash2 , Printer} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialItems = [
  { id: "ITM-001", name: "محرك كهربائي 5HP", category: "محركات", origin: "الصين", floor: "الدور 1", bay: "باكية A-01", qty: 150, unit: "قطعة", minQty: 20, status: "in_stock" },
  { id: "ITM-002", name: "سير ناقل حركة", category: "قطع غيار", origin: "تركيا", floor: "الدور 2", bay: "باكية B-05", qty: 8, unit: "دستة", minQty: 10, status: "low_stock" },
  { id: "ITM-003", name: "مضخة مياه صناعية", category: "مضخات", origin: "الهند", floor: "الدور 1", bay: "باكية A-03", qty: 0, unit: "قطعة", minQty: 5, status: "out_of_stock" },
  { id: "ITM-004", name: "كابل نحاس 16mm", category: "كابلات", origin: "مصر", floor: "الدور 3", bay: "باكية C-02", qty: 500, unit: "متر", minQty: 100, status: "in_stock" },
  { id: "ITM-005", name: "قاطع كهربائي 63A", category: "كهربائيات", origin: "الصين", floor: "الدور 2", bay: "باكية B-08", qty: 45, unit: "كرتونة", minQty: 10, status: "in_stock" },
];

export default function InventoryPage() {
  const [items, setItems] = useState(initialItems);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [reviewItem, setReviewItem] = useState<any>(null);
  const [form, setForm] = useState({ name: "", category: "", origin: "", floor: "الدور 1", bay: "", qty: "", unit: "قطعة" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ name: row.name, category: row.category, origin: row.origin, floor: row.floor, bay: row.bay, qty: String(row.qty), unit: row.unit });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "كود المخزن" },
    { key: "name", label: "اسم الصنف" },
    { key: "category", label: "التصنيف" },
    { key: "origin", label: "بلد المنشأ" },
    { key: "floor", label: "الدور" },
    { key: "bay", label: "الباكية" },
    { key: "qty", label: "الكمية" },
    { key: "unit", label: "الوحدة" },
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
    if (!form.name) { toast.error("يرجى ملء اسم الصنف"); return; }
    const qty = Number(form.qty) || 0;
    const status = qty === 0 ? "out_of_stock" : qty < 10 ? "low_stock" : "in_stock";
    if (editItem) {
      setItems(items.map(i => i.id === editItem.id ? { ...i, ...form, qty, status, minQty: i.minQty } : i));
      toast.success("تم تعديل الصنف");
    } else {
      setItems([{ id: `ITM-${String(items.length + 1).padStart(3, "0")}`, ...form, qty, minQty: 10, status }, ...items]);
      toast.success("تم إضافة الصنف");
    }
    setOpen(false); setEditItem(null);
  };

  const openAdd = () => { setEditItem(null); setForm({ name: "", category: "", origin: "", floor: "الدور 1", bay: "", qty: "", unit: "قطعة" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="المخزون" subtitle="إدارة المخزون - 4 أدوار مقسمين إلى باكيات" actionLabel="صنف جديد" onAction={openAdd} onPrint={() => printTable({ title: "المخزون", columns, data: items })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="إجمالي الأصناف" value={String(items.length)} icon={Package} iconColor="bg-primary/10 text-primary" />
        <StatCard title="مخزون منخفض" value={String(items.filter(i => i.status === "low_stock").length)} icon={AlertTriangle} iconColor="bg-warning/10 text-warning" />
        <StatCard title="نفد المخزون" value={String(items.filter(i => i.status === "out_of_stock").length)} icon={Warehouse} iconColor="bg-destructive/10 text-destructive" />
      </div>
      <DataTable columns={columns} data={items} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الصنف - {reviewItem?.name}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "كود المخزن", value: reviewItem.id },
                { label: "اسم الصنف", value: reviewItem.name },
                { label: "التصنيف", value: reviewItem.category },
                { label: "بلد المنشأ", value: reviewItem.origin },
                { label: "الدور", value: reviewItem.floor },
                { label: "الباكية", value: reviewItem.bay },
                { label: "الكمية", value: `${reviewItem.qty} ${reviewItem.unit}` },
                { label: "الحد الأدنى", value: `${reviewItem.minQty} ${reviewItem.unit}` },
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
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{editItem ? "تعديل الصنف" : "إضافة صنف جديد"}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2"><Label>اسم الصنف</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div><Label>التصنيف</Label><Input value={form.category} onChange={e => setForm({...form, category: e.target.value})} /></div>
            <div><Label>بلد المنشأ</Label><Input value={form.origin} onChange={e => setForm({...form, origin: e.target.value})} /></div>
            <div><Label>الدور</Label>
              <Select value={form.floor} onValueChange={v => setForm({...form, floor: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="الدور 1">الدور 1</SelectItem><SelectItem value="الدور 2">الدور 2</SelectItem>
                  <SelectItem value="الدور 3">الدور 3</SelectItem><SelectItem value="الدور 4">الدور 4</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>الباكية</Label><Input value={form.bay} onChange={e => setForm({...form, bay: e.target.value})} /></div>
            <div><Label>الكمية</Label><Input type="number" value={form.qty} onChange={e => setForm({...form, qty: e.target.value})} /></div>
            <div><Label>الوحدة</Label>
              <Select value={form.unit} onValueChange={v => setForm({...form, unit: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="قطعة">قطعة</SelectItem><SelectItem value="دستة">دستة</SelectItem>
                  <SelectItem value="كرتونة">كرتونة</SelectItem><SelectItem value="متر">متر</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة الصنف"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setItems(items.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
