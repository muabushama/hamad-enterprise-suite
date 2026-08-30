import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Edit, Trash2, Printer } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { useNotifications } from "@/hooks/useNotifications";
import {
  loadComplaints,
  saveComplaints,
  nextComplaintId,
  COMPLAINT_DEPARTMENTS,
  COMPLAINT_PRIORITIES,
  COMPLAINT_PROBLEM_TYPES,
  COMPLAINT_STATUSES,
  type Complaint,
  type ComplaintStatus,
} from "@/lib/complaintsStorage";

const emptyForm = () => ({
  customerName: "",
  customerRef: "",
  details: "",
  department: COMPLAINT_DEPARTMENTS[0],
  problemType: COMPLAINT_PROBLEM_TYPES[0],
  priority: COMPLAINT_PRIORITIES[0],
  assignedTo: "",
  resolutionPlan: "",
  customerContactAt: "",
  actionsTaken: "",
  closureNotes: "",
  status: "new" as ComplaintStatus,
  satisfactionScore: "",
});

export default function SupportTicketsPage() {
  const { addNotification } = useNotifications();
  const [rows, setRows] = useState<Complaint[]>(() => loadComplaints());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Complaint | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<Complaint | null>(null);

  useEffect(() => saveComplaints(rows), [rows]);

  const stats = useMemo(() => ({
    total: rows.length,
    open: rows.filter((r) => !["closed", "resolved"].includes(r.status)).length,
    resolved: rows.filter((r) => r.status === "resolved" || r.status === "closed").length,
    urgent: rows.filter((r) => r.priority === "عاجلة").length,
  }), [rows]);

  const openEdit = (row: Complaint) => {
    setEditItem(row);
    setForm({
      customerName: row.customerName,
      customerRef: row.customerRef,
      details: row.details,
      department: row.department,
      problemType: row.problemType,
      priority: row.priority,
      assignedTo: row.assignedTo,
      resolutionPlan: row.resolutionPlan,
      customerContactAt: row.customerContactAt,
      actionsTaken: row.actionsTaken,
      closureNotes: row.closureNotes,
      status: row.status,
      satisfactionScore: row.satisfactionScore != null ? String(row.satisfactionScore) : "",
    });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم الشكوى" },
    { key: "customerName", label: "العميل" },
    { key: "problemType", label: "نوع المشكلة" },
    { key: "priority", label: "الأولوية" },
    { key: "department", label: "القسم" },
    { key: "assignedTo", label: "المسؤول", render: (v: string) => v || "—" },
    { key: "createdAt", label: "التاريخ", render: (v: string) => v.split("T")[0] },
    { key: "status", label: "الحالة", render: (v: ComplaintStatus) => <StatusBadge status={v} /> },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: Complaint) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ),
    },
  ];

  const notifyStatus = (c: Complaint, prev?: ComplaintStatus) => {
    if (!prev || prev === c.status) return;
    addNotification({
      title: "تحديث حالة شكوى",
      message: `${c.id}: ${COMPLAINT_STATUSES[prev]} → ${COMPLAINT_STATUSES[c.status]}`,
      type: "info",
    });
    if (c.status === "resolved") {
      addNotification({
        title: "استبيان رضا العميل",
        message: `تم إرسال دعوة تقييم لـ ${c.customerName} بعد حل الشكوى ${c.id}`,
        type: "success",
      });
    }
  };

  const handleSave = () => {
    if (!form.customerName || !form.details) {
      toast.error("يرجى إدخال اسم العميل وتفاصيل الشكوى");
      return;
    }
    if (editItem) {
      const updated: Complaint = {
        ...editItem,
        ...form,
        satisfactionScore: form.satisfactionScore ? Number(form.satisfactionScore) : null,
      };
      setRows(rows.map((r) => (r.id === editItem.id ? updated : r)));
      notifyStatus(updated, editItem.status);
      if (form.assignedTo && !editItem.assignedTo) {
        addNotification({
          title: "شكوى جديدة مسندة",
          message: `تم إسناد ${editItem.id} إلى ${form.assignedTo}`,
          type: "warning",
        });
      }
      toast.success("تم حفظ الشكوى");
    } else {
      const row: Complaint = {
        id: nextComplaintId(rows),
        customerName: form.customerName,
        customerRef: form.customerRef,
        details: form.details,
        createdAt: new Date().toISOString(),
        department: form.department,
        problemType: form.problemType,
        priority: form.priority,
        status: form.assignedTo ? "assigned" : "new",
        assignedTo: form.assignedTo,
        resolutionPlan: form.resolutionPlan,
        customerContactAt: form.customerContactAt,
        actionsTaken: form.actionsTaken,
        closureNotes: form.closureNotes,
        satisfactionScore: null,
        attachments: [],
      };
      setRows([row, ...rows]);
      addNotification({
        title: "شكوى جديدة",
        message: `تم تسجيل ${row.id} — ${row.customerName}`,
        type: "warning",
      });
      if (row.assignedTo) {
        addNotification({
          title: "إسناد شكوى",
          message: `${row.id} مسندة إلى ${row.assignedTo}`,
          type: "info",
        });
      }
      toast.success("تم تسجيل الشكوى");
    }
    setOpen(false);
    setEditItem(null);
    setForm(emptyForm());
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="إدارة الشكاوى"
        subtitle="تسجيل ومتابعة وحل شكاوى العملاء"
        actionLabel="شكوى جديدة"
        onAction={() => { setEditItem(null); setForm(emptyForm()); setOpen(true); }}
        onPrint={() => printTable({ title: "الشكاوى", columns, data: rows })}
      />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">الإجمالي</p><p className="text-xl font-bold">{stats.total}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">مفتوحة</p><p className="text-xl font-bold">{stats.open}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">محلولة/مغلقة</p><p className="text-xl font-bold">{stats.resolved}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">عاجلة</p><p className="text-xl font-bold">{stats.urgent}</p></CardContent></Card>
      </div>
      <DataTable columns={columns} data={rows} onRowClick={openEdit} />

      <Card>
        <CardHeader><CardTitle className="text-base">تقرير شهري (إدارة)</CardTitle></CardHeader>
        <CardContent className="text-sm grid grid-cols-2 md:grid-cols-4 gap-3">
          {COMPLAINT_DEPARTMENTS.map((d) => (
            <div key={d} className="rounded border p-2">
              <p className="text-muted-foreground text-xs">{d}</p>
              <p className="font-semibold">{rows.filter((r) => r.department === d).length} شكوى</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "متابعة الشكوى" : "شكوى جديدة"}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>اسم العميل</Label><Input value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></div>
              <div><Label>رقم/معرّف العميل</Label><Input value={form.customerRef} onChange={(e) => setForm({ ...form, customerRef: e.target.value })} /></div>
            </div>
            <div><Label>تفاصيل الشكوى</Label><Textarea value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} rows={3} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>القسم</Label>
                <Select value={form.department} onValueChange={(v) => setForm({ ...form, department: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{COMPLAINT_DEPARTMENTS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>نوع المشكلة</Label>
                <Select value={form.problemType} onValueChange={(v) => setForm({ ...form, problemType: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{COMPLAINT_PROBLEM_TYPES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>الأولوية</Label>
                <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{COMPLAINT_PRIORITIES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>مسند إلى</Label><Input value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })} /></div>
            </div>
            {editItem && (
              <>
                <div><Label>خطة الحل</Label><Textarea value={form.resolutionPlan} onChange={(e) => setForm({ ...form, resolutionPlan: e.target.value })} /></div>
                <div><Label>موعد التواصل مع العميل</Label><Input type="date" value={form.customerContactAt} onChange={(e) => setForm({ ...form, customerContactAt: e.target.value })} /></div>
                <div><Label>الإجراءات المتخذة</Label><Textarea value={form.actionsTaken} onChange={(e) => setForm({ ...form, actionsTaken: e.target.value })} /></div>
                <div><Label>الحالة</Label>
                  <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as ComplaintStatus })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(COMPLAINT_STATUSES).map(([k, lbl]) => (
                        <SelectItem key={k} value={k}>{lbl}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>ملاحظات الإغلاق</Label><Textarea value={form.closureNotes} onChange={(e) => setForm({ ...form, closureNotes: e.target.value })} /></div>
                <div><Label>تقييم العميل (1-5)</Label><Input type="number" min={1} max={5} value={form.satisfactionScore} onChange={(e) => setForm({ ...form, satisfactionScore: e.target.value })} /></div>
              </>
            )}
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ" : "تسجيل"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="حذف الشكوى"
        description="هل تريد حذف هذه الشكوى؟"
        onConfirm={() => {
          if (deleteItem) {
            setRows(rows.filter((r) => r.id !== deleteItem.id));
            toast.success("تم الحذف");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
