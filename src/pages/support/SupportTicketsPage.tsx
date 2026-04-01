import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const initialTickets = [
  { id: "TKT-001", customer: "شركة النور", subject: "مشكلة في المنتج", priority: "عالية", assignedTo: "خدمة العملاء", date: "2026-03-28", status: "pending" },
  { id: "TKT-002", customer: "مؤسسة الأمل", subject: "تأخير في التسليم", priority: "متوسطة", assignedTo: "المخازن", date: "2026-03-27", status: "pending" },
  { id: "TKT-003", customer: "محلات السلام", subject: "طلب استبدال", priority: "منخفضة", assignedTo: "خدمة العملاء", date: "2026-03-25", status: "completed" },
];

const columns = [
  { key: "id", label: "رقم التذكرة" },
  { key: "customer", label: "العميل" },
  { key: "subject", label: "الموضوع" },
  { key: "priority", label: "الأولوية" },
  { key: "assignedTo", label: "مسند إلى" },
  { key: "date", label: "التاريخ" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState(initialTickets);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ customer: "", subject: "", priority: "متوسطة", assignedTo: "خدمة العملاء", details: "" });

  const handleAdd = () => {
    if (!form.customer || !form.subject) { toast.error("يرجى ملء جميع الحقول"); return; }
    setTickets([{
      id: `TKT-${String(tickets.length + 1).padStart(3, "0")}`,
      customer: form.customer, subject: form.subject, priority: form.priority,
      assignedTo: form.assignedTo, date: new Date().toISOString().split("T")[0], status: "pending",
    }, ...tickets]);
    setOpen(false);
    setForm({ customer: "", subject: "", priority: "متوسطة", assignedTo: "خدمة العملاء", details: "" });
    toast.success("تم إنشاء التذكرة");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="خدمة العملاء" subtitle="إدارة شكاوى وطلبات العملاء" actionLabel="تذكرة جديدة" onAction={() => setOpen(true)} />
      <DataTable columns={columns} data={tickets} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تذكرة جديدة</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>العميل</Label><Input value={form.customer} onChange={e => setForm({...form, customer: e.target.value})} /></div>
            <div><Label>الموضوع</Label><Input value={form.subject} onChange={e => setForm({...form, subject: e.target.value})} /></div>
            <div><Label>الأولوية</Label>
              <Select value={form.priority} onValueChange={v => setForm({...form, priority: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="عالية">عالية</SelectItem><SelectItem value="متوسطة">متوسطة</SelectItem><SelectItem value="منخفضة">منخفضة</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>مسند إلى</Label>
              <Select value={form.assignedTo} onValueChange={v => setForm({...form, assignedTo: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="خدمة العملاء">خدمة العملاء</SelectItem><SelectItem value="المبيعات">المبيعات</SelectItem><SelectItem value="المخازن">المخازن</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>التفاصيل</Label><Textarea value={form.details} onChange={e => setForm({...form, details: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إنشاء التذكرة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
