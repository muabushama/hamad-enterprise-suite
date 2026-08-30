import { useEffect, useState } from "react";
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
import { Scale, Calendar, AlertTriangle, FileText, Eye } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { useNotifications } from "@/hooks/useNotifications";
import {
  loadLegalCases,
  saveLegalCases,
  nextLegalCaseId,
  type LegalCase,
  type LegalProcedure,
} from "@/lib/legalCasesStorage";

const statusLabels: Record<string, string> = {
  active: "جارية",
  won: "حكم لصالحنا",
  lost: "خسارة",
  settled: "تسوية",
  pending: "قيد التقديم",
  awaiting_decision: "بانتظار الحكم",
};

export default function LegalCasesPage() {
  const { addNotification } = useNotifications();
  const [cases, setCases] = useState<LegalCase[]>(() => loadLegalCases());
  const [viewItem, setViewItem] = useState<LegalCase | null>(null);
  const [open, setOpen] = useState(false);
  const [procForm, setProcForm] = useState({ type: "جلسة", description: "", responsible: "" });
  const [form, setForm] = useState({
    caseNumber: "",
    title: "",
    partyName: "",
    caseType: "تجاري",
    filingDate: "",
    status: "pending",
    description: "",
    importantDates: "",
    courtOrJudge: "",
    lawyer: "",
    amount: "",
    nextSession: "",
    legalNotes: "",
    docName: "",
    docCategory: "مستندات المدعي",
  });

  useEffect(() => saveLegalCases(cases), [cases]);

  const columns = [
    { key: "caseNumber", label: "رقم القضية" },
    { key: "title", label: "العنوان" },
    { key: "caseType", label: "النوع", render: (v: string) => <Badge variant="outline">{v}</Badge> },
    { key: "partyName", label: "الأطراف" },
    { key: "lawyer", label: "المحامي" },
    { key: "nextSession", label: "الجلسة", render: (v: string) => v || "—" },
    { key: "amount", label: "المبلغ", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "status", label: "الحالة", render: (v: string) => <Badge>{statusLabels[v] || v}</Badge> },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: LegalCase) => (
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
      ),
    },
  ];

  const handleSave = () => {
    if (!form.title) {
      toast.error("أدخل عنوان القضية");
      return;
    }
    const row: LegalCase = {
      id: nextLegalCaseId(cases),
      caseNumber: form.caseNumber || `2026/${cases.length + 1}`,
      title: form.title,
      partyName: form.partyName,
      caseType: form.caseType,
      filingDate: form.filingDate || new Date().toISOString().split("T")[0],
      status: form.status,
      description: form.description,
      importantDates: form.importantDates,
      courtOrJudge: form.courtOrJudge,
      lawyer: form.lawyer,
      amount: Number(form.amount) || 0,
      nextSession: form.nextSession,
      procedures: [],
      documents: form.docName
        ? [{ id: `D-${Date.now()}`, name: form.docName, category: form.docCategory, uploadedAt: new Date().toISOString().split("T")[0], note: "" }]
        : [],
      legalNotes: form.legalNotes,
    };
    setCases([row, ...cases]);
    if (row.nextSession) {
      addNotification({
        title: "موعد قضية",
        message: `${row.title} — جلسة ${row.nextSession}`,
        type: "warning",
      });
    }
    setOpen(false);
    toast.success("تم تسجيل القضية");
  };

  const addProcedure = () => {
    if (!viewItem || !procForm.description) return;
    const proc: LegalProcedure = {
      id: `P-${Date.now()}`,
      date: new Date().toISOString().split("T")[0],
      type: procForm.type,
      description: procForm.description,
      responsible: procForm.responsible || viewItem.lawyer,
    };
    const updated = {
      ...viewItem,
      procedures: [...viewItem.procedures, proc],
      status: procForm.type === "حكم" ? "awaiting_decision" : viewItem.status,
    };
    setCases(cases.map((c) => (c.id === viewItem.id ? updated : c)));
    setViewItem(updated);
    addNotification({ title: "إجراء قانوني", message: `${viewItem.caseNumber}: ${proc.type}`, type: "info" });
    setProcForm({ type: "جلسة", description: "", responsible: "" });
    toast.success("تم تسجيل الإجراء");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="الشؤون القانونية"
        subtitle="قضايا — إجراءات — مستندات — تنبيهات المواعيد"
        actionLabel="قضية جديدة"
        onAction={() => setOpen(true)}
        onPrint={() => printTable({ title: "القضايا", columns, data: cases })}
      />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="إجمالي" value={String(cases.length)} icon={Scale} iconColor="bg-primary/10 text-primary" />
        <StatCard title="جارية" value={String(cases.filter((c) => c.status === "active").length)} icon={Calendar} iconColor="bg-warning/10 text-warning" />
        <StatCard title="جلسات قادمة" value={String(cases.filter((c) => c.nextSession).length)} icon={AlertTriangle} iconColor="bg-info/10 text-info" />
        <StatCard title="مبالغ نشطة" value={`${cases.filter((c) => c.status === "active").reduce((s, c) => s + c.amount, 0).toLocaleString()} ج.م`} icon={FileText} iconColor="bg-destructive/10 text-destructive" />
      </div>
      <DataTable columns={columns} data={cases} onRowClick={setViewItem} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{viewItem?.title}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-3 text-sm py-2">
              <p>{viewItem.description}</p>
              <p className="text-muted-foreground">المحكمة: {viewItem.courtOrJudge}</p>
              <div>
                <p className="font-medium mb-1">الإجراءات ({viewItem.procedures.length})</p>
                {viewItem.procedures.map((p) => (
                  <p key={p.id} className="text-xs border-b py-1">{p.date} — {p.type}: {p.description}</p>
                ))}
              </div>
              <div>
                <p className="font-medium mb-1">المستندات</p>
                {viewItem.documents.map((d) => (
                  <p key={d.id} className="text-xs">{d.name} ({d.category})</p>
                ))}
              </div>
              <div className="space-y-2 border-t pt-2">
                <Label>إجراء جديد</Label>
                <Select value={procForm.type} onValueChange={(v) => setProcForm({ ...procForm, type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="جلسة">جلسة</SelectItem>
                    <SelectItem value="مذكرة">مذكرة</SelectItem>
                    <SelectItem value="مستند">تقديم مستند</SelectItem>
                    <SelectItem value="حكم">حكم</SelectItem>
                  </SelectContent>
                </Select>
                <Textarea value={procForm.description} onChange={(e) => setProcForm({ ...procForm, description: e.target.value })} placeholder="وصف الإجراء" />
                <Button size="sm" onClick={addProcedure}>إضافة إجراء</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>قضية جديدة</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div><Label>رقم القضية</Label><Input value={form.caseNumber} onChange={(e) => setForm({ ...form, caseNumber: e.target.value })} /></div>
            <div><Label>نوع القضية</Label>
              <Select value={form.caseType} onValueChange={(v) => setForm({ ...form, caseType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["تجاري", "مدني", "جنائي", "عمالي", "إداري"].map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2"><Label>العنوان</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div className="col-span-2"><Label>المدعي/المدعى عليه</Label><Input value={form.partyName} onChange={(e) => setForm({ ...form, partyName: e.target.value })} /></div>
            <div className="col-span-2"><Label>الوصف</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div><Label>المحامي</Label><Input value={form.lawyer} onChange={(e) => setForm({ ...form, lawyer: e.target.value })} /></div>
            <div><Label>المحكمة</Label><Input value={form.courtOrJudge} onChange={(e) => setForm({ ...form, courtOrJudge: e.target.value })} /></div>
            <div><Label>جلسة قادمة</Label><Input type="date" value={form.nextSession} onChange={(e) => setForm({ ...form, nextSession: e.target.value })} /></div>
            <div><Label>المبلغ</Label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
            <div className="col-span-2"><Label>مستند (اسم)</Label><Input value={form.docName} onChange={(e) => setForm({ ...form, docName: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>تسجيل</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
