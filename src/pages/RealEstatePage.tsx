import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Building2, DollarSign, TrendingUp } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const initialProperties = [
  { id: "RE-001", name: "مخزن رئيسي - المنطقة الصناعية", type: "مخزن", rent: "25,000 ج.م/شهر", area: "500 م²", status: "مستأجر" },
  { id: "RE-002", name: "مكتب إداري - وسط البلد", type: "مكتب", rent: "15,000 ج.م/شهر", area: "150 م²", status: "مستأجر" },
  { id: "RE-003", name: "مخزن فرعي - العاشر", type: "مخزن", rent: "18,000 ج.م/شهر", area: "350 م²", status: "ملك" },
];

const columns = [
  { key: "id", label: "كود" },
  { key: "name", label: "الاسم" },
  { key: "type", label: "النوع" },
  { key: "area", label: "المساحة" },
  { key: "rent", label: "الإيجار" },
  { key: "status", label: "الحالة" },
];

export default function RealEstatePage() {
  const [properties, setProperties] = useState(initialProperties);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", type: "مخزن", rent: "", area: "", status: "مستأجر" });

  const handleAdd = () => {
    if (!form.name) { toast.error("يرجى إدخال اسم العقار"); return; }
    setProperties([{
      id: `RE-${String(properties.length + 1).padStart(3, "0")}`,
      name: form.name, type: form.type,
      rent: `${form.rent} ج.م/شهر`, area: `${form.area} م²`, status: form.status,
    }, ...properties]);
    setOpen(false);
    setForm({ name: "", type: "مخزن", rent: "", area: "", status: "مستأجر" });
    toast.success("تم إضافة العقار");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="إدارة العقارات" subtitle="إدارة العقارات والمخازن والمصاريف المرتبطة" actionLabel="عقار جديد" onAction={() => setOpen(true)} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="إجمالي العقارات" value={String(properties.length)} icon={Building2} iconColor="bg-primary/10 text-primary" />
        <StatCard title="إجمالي الإيجارات" value="58,000 ج.م/شهر" icon={DollarSign} iconColor="bg-warning/10 text-warning" />
        <StatCard title="المساحة الإجمالية" value="1,000 م²" icon={TrendingUp} iconColor="bg-info/10 text-info" />
      </div>
      <DataTable columns={columns} data={properties} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>عقار جديد</DialogTitle></DialogHeader>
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
          <DialogFooter><Button onClick={handleAdd}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
