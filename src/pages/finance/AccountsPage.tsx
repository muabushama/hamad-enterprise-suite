import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";

const initialAccounts = [
  { id: "ACC-001", name: "الصندوق", type: "أصول متداولة", balance: "2,340,000 ج.م", lastUpdate: "2026-03-28" },
  { id: "ACC-002", name: "البنك الأهلي", type: "أصول متداولة", balance: "5,200,000 ج.م", lastUpdate: "2026-03-28" },
  { id: "ACC-003", name: "العملاء", type: "مدينون", balance: "1,850,000 ج.م", lastUpdate: "2026-03-28" },
  { id: "ACC-004", name: "الموردين", type: "دائنون", balance: "980,000 ج.م", lastUpdate: "2026-03-28" },
  { id: "ACC-005", name: "المخزون", type: "أصول متداولة", balance: "3,400,000 ج.م", lastUpdate: "2026-03-28" },
];

export default function AccountsPage() {
  const [accounts, setAccounts] = useState(initialAccounts);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ name: "", type: "أصول متداولة", balance: "" });

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ name: row.name, type: row.type, balance: row.balance.replace(/[^\d]/g, "") });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم الحساب" },
    { key: "name", label: "اسم الحساب" },
    { key: "type", label: "النوع" },
    { key: "balance", label: "الرصيد" },
    { key: "lastUpdate", label: "آخر تحديث" },
    {
      key: "actions", label: "إجراءات", render: (_: any, row: any) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => {
            e.stopPropagation(); setAccounts(accounts.filter(a => a.id !== row.id)); toast.success("تم الحذف");
          }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    if (!form.name) { toast.error("يرجى إدخال اسم الحساب"); return; }
    if (editItem) {
      setAccounts(accounts.map(a => a.id === editItem.id ? {
        ...a, name: form.name, type: form.type,
        balance: `${Number(form.balance || 0).toLocaleString()} ج.م`,
        lastUpdate: new Date().toISOString().split("T")[0],
      } : a));
      toast.success("تم تعديل الحساب");
    } else {
      setAccounts([{
        id: `ACC-${String(accounts.length + 1).padStart(3, "0")}`,
        name: form.name, type: form.type,
        balance: `${Number(form.balance || 0).toLocaleString()} ج.م`,
        lastUpdate: new Date().toISOString().split("T")[0],
      }, ...accounts]);
      toast.success("تم إضافة الحساب");
    }
    setOpen(false); setEditItem(null);
    setForm({ name: "", type: "أصول متداولة", balance: "" });
  };

  const openAdd = () => { setEditItem(null); setForm({ name: "", type: "أصول متداولة", balance: "" }); setOpen(true); };

  return (
    <div className="space-y-6">
      <PageHeader title="الحسابات" subtitle="شجرة الحسابات والأرصدة" actionLabel="حساب جديد" onAction={openAdd} />
      <DataTable columns={columns} data={accounts} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "تعديل الحساب" : "حساب جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>اسم الحساب</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div><Label>النوع</Label>
              <Select value={form.type} onValueChange={v => setForm({...form, type: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="أصول متداولة">أصول متداولة</SelectItem>
                  <SelectItem value="أصول ثابتة">أصول ثابتة</SelectItem>
                  <SelectItem value="مدينون">مدينون</SelectItem>
                  <SelectItem value="دائنون">دائنون</SelectItem>
                  <SelectItem value="إيرادات">إيرادات</SelectItem>
                  <SelectItem value="مصروفات">مصروفات</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>الرصيد</Label><Input type="number" value={form.balance} onChange={e => setForm({...form, balance: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
