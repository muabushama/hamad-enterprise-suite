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
import { Wrench, Clock, CheckCircle, AlertTriangle, Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialJobs = [
  { id: "JC-001", chassisNo: "YD-T9-2026-00003", customer: "سامي حسن", phone: "01012345678", product: "اسكوتر Yadea T9", faultType: "بطارية لا تشحن", technician: "محمد الفني", status: "in_progress", warrantyStatus: "in_warranty", receivedDate: "2026-04-10", completedDate: "", partsCost: 0, laborCost: 0, totalCost: 0, notes: "فحص أولي: مشكلة في الشاحن" },
  { id: "JC-002", chassisNo: "YD-T9-2026-00002", customer: "أحمد محمد", phone: "01098765432", product: "اسكوتر Yadea T9", faultType: "فرامل أمامية تحتاج تغيير", technician: "علي الميكانيكي", status: "completed", warrantyStatus: "out_warranty", receivedDate: "2026-04-05", completedDate: "2026-04-07", partsCost: 350, laborCost: 150, totalCost: 500, notes: "تم تغيير الفرامل" },
  { id: "JC-003", chassisNo: "JP-TRK-2026-00001", customer: "خالد إبراهيم", phone: "01155544433", product: "تروسيكل Jinpeng", faultType: "صوت غريب في الموتور", technician: "", status: "pending", warrantyStatus: "in_warranty", receivedDate: "2026-04-12", completedDate: "", partsCost: 0, laborCost: 0, totalCost: 0, notes: "" },
];

const statusLabels: Record<string, string> = { pending: "بانتظار الفحص", in_progress: "جاري الإصلاح", completed: "تم الإصلاح", delivered: "تم التسليم", cancelled: "ملغي" };
const warrantyLabels: Record<string, string> = { in_warranty: "داخل الضمان", out_warranty: "خارج الضمان" };

export default function JobCardsPage() {
  const [jobs, setJobs] = useState(initialJobs);
  const [viewItem, setViewItem] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ chassisNo: "", customer: "", phone: "", product: "", faultType: "", technician: "", warrantyStatus: "in_warranty", notes: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const columns = [
    { key: "id", label: "رقم التذكرة" },
    { key: "chassisNo", label: "الشاسيه", render: (v: string) => <span className="font-mono text-xs">{v}</span> },
    { key: "customer", label: "العميل" },
    { key: "product", label: "المنتج" },
    { key: "faultType", label: "نوع العطل" },
    { key: "technician", label: "الفني", render: (v: string) => v || "—" },
    { key: "warrantyStatus", label: "الضمان", render: (v: string) => <Badge variant={v === "in_warranty" ? "default" : "destructive"}>{warrantyLabels[v]}</Badge> },
    { key: "totalCost", label: "التكلفة", render: (v: number) => v > 0 ? `${v.toLocaleString()} ج.م` : "—" },
    { key: "status", label: "الحالة", render: (v: string) => <Badge variant={v === "completed" ? "secondary" : v === "in_progress" ? "default" : "outline"}>{statusLabels[v]}</Badge> },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
    )}
  ];

  const handleSave = () => {
    if (!form.chassisNo || !form.customer) { toast.error("أدخل البيانات المطلوبة"); return; }
    setJobs([{ id: `JC-${String(jobs.length + 1).padStart(3, "0")}`, ...form, status: "pending", receivedDate: new Date().toISOString().split("T")[0], completedDate: "", partsCost: 0, laborCost: 0, totalCost: 0 }, ...jobs]);
    setOpen(false);
    toast.success("تم إنشاء تذكرة الصيانة");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="تذاكر الصيانة" subtitle="Job Cards - تتبع الصيانة والضمان" actionLabel="تذكرة جديدة" onAction={() => { setForm({ chassisNo: "", customer: "", phone: "", product: "", faultType: "", technician: "", warrantyStatus: "in_warranty", notes: "" }); setOpen(true); }} onPrint={() => printTable({ title: "تذاكر الصيانة", columns, data: jobs })} />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="إجمالي التذاكر" value={String(jobs.length)} icon={Wrench} iconColor="bg-primary/10 text-primary" />
        <StatCard title="بانتظار الفحص" value={String(jobs.filter(j => j.status === "pending").length)} icon={Clock} iconColor="bg-warning/10 text-warning" />
        <StatCard title="جاري الإصلاح" value={String(jobs.filter(j => j.status === "in_progress").length)} icon={AlertTriangle} iconColor="bg-info/10 text-info" />
        <StatCard title="تم الإصلاح" value={String(jobs.filter(j => j.status === "completed").length)} icon={CheckCircle} iconColor="bg-success/10 text-success" />
      </div>
      <DataTable columns={columns} data={jobs} onRowClick={row => setViewItem(row)} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تذكرة صيانة - {viewItem?.id}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({ "رقم التذكرة": viewItem.id, "الشاسيه": viewItem.chassisNo, "العميل": viewItem.customer, "الهاتف": viewItem.phone, "المنتج": viewItem.product, "نوع العطل": viewItem.faultType, "الفني": viewItem.technician || "لم يُعيّن", "الضمان": warrantyLabels[viewItem.warrantyStatus], "تاريخ الاستلام": viewItem.receivedDate, "تاريخ الانتهاء": viewItem.completedDate || "لم ينتهِ", "قطع غيار": `${viewItem.partsCost.toLocaleString()} ج.م`, "مصنعية": `${viewItem.laborCost.toLocaleString()} ج.م`, "التكلفة الكلية": `${viewItem.totalCost.toLocaleString()} ج.م`, "الحالة": statusLabels[viewItem.status], "ملاحظات": viewItem.notes || "—" }).map(([k, v]) => (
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
          <DialogHeader><DialogTitle>تذكرة صيانة جديدة</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div><Label>رقم الشاسيه</Label><Input value={form.chassisNo} onChange={e => setForm({...form, chassisNo: e.target.value})} /></div>
            <div><Label>حالة الضمان</Label>
              <Select value={form.warrantyStatus} onValueChange={v => setForm({...form, warrantyStatus: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="in_warranty">داخل الضمان</SelectItem><SelectItem value="out_warranty">خارج الضمان</SelectItem></SelectContent></Select>
            </div>
            <div><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} /></div>
            <div><Label>الهاتف</Label><Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
            <div className="col-span-2"><Label>المنتج</Label><Input value={form.product} onChange={e => setForm({...form, product: e.target.value})} /></div>
            <div className="col-span-2"><Label>نوع العطل</Label><Input value={form.faultType} onChange={e => setForm({...form, faultType: e.target.value})} /></div>
            <div className="col-span-2"><Label>الفني المسؤول</Label><Input value={form.technician} onChange={e => setForm({...form, technician: e.target.value})} /></div>
            <div className="col-span-2"><Label>ملاحظات</Label><Textarea value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} rows={2} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>إنشاء التذكرة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setJobs(jobs.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
