import { useState } from "react";
import { getDemoData } from "@/lib/demoData";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ClipboardList, CheckCircle, AlertTriangle, Eye , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";

const initialCounts = [
  { id: "SC-001", type: "periodic", warehouse: "مخزن المحل الرئيسي", date: "2026-03-31", committee: "أحمد + محمود + سامي", totalItems: 450, matched: 440, surplus: 5, deficit: 5, status: "completed", notes: "جرد ربع سنوي" },
  { id: "SC-002", type: "surprise", warehouse: "مخزن المكتب", date: "2026-04-10", committee: "خالد + علي", totalItems: 180, matched: 178, surplus: 1, deficit: 1, status: "completed", notes: "جرد مفاجئ" },
  { id: "SC-003", type: "periodic", warehouse: "مخزن الفرع - الإسكندرية", date: "2026-06-30", committee: "فريق الإسكندرية", totalItems: 0, matched: 0, surplus: 0, deficit: 0, status: "planned", notes: "جرد نصف سنوي" },
];

const typeLabels: Record<string, string> = { periodic: "دوري", surprise: "مفاجئ", full: "كامل", partial: "جزئي" };
const statusLabels: Record<string, string> = { planned: "مخطط", in_progress: "جاري", completed: "مكتمل", approved: "معتمد" };

export default function StocktakePage() {
  const [counts, setCounts] = useState(() => getDemoData(initialCounts));
  const [viewItem, setViewItem] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: "periodic", warehouse: "", date: "", committee: "", notes: "" });

  const columns = [
    { key: "id", label: "رقم الجرد" },
    { key: "type", label: "النوع", render: (v: string) => <Badge variant="outline">{typeLabels[v]}</Badge> },
    { key: "warehouse", label: "المخزن" },
    { key: "date", label: "التاريخ" },
    { key: "totalItems", label: "إجمالي الأصناف" },
    { key: "matched", label: "مطابق", render: (v: number) => <span className="text-green-600">{v}</span> },
    { key: "deficit", label: "عجز", render: (v: number) => v > 0 ? <span className="text-red-600">{v}</span> : "0" },
    { key: "surplus", label: "فائض", render: (v: number) => v > 0 ? <span className="text-blue-600">{v}</span> : "0" },
    { key: "status", label: "الحالة", render: (v: string) => <Badge variant={v === "completed" ? "secondary" : v === "approved" ? "default" : "outline"}>{statusLabels[v]}</Badge> },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
    )}
  ];

  const handleSave = () => {
    if (!form.warehouse) { toast.error("اختر المخزن"); return; }
    setCounts([{ id: `SC-${String(counts.length + 1).padStart(3, "0")}`, ...form, totalItems: 0, matched: 0, surplus: 0, deficit: 0, status: "planned" }, ...counts]);
    setOpen(false);
    toast.success("تم إنشاء أمر الجرد");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الجرد" subtitle="الجرد الدوري والمفاجئ بالباركود" actionLabel="جرد جديد" onAction={() => { setForm({ type: "periodic", warehouse: "", date: new Date().toISOString().split("T")[0], committee: "", notes: "" }); setOpen(true); }} onPrint={() => printTable({ title: "الجرد", columns, data: counts })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="عمليات جرد" value={String(counts.length)} icon={ClipboardList} iconColor="bg-primary/10 text-primary" />
        <StatCard title="مكتمل" value={String(counts.filter(c => c.status === "completed").length)} icon={CheckCircle} iconColor="bg-success/10 text-success" />
        <StatCard title="إجمالي العجز" value={String(counts.reduce((s, c) => s + c.deficit, 0))} icon={AlertTriangle} iconColor="bg-destructive/10 text-destructive" />
      </div>
      <DataTable columns={columns} data={counts} onRowClick={row => setViewItem(row)} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الجرد - {viewItem?.id}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({ "رقم الجرد": viewItem.id, "النوع": typeLabels[viewItem.type], "المخزن": viewItem.warehouse, "التاريخ": viewItem.date, "اللجنة": viewItem.committee, "إجمالي الأصناف": viewItem.totalItems, "مطابق": viewItem.matched, "عجز": viewItem.deficit, "فائض": viewItem.surplus, "الحالة": statusLabels[viewItem.status], "ملاحظات": viewItem.notes || "—" }).map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-border/50 pb-1.5">
                  <span className="text-sm text-muted-foreground">{k}</span>
                  <span className="text-sm font-medium">{String(v)}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>أمر جرد جديد</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>النوع</Label><Select value={form.type} onValueChange={v => setForm({...form, type: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(typeLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>المخزن</Label><Input value={form.warehouse} onChange={e => setForm({...form, warehouse: e.target.value})} /></div>
            <div><Label>التاريخ</Label><Input type="date" value={form.date} onChange={e => setForm({...form, date: e.target.value})} /></div>
            <div><Label>لجنة الجرد</Label><Input value={form.committee} onChange={e => setForm({...form, committee: e.target.value})} placeholder="أسماء أعضاء اللجنة" /></div>
            <div><Label>ملاحظات</Label><Input value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>إنشاء</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
