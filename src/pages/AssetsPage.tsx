import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const initialAssets = [
  { id: "AST-001", name: "سيارة نقل هيونداي", category: "سيارات", value: "450,000 ج.م", purchaseDate: "2024-01-15", depreciation: "90,000 ج.م", status: "active" },
  { id: "AST-002", name: "رافعة شوكية", category: "معدات", value: "280,000 ج.م", purchaseDate: "2023-06-01", depreciation: "70,000 ج.م", status: "active" },
  { id: "AST-003", name: "أجهزة كمبيوتر (10)", category: "أجهزة", value: "150,000 ج.م", purchaseDate: "2025-01-01", depreciation: "30,000 ج.م", status: "active" },
];

const columns = [
  { key: "id", label: "كود" },
  { key: "name", label: "الأصل" },
  { key: "category", label: "التصنيف" },
  { key: "value", label: "القيمة" },
  { key: "purchaseDate", label: "تاريخ الشراء" },
  { key: "depreciation", label: "الإهلاك" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function AssetsPage() {
  const [assets, setAssets] = useState(initialAssets);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", category: "سيارات", value: "", purchaseDate: "" });

  const handleAdd = () => {
    if (!form.name || !form.value) { toast.error("يرجى ملء جميع الحقول"); return; }
    setAssets([{
      id: `AST-${String(assets.length + 1).padStart(3, "0")}`,
      name: form.name, category: form.category,
      value: `${Number(form.value).toLocaleString()} ج.م`,
      purchaseDate: form.purchaseDate || new Date().toISOString().split("T")[0],
      depreciation: "0 ج.م", status: "active",
    }, ...assets]);
    setOpen(false);
    setForm({ name: "", category: "سيارات", value: "", purchaseDate: "" });
    toast.success("تم إضافة الأصل");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الأصول الثابتة" subtitle="إدارة الأصول الثابتة والإهلاك" actionLabel="أصل جديد" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={assets} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>أصل جديد</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>الاسم</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div><Label>التصنيف</Label>
              <Select value={form.category} onValueChange={v => setForm({...form, category: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="سيارات">سيارات</SelectItem><SelectItem value="معدات">معدات</SelectItem>
                  <SelectItem value="أجهزة">أجهزة</SelectItem><SelectItem value="أثاث">أثاث</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>القيمة</Label><Input type="number" value={form.value} onChange={e => setForm({...form, value: e.target.value})} /></div>
            <div><Label>تاريخ الشراء</Label><Input type="date" value={form.purchaseDate} onChange={e => setForm({...form, purchaseDate: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
