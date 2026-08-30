import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Building2, DollarSign, TrendingUp, Edit, Trash2 , Printer} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { usePersistentRows } from "@/hooks/usePersistentRows";

const initialProperties = [
  { id: "RE-001", name: "مخزن رئيسي - المنطقة الصناعية", type: "مخزن", rent: "25,000 ج.م/شهر", area: "500 م²", status: "مستأجر" },
  { id: "RE-002", name: "مكتب إداري - وسط البلد", type: "مكتب", rent: "15,000 ج.م/شهر", area: "150 م²", status: "مستأجر" },
  { id: "RE-003", name: "مخزن فرعي - العاشر", type: "مخزن", rent: "18,000 ج.م/شهر", area: "350 م²", status: "ملك" },
];

export default function RealEstatePage() {
  const [properties, setProperties] = usePersistentRows("erp_real_estate_v1", initialProperties);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ name: "", type: "مخزن", rent: "", area: "", status: "مستأجر" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ name: row.name, type: row.type, rent: row.rent.replace(/[^\d]/g, ""), area: row.area.replace(/[^\d]/g, ""), status: row.status });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "كود" },
    { key: "name", label: "الاسم" },
    { key: "type", label: "النوع" },
    { key: "area", label: "المساحة" },
    { key: "rent", label: "الإيجار" },
    { key: "status", label: "الحالة" },
    {
      key: "actions", label: "إجراءات", render: (_: any, row: any) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (!form.name) { toast.error("يرجى إدخال اسم العقار"); return; }
    if (editItem) {
      setProperties(properties.map(p => p.id === editItem.id ? {
        ...p, name: form.name, type: form.type,
        rent: `${form.rent} ج.م/شهر`, area: `${form.area} م²`, status: form.status,
      } : p));
      toast.success("تم تعديل العقار");
    } else {
      setProperties([{
        id: `RE-${String(properties.length + 1).padStart(3, "0")}`,
        name: form.name, type: form.type,
        rent: `${form.rent} ج.م/شهر`, area: `${form.area} م²`, status: form.status,
      }, ...properties]);
      toast.success("تم إضافة العقار");
    }
    setOpen(false); setEditItem(null);
    setForm({ name: "", type: "مخزن", rent: "", area: "", status: "مستأجر" });
  };

  const openAdd = () => { setEditItem(null); setForm({ name: "", type: "مخزن", rent: "", area: "", status: "مستأجر" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="إدارة العقارات" subtitle="إدارة العقارات والمخازن والمصاريف المرتبطة" actionLabel="عقار جديد" onAction={openAdd} onPrint={() => printTable({ title: "إدارة العقارات", columns, data: properties })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="إجمالي العقارات" value={String(properties.length)} icon={Building2} iconColor="bg-primary/10 text-primary" />
        <StatCard title="إجمالي الإيجارات" value="58,000 ج.م/شهر" icon={DollarSign} iconColor="bg-warning/10 text-warning" />
        <StatCard title="المساحة الإجمالية" value="1,000 م²" icon={TrendingUp} iconColor="bg-info/10 text-info" />
      </div>
      <DataTable columns={columns} data={properties} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل العقار" : "عقار جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>الاسم</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div><Label>النوع</Label>
              <Select value={form.type} onValueChange={v => setForm({...form, type: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="مخزن">مخزن</SelectItem><SelectItem value="مكتب">مكتب</SelectItem><SelectItem value="معرض">معرض</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>المساحة (م²)</Label><Input value={form.area} onChange={e => setForm({...form, area: e.target.value})} /></div>
            <div><Label>الإيجار الشهري</Label><Input type="number" value={form.rent} onChange={e => setForm({...form, rent: e.target.value})} /></div>
            <div><Label>الحالة</Label>
              <Select value={form.status} onValueChange={v => setForm({...form, status: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="مستأجر">مستأجر</SelectItem><SelectItem value="ملك">ملك</SelectItem></SelectContent>
              </Select>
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
            setProperties(properties.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
