import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Edit } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { useNotifications } from "@/hooks/useNotifications";
import {
  loadSuggestions,
  saveSuggestions,
  nextSuggestionId,
  SUGGESTION_CATEGORIES,
  type Suggestion,
  type SuggestionStatus,
} from "@/lib/suggestionsStorage";

export default function SuggestionsPage() {
  const { addNotification } = useNotifications();
  const [rows, setRows] = useState<Suggestion[]>(() => loadSuggestions());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Suggestion | null>(null);
  const [form, setForm] = useState({
    title: "",
    submitterType: "customer" as "customer" | "employee",
    submitterName: "",
    content: "",
    category: SUGGESTION_CATEGORIES[0],
    status: "pending" as SuggestionStatus,
    reviewerNotes: "",
    rejectionReason: "",
  });

  useEffect(() => saveSuggestions(rows), [rows]);

  const columns = [
    { key: "id", label: "الرقم" },
    { key: "title", label: "العنوان" },
    { key: "submitterName", label: "مقدّم الاقتراح" },
    { key: "category", label: "التصنيف" },
    { key: "createdAt", label: "التاريخ" },
    { key: "status", label: "الحالة", render: (v: SuggestionStatus) => <StatusBadge status={v} /> },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: Suggestion) => (
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setEditItem(row); setForm({ title: row.title, submitterType: row.submitterType, submitterName: row.submitterName, content: row.content, category: row.category, status: row.status, reviewerNotes: row.reviewerNotes, rejectionReason: row.rejectionReason }); setOpen(true); }}><Edit className="h-4 w-4" /></Button>
      ),
    },
  ];

  const handleSave = () => {
    if (!form.title || !form.content) {
      toast.error("أدخل العنوان والمحتوى");
      return;
    }
    if (editItem) {
      const prev = editItem.status;
      const updated: Suggestion = { ...editItem, ...form };
      setRows(rows.map((r) => (r.id === editItem.id ? updated : r)));
      if (prev !== updated.status) {
        if (updated.status === "accepted") {
          addNotification({ title: "قبول مقترح", message: `تم قبول ${updated.id} — ${updated.submitterName}`, type: "success" });
        }
        if (updated.status === "rejected") {
          addNotification({
            title: "رفض مقترح",
            message: `${updated.submitterName}: ${updated.rejectionReason || "لم يُحدد السبب"}`,
            type: "warning",
          });
        }
      }
      toast.success("تم الحفظ");
    } else {
      const row: Suggestion = {
        id: nextSuggestionId(rows),
        title: form.title,
        submitterType: form.submitterType,
        submitterName: form.submitterName,
        content: form.content,
        category: form.category,
        createdAt: new Date().toISOString().split("T")[0],
        status: "pending",
        reviewerNotes: "",
        rejectionReason: "",
      };
      setRows([row, ...rows]);
      addNotification({ title: "مقترح جديد", message: `${row.title} — بانتظار مراجعة الإدارة`, type: "info" });
      toast.success("تم تسجيل المقترح");
    }
    setOpen(false);
    setEditItem(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="إدارة المقترحات" subtitle="تسجيل ومراجعة مقترحات العملاء والموظفين" actionLabel="مقترح جديد" onAction={() => { setEditItem(null); setForm({ title: "", submitterType: "customer", submitterName: "", content: "", category: SUGGESTION_CATEGORIES[0], status: "pending", reviewerNotes: "", rejectionReason: "" }); setOpen(true); }} onPrint={() => printTable({ title: "إدارة المقترحات", columns, data: rows })} />
      <DataTable columns={columns} data={rows} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "مراجعة المقترح" : "مقترح جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>العنوان</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} disabled={!!editItem && editItem.status !== "pending"} /></div>
            {!editItem && (
              <>
                <div><Label>نوع المقدّم</Label>
                  <Select value={form.submitterType} onValueChange={(v) => setForm({ ...form, submitterType: v as "customer" | "employee" })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="customer">عميل</SelectItem><SelectItem value="employee">موظف</SelectItem></SelectContent>
                  </Select>
                </div>
                <div><Label>الاسم</Label><Input value={form.submitterName} onChange={(e) => setForm({ ...form, submitterName: e.target.value })} /></div>
                <div><Label>التصنيف</Label>
                  <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{SUGGESTION_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>المحتوى</Label><Textarea value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} rows={4} /></div>
              </>
            )}
            {editItem && (
              <>
                <div><Label>القرار</Label>
                  <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as SuggestionStatus })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">قيد المراجعة</SelectItem>
                      <SelectItem value="accepted">قابل للتطبيق</SelectItem>
                      <SelectItem value="rejected">غير قابل</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>ملاحظات المراجع</Label><Textarea value={form.reviewerNotes} onChange={(e) => setForm({ ...form, reviewerNotes: e.target.value })} /></div>
                {form.status === "rejected" && (
                  <div><Label>سبب الرفض</Label><Textarea value={form.rejectionReason} onChange={(e) => setForm({ ...form, rejectionReason: e.target.value })} /></div>
                )}
              </>
            )}
          </div>
          <DialogFooter><Button onClick={handleSave}>حفظ</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
