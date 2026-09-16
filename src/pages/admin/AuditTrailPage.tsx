import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Shield, Eye, History } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { loadAccountingAudit } from "@/lib/accountingAudit";
import { isSeedDataDisabled } from "@/lib/systemDataBackup";

const initialLogs = [
  { id: 1, user: "أحمد المدير", action: "تعديل", module: "فاتورة بيع", recordId: "INV-2026-015", field: "الإجمالي", oldValue: "30,000 ج.م", newValue: "35,000 ج.م", timestamp: "2026-04-13 14:30:22", ip: "192.168.1.10" },
  { id: 2, user: "محمد المحاسب", action: "إضافة", module: "قيد يومية", recordId: "JE-2026-045", field: "", oldValue: "", newValue: "قيد بيع فاتورة", timestamp: "2026-04-13 14:15:10", ip: "192.168.1.12" },
  { id: 3, user: "سامي المخزنجي", action: "حذف", module: "صنف مخزن", recordId: "ITM-003", field: "", oldValue: "مضخة مياه صناعية", newValue: "", timestamp: "2026-04-13 13:45:00", ip: "192.168.1.15" },
  { id: 4, user: "أحمد المدير", action: "تعديل", module: "بيانات عميل", recordId: "CUST-022", field: "حد الائتمان", oldValue: "50,000", newValue: "100,000", timestamp: "2026-04-13 12:00:05", ip: "192.168.1.10" },
  { id: 5, user: "خالد HR", action: "إضافة", module: "موظف", recordId: "EMP-015", field: "", oldValue: "", newValue: "موظف جديد - علي أحمد", timestamp: "2026-04-12 16:30:00", ip: "192.168.1.20" },
  { id: 6, user: "محمد المحاسب", action: "اعتماد", module: "مصروف", recordId: "EXP-2026-089", field: "الحالة", oldValue: "قيد المراجعة", newValue: "معتمد", timestamp: "2026-04-12 15:20:00", ip: "192.168.1.12" },
  { id: 7, user: "سارة السكرتيرة", action: "طباعة", module: "تقرير مالي", recordId: "RPT-Q1-2026", field: "", oldValue: "", newValue: "ميزانية عمومية Q1", timestamp: "2026-04-12 11:00:00", ip: "192.168.1.25" },
];

const actionColors: Record<string, string> = { "إضافة": "default", "تعديل": "secondary", "حذف": "destructive", "اعتماد": "default", "طباعة": "outline" };

export default function AuditTrailPage() {
  const accountingRows = loadAccountingAudit().map((r, i) => ({
    id: `A-${i}`,
    user: r.by,
    action: r.action,
    module: r.entity === "journal_entry" ? "القيود المحاسبية" : "شجرة الحسابات",
    recordId: r.entityId,
    field: "before/after",
    oldValue: r.before ? JSON.stringify(r.before).slice(0, 160) : "",
    newValue: r.after ? JSON.stringify(r.after).slice(0, 160) : "",
    timestamp: r.at,
    ip: "local",
  }));
  const [logs] = useState([...accountingRows, ...(isSeedDataDisabled() ? [] : initialLogs)]);
  const [viewItem, setViewItem] = useState<any>(null);
  const [filterAction, setFilterAction] = useState("all");
  const [filterUser, setFilterUser] = useState("");

  const filtered = logs.filter(l => {
    if (filterAction !== "all" && l.action !== filterAction) return false;
    if (filterUser && !l.user.includes(filterUser)) return false;
    return true;
  });

  const columns = [
    { key: "timestamp", label: "التاريخ والوقت", render: (v: string) => <span className="text-xs font-mono">{v}</span> },
    { key: "user", label: "المستخدم" },
    { key: "action", label: "الإجراء", render: (v: string) => <Badge variant={actionColors[v] as any}>{v}</Badge> },
    { key: "module", label: "الوحدة" },
    { key: "recordId", label: "المرجع", render: (v: string) => <span className="font-mono text-xs">{v}</span> },
    { key: "oldValue", label: "القيمة القديمة", render: (v: string) => v || "—" },
    { key: "newValue", label: "القيمة الجديدة", render: (v: string) => v || "—" },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
    )}
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="سجل التدقيق" subtitle="Audit Trail - تسجيل كل حركة في النظام" onPrint={() => printTable({ title: "سجل التدقيق", columns, data: filtered })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="إجمالي السجلات" value={String(logs.length)} icon={History} iconColor="bg-primary/10 text-primary" />
        <StatCard title="تعديلات اليوم" value={String(logs.filter(l => l.timestamp.startsWith("2026-04-13")).length)} icon={Shield} iconColor="bg-warning/10 text-warning" />
        <StatCard title="عمليات حذف" value={String(logs.filter(l => l.action === "حذف").length)} icon={Shield} iconColor="bg-destructive/10 text-destructive" />
      </div>

      <div className="flex gap-3">
        <Select value={filterAction} onValueChange={setFilterAction}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الإجراءات</SelectItem>
            <SelectItem value="إضافة">إضافة</SelectItem>
            <SelectItem value="تعديل">تعديل</SelectItem>
            <SelectItem value="حذف">حذف</SelectItem>
            <SelectItem value="اعتماد">اعتماد</SelectItem>
            <SelectItem value="طباعة">طباعة</SelectItem>
          </SelectContent>
        </Select>
        <Input placeholder="بحث بالمستخدم..." value={filterUser} onChange={e => setFilterUser(e.target.value)} className="max-w-xs" />
      </div>

      <DataTable columns={columns} data={filtered} onRowClick={row => setViewItem(row)} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل السجل</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({ "التاريخ": viewItem.timestamp, "المستخدم": viewItem.user, "الإجراء": viewItem.action, "الوحدة": viewItem.module, "المرجع": viewItem.recordId, "الحقل": viewItem.field || "—", "القيمة القديمة": viewItem.oldValue || "—", "القيمة الجديدة": viewItem.newValue || "—", "IP": viewItem.ip }).map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-border/50 pb-1.5">
                  <span className="text-sm text-muted-foreground">{k}</span>
                  <span className="text-sm font-medium">{v as string}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
