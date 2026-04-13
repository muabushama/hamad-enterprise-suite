import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Edit , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";

const initialPayroll = [
  { id: "EMP-001", name: "أحمد محمد", baseSalary: "8,000", incentives: "1,500", deductions: "500", tax: "450", insurance: "320", net: "8,230" },
  { id: "EMP-002", name: "محمود حسن", baseSalary: "7,500", incentives: "1,000", deductions: "200", tax: "380", insurance: "300", net: "7,620" },
  { id: "EMP-003", name: "خالد أحمد", baseSalary: "9,000", incentives: "2,000", deductions: "0", tax: "550", insurance: "360", net: "10,090" },
  { id: "EMP-004", name: "سارة محمد", baseSalary: "8,500", incentives: "1,200", deductions: "300", tax: "470", insurance: "340", net: "8,590" },
];

export default function PayrollPage() {
  const [payroll, setPayroll] = useState(initialPayroll);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ baseSalary: "", incentives: "", deductions: "", tax: "", insurance: "" });

  const openEdit = (row: any) => {
    setEditItem(row);
    setForm({ baseSalary: row.baseSalary.replace(/,/g, ""), incentives: row.incentives.replace(/,/g, ""), deductions: row.deductions.replace(/,/g, ""), tax: row.tax.replace(/,/g, ""), insurance: row.insurance.replace(/,/g, "") });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "الكود" },
    { key: "name", label: "الاسم" },
    { key: "baseSalary", label: "الراتب الأساسي" },
    { key: "incentives", label: "الحوافز" },
    { key: "deductions", label: "الخصومات" },
    { key: "tax", label: "الضرائب" },
    { key: "insurance", label: "التأمين" },
    { key: "net", label: "صافي الراتب (ج.م)" },
    {
      key: "actions", label: "إجراءات", render: (_: any, row: any) => (
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
      )
    },
  ];

  const handleSave = () => {
    if (!editItem) return;
    const net = Number(form.baseSalary) + Number(form.incentives) - Number(form.deductions) - Number(form.tax) - Number(form.insurance);
    setPayroll(payroll.map(p => p.id === editItem.id ? {
      ...p,
      baseSalary: Number(form.baseSalary).toLocaleString(),
      incentives: Number(form.incentives).toLocaleString(),
      deductions: Number(form.deductions).toLocaleString(),
      tax: Number(form.tax).toLocaleString(),
      insurance: Number(form.insurance).toLocaleString(),
      net: net.toLocaleString(),
    } : p));
    toast.success("تم تعديل بيانات الراتب");
    setOpen(false); setEditItem(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الرواتب" subtitle="حساب وإدارة رواتب الموظفين - الخصومات والحوافز والضرائب" onPrint={() => printTable({ title: "الرواتب", columns, data: payroll })} />
      <DataTable columns={columns} data={payroll} />
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تعديل راتب {editItem?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>الراتب الأساسي</Label><Input type="number" value={form.baseSalary} onChange={e => setForm({...form, baseSalary: e.target.value})} /></div>
            <div><Label>الحوافز</Label><Input type="number" value={form.incentives} onChange={e => setForm({...form, incentives: e.target.value})} /></div>
            <div><Label>الخصومات</Label><Input type="number" value={form.deductions} onChange={e => setForm({...form, deductions: e.target.value})} /></div>
            <div><Label>الضرائب</Label><Input type="number" value={form.tax} onChange={e => setForm({...form, tax: e.target.value})} /></div>
            <div><Label>التأمين</Label><Input type="number" value={form.insurance} onChange={e => setForm({...form, insurance: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>حفظ التعديلات</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
