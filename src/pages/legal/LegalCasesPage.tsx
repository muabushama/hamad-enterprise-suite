import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Scale, Calendar, AlertTriangle, FileText, Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialCases = [
  { id: "CASE-001", title: "قضية تعويض شحنة تالفة", type: "تجاري", opponent: "شركة الشحن الدولية", lawyer: "أ/ محمد عبدالرحمن", court: "محكمة القاهرة الاقتصادية", nextSession: "2026-05-15", status: "active", amount: 250000, filingDate: "2026-02-10", notes: "تلف 20 اسكوتر أثناء الشحن" },
  { id: "CASE-002", title: "نزاع عقد إيجار فرع المنصورة", type: "عقاري", opponent: "المالك - حسن أحمد", lawyer: "أ/ سارة خالد", court: "محكمة المنصورة الابتدائية", nextSession: "2026-06-01", status: "active", amount: 80000, filingDate: "2025-11-20", notes: "زيادة غير مبررة في الإيجار" },
  { id: "CASE-003", title: "تحصيل شيكات مرتجعة", type: "جنائي", opponent: "عميل - أحمد سمير", lawyer: "أ/ محمد عبدالرحمن", court: "محكمة الجنح", nextSession: "", status: "won", amount: 45000, filingDate: "2025-09-01", notes: "حكم نهائي لصالح الشركة" },
];

const statusLabels: Record<string, string> = { active: "جارية", won: "ربح", lost: "خسارة", settled: "تسوية", pending: "قيد التقديم" };

export default function LegalCasesPage() {
  const [cases, setCases] = useState(initialCases);
  const [viewItem, setViewItem] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", type: "تجاري", opponent: "", lawyer: "", court: "", nextSession: "", amount: "", notes: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const columns = [
    { key: "id", label: "رقم القضية" },
    { key: "title", label: "العنوان" },
    { key: "type", label: "النوع", render: (v: string) => <Badge variant="outline">{v}</Badge> },
    { key: "opponent", label: "الخصم" },
    { key: "lawyer", label: "المحامي" },
    { key: "nextSession", label: "الجلسة القادمة", render: (v: string) => v || "—" },
    { key: "amount", label: "المبلغ", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "status", label: "الحالة", render: (v: string) => <Badge variant={v === "won" ? "default" : v === "active" ? "secondary" : "destructive"}>{statusLabels[v]}</Badge> },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
    )}
  ];

  const handleSave = () => {
    if (!form.title) { toast.error("أدخل عنوان القضية"); return; }
    setCases([{ id: `CASE-${String(cases.length + 1).padStart(3, "0")}`, ...form, amount: Number(form.amount) || 0, status: "pending", filingDate: new Date().toISOString().split("T")[0] }, ...cases]);
    setOpen(false);
    toast.success("تم تسجيل القضية");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الشؤون القانونية" subtitle="قضايا ومواعيد جلسات وأرشفة مستندات" actionLabel="قضية جديدة" onAction={() => { setForm({ title: "", type: "تجاري", opponent: "", lawyer: "", court: "", nextSession: "", amount: "", notes: "" }); setOpen(true); }} onPrint={() => printTable({ title: "الشؤون القانونية", columns, data: cases })} />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="إجمالي القضايا" value={String(cases.length)} icon={Scale} iconColor="bg-primary/10 text-primary" />
        <StatCard title="قضايا جارية" value={String(cases.filter(c => c.status === "active").length)} icon={Calendar} iconColor="bg-warning/10 text-warning" />
        <StatCard title="جلسات قادمة" value={String(cases.filter(c => c.nextSession && c.status === "active").length)} icon={AlertTriangle} iconColor="bg-info/10 text-info" />
        <StatCard title="مبالغ متنازع عليها" value={`${cases.filter(c => c.status === "active").reduce((s, c) => s + c.amount, 0).toLocaleString()} ج.م`} icon={FileText} iconColor="bg-destructive/10 text-destructive" />
      </div>
      <DataTable columns={columns} data={cases} onRowClick={row => setViewItem(row)} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{viewItem?.title}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({ "رقم القضية": viewItem.id, "العنوان": viewItem.title, "النوع": viewItem.type, "الخصم": viewItem.opponent, "المحامي": viewItem.lawyer, "المحكمة": viewItem.court, "تاريخ التقديم": viewItem.filingDate, "الجلسة القادمة": viewItem.nextSession || "لا يوجد", "المبلغ": `${viewItem.amount.toLocaleString()} ج.م`, "الحالة": statusLabels[viewItem.status], "ملاحظات": viewItem.notes || "—" }).map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-border/50 pb-1.5">
                  <span className="text-sm text-muted-foreground">{k}</span>
                  <span className="text-sm font-medium">{v}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>تسجيل قضية جديدة</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2"><Label>عنوان القضية</Label><Input value={form.title} onChange={e => setForm({...form, title: e.target.value})} /></div>
            <div><Label>النوع</Label><Select value={form.type} onValueChange={v => setForm({...form, type: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="تجاري">تجاري</SelectItem><SelectItem value="عقاري">عقاري</SelectItem><SelectItem value="جنائي">جنائي</SelectItem><SelectItem value="عمالي">عمالي</SelectItem></SelectContent></Select></div>
            <div><Label>الخصم</Label><Input value={form.opponent} onChange={e => setForm({...form, opponent: e.target.value})} /></div>
            <div><Label>المحامي</Label><Input value={form.lawyer} onChange={e => setForm({...form, lawyer: e.target.value})} /></div>
            <div><Label>المحكمة</Label><Input value={form.court} onChange={e => setForm({...form, court: e.target.value})} /></div>
            <div><Label>الجلسة القادمة</Label><Input type="date" value={form.nextSession} onChange={e => setForm({...form, nextSession: e.target.value})} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} /></div>
            <div className="col-span-2"><Label>ملاحظات</Label><Textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>تسجيل</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setCases(cases.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
