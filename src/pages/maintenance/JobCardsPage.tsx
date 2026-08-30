import { useEffect, useMemo, useState } from "react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Wrench, Clock, CheckCircle, AlertTriangle, Eye } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { useNotifications } from "@/hooks/useNotifications";
import { loadSalesInvoices } from "@/lib/commercialStorage";
import {
  loadMaintenanceJobs,
  saveMaintenanceJobs,
  nextMaintenanceJobId,
  calcMaintenanceCosts,
  DEFECT_TYPES,
  type MaintenanceJob,
  type MaintenanceStatus,
} from "@/lib/maintenanceJobsStorage";

const statusLabels: Record<MaintenanceStatus, string> = {
  pending: "بانتظار الفحص",
  in_progress: "جاري الإصلاح",
  waiting_customer: "بانتظار العميل",
  completed: "تم الإصلاح",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};

export default function JobCardsPage() {
  const { addNotification } = useNotifications();
  const [jobs, setJobs] = useState<MaintenanceJob[]>(() => loadMaintenanceJobs());
  const [viewItem, setViewItem] = useState<MaintenanceJob | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    invoiceRef: "",
    customer: "",
    phone: "",
    product: "",
    productCode: "",
    chassisNo: "",
    faultType: DEFECT_TYPES[0],
    technician: "",
    warrantyStatus: "in_warranty" as "in_warranty" | "out_warranty",
    notes: "",
    laborHours: "2",
    laborRate: "75",
    partsCost: "0",
    discount: "0",
    appointmentAt: "",
    customerApproved: false,
    status: "pending" as MaintenanceStatus,
  });

  useEffect(() => saveMaintenanceJobs(jobs), [jobs]);

  const invoices = useMemo(() => loadSalesInvoices(), []);

  const profitSummary = useMemo(() => {
    let revenue = 0;
    let cost = 0;
    jobs.forEach((j) => {
      const c = calcMaintenanceCosts(j);
      revenue += j.chargedToCustomer;
      cost += c.totalCost - j.discount;
    });
    return { revenue, cost, profit: revenue - cost };
  }, [jobs]);

  const columns = [
    { key: "id", label: "رقم التذكرة" },
    { key: "invoiceRef", label: "فاتورة" },
    { key: "customer", label: "العميل" },
    { key: "product", label: "المنتج" },
    { key: "faultType", label: "العطل" },
    { key: "maintenanceType", label: "النوع", render: (v: string) => v === "free" ? "مجانية" : "مدفوعة" },
    {
      key: "chargedToCustomer",
      label: "المحصّل",
      render: (v: number) => (v > 0 ? `${v.toLocaleString()} ج.م` : "—"),
    },
    { key: "status", label: "الحالة", render: (v: MaintenanceStatus) => <Badge variant="outline">{statusLabels[v]}</Badge> },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: MaintenanceJob) => (
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
      ),
    },
  ];

  const applyInvoice = (invId: string) => {
    const inv = invoices.find((i) => i.id === invId);
    if (!inv) return;
    setForm((f) => ({ ...f, invoiceRef: invId, customer: inv.customer }));
  };

  const handleSave = () => {
    if (!form.customer || !form.chassisNo) {
      toast.error("أدخل العميل ورقم الشاسيه");
      return;
    }
    const isFree = form.warrantyStatus === "in_warranty";
    const laborHours = Number(form.laborHours) || 0;
    const laborRate = Number(form.laborRate) || 0;
    const partsCost = isFree ? 0 : Number(form.partsCost) || 0;
    const discount = Number(form.discount) || 0;
    const costs = calcMaintenanceCosts({
      laborHours,
      laborRate,
      partsCost,
      discount,
      chargedToCustomer: 0,
    } as MaintenanceJob);
    const charged = isFree ? 0 : costs.totalCost - discount;

    const row: MaintenanceJob = {
      id: nextMaintenanceJobId(jobs),
      invoiceRef: form.invoiceRef,
      customer: form.customer,
      phone: form.phone,
      product: form.product,
      productCode: form.productCode,
      chassisNo: form.chassisNo,
      faultType: form.faultType,
      maintenanceType: isFree ? "free" : "paid",
      technician: form.technician,
      status: "pending",
      warrantyStatus: form.warrantyStatus,
      receivedDate: new Date().toISOString().split("T")[0],
      completedDate: "",
      appointmentAt: form.appointmentAt,
      laborHours,
      laborRate,
      partsCost,
      discount,
      chargedToCustomer: charged,
      notes: form.notes,
      customerApproved: form.customerApproved,
    };
    setJobs([row, ...jobs]);
    if (form.appointmentAt) {
      addNotification({
        title: "موعد صيانة",
        message: `تذكير: ${row.id} — ${form.appointmentAt}`,
        type: "info",
      });
    }
    if (!isFree && charged > 0) {
      addNotification({
        title: "تكلفة صيانة",
        message: `إبلاغ العميل ${row.customer}: ${charged.toLocaleString()} ج.م`,
        type: "warning",
      });
    }
    setOpen(false);
    toast.success(isFree ? "صيانة مجانية — التكلفة صفر" : `تم التسجيل — التكلفة ${charged.toLocaleString()} ج.م`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="تذاكر الصيانة"
        subtitle="ربط فاتورة البيع — ضمان — تكلفة وربح"
        actionLabel="تذكرة جديدة"
        onAction={() => setOpen(true)}
        onPrint={() => printTable({ title: "تذاكر الصيانة", columns, data: jobs })}
      />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="إجمالي" value={String(jobs.length)} icon={Wrench} iconColor="bg-primary/10 text-primary" />
        <StatCard title="جاري" value={String(jobs.filter((j) => j.status === "in_progress").length)} icon={AlertTriangle} iconColor="bg-info/10 text-info" />
        <StatCard title="مكتمل" value={String(jobs.filter((j) => ["completed", "delivered"].includes(j.status)).length)} icon={CheckCircle} iconColor="bg-success/10 text-success" />
        <StatCard title="صافي الربح" value={`${profitSummary.profit.toLocaleString()} ج.م`} icon={Clock} iconColor="bg-warning/10 text-warning" />
      </div>
      <DataTable columns={columns} data={jobs} onRowClick={setViewItem} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تذكرة {viewItem?.id}</DialogTitle></DialogHeader>
          {viewItem && (() => {
            const c = calcMaintenanceCosts(viewItem);
            return (
              <div className="space-y-2 py-2 text-sm">
                <p>العميل: {viewItem.customer} — {viewItem.phone}</p>
                <p>الفاتورة: {viewItem.invoiceRef || "—"}</p>
                <p>المنتج: {viewItem.product}</p>
                <p>الحالة: {statusLabels[viewItem.status]}</p>
                <p>مصنعية: {c.laborCost} — قطع: {viewItem.partsCost} — إجمالي تكلفة: {c.totalCost}</p>
                <p>محصّل من العميل: {viewItem.chargedToCustomer} — ربح: {c.netProfit}</p>
                <Select value={viewItem.status} onValueChange={(v) => {
                  const updated = { ...viewItem, status: v as MaintenanceStatus };
                  if (v === "completed") updated.completedDate = new Date().toISOString().split("T")[0];
                  setJobs(jobs.map((j) => (j.id === viewItem.id ? updated : j)));
                  setViewItem(updated);
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(statusLabels).map(([k, lbl]) => (
                      <SelectItem key={k} value={k}>{lbl}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>تذكرة صيانة جديدة</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div className="col-span-2">
              <Label>فاتورة بيع سابقة</Label>
              <Select value={form.invoiceRef} onValueChange={applyInvoice}>
                <SelectTrigger><SelectValue placeholder="اختر فاتورة" /></SelectTrigger>
                <SelectContent>
                  {invoices.map((i) => (
                    <SelectItem key={i.id} value={i.id}>{i.id} — {i.customer}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>العميل</Label><Input value={form.customer} onChange={(e) => setForm({ ...form, customer: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><Label>المنتج</Label><Input value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} /></div>
            <div><Label>كود الصنف</Label><Input value={form.productCode} onChange={(e) => setForm({ ...form, productCode: e.target.value })} /></div>
            <div><Label>الشاسيه</Label><Input value={form.chassisNo} onChange={(e) => setForm({ ...form, chassisNo: e.target.value })} /></div>
            <div><Label>نوع العطل</Label>
              <Select value={form.faultType} onValueChange={(v) => setForm({ ...form, faultType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{DEFECT_TYPES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>الضمان</Label>
              <Select value={form.warrantyStatus} onValueChange={(v) => setForm({ ...form, warrantyStatus: v as "in_warranty" | "out_warranty" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="in_warranty">داخل الضمان (مجاني)</SelectItem>
                  <SelectItem value="out_warranty">خارج الضمان (مدفوع)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>ساعات العمل</Label><Input type="number" value={form.laborHours} onChange={(e) => setForm({ ...form, laborHours: e.target.value })} /></div>
            <div><Label>سعر الساعة</Label><Input type="number" value={form.laborRate} onChange={(e) => setForm({ ...form, laborRate: e.target.value })} /></div>
            <div><Label>قطع الغيار</Label><Input type="number" value={form.partsCost} onChange={(e) => setForm({ ...form, partsCost: e.target.value })} disabled={form.warrantyStatus === "in_warranty"} /></div>
            <div><Label>خصم</Label><Input type="number" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} /></div>
            <div><Label>موعد</Label><Input type="date" value={form.appointmentAt} onChange={(e) => setForm({ ...form, appointmentAt: e.target.value })} /></div>
            <div className="col-span-2 flex items-center gap-2">
              <Checkbox checked={form.customerApproved} onCheckedChange={(c) => setForm({ ...form, customerApproved: !!c })} />
              <Label>موافقة العميل على التكلفة</Label>
            </div>
            <div className="col-span-2"><Label>ملاحظات</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>تسجيل</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
