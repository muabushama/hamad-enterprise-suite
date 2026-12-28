import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Shield, Eye, History } from "lucide-react";
import { printTable } from "@/lib/printUtils";
import { loadAccountingAudit } from "@/lib/accountingAudit";
import { ERP_OPS_AUDIT_EVENT, loadOpsAudit } from "@/lib/opsAudit";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";

const actionColors: Record<string, string> = {
  إضافة: "default",
  تعديل: "secondary",
  حذف: "destructive",
  اعتماد: "default",
  رفض: "outline",
  تحصيل: "secondary",
  طباعة: "outline",
};

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function formatWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ar-EG");
}

function collectLogs() {
  const accountingRows = loadAccountingAudit().map((r, i) => ({
    id: `A-${r.id || i}`,
    user: r.by,
    action:
      r.action === "create"
        ? "إضافة"
        : r.action === "delete"
          ? "حذف"
          : r.action === "approve"
            ? "اعتماد"
            : r.action === "review"
              ? "مراجعة"
              : "تعديل",
    module: r.entity === "journal_entry" ? "القيود المحاسبية" : "شجرة الحسابات",
    recordId: r.entityId,
    field: "before/after",
    oldValue: r.before ? JSON.stringify(r.before).slice(0, 160) : "",
    newValue: r.after ? JSON.stringify(r.after).slice(0, 160) : "",
    timestamp: r.at,
    summary: `${r.action} ${r.entity}`,
  }));
  const opsRows = loadOpsAudit().map((r) => ({
    id: r.id,
    user: r.by,
    action: r.action,
    module: r.module,
    recordId: r.recordId,
    field: "الملخص",
    oldValue: r.before ? JSON.stringify(r.before).slice(0, 220) : "",
    newValue: r.after ? JSON.stringify(r.after).slice(0, 220) : "",
    timestamp: r.at,
    summary: r.summary,
  }));
  return [...opsRows, ...accountingRows].sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
}

export default function AuditTrailPage() {
  const [logs, setLogs] = useState(collectLogs);
  const [viewItem, setViewItem] = useState<(typeof logs)[number] | null>(null);
  const [filterAction, setFilterAction] = useState("all");
  const [filterModule, setFilterModule] = useState("all");
  const [filterUser, setFilterUser] = useState("");

  useEffect(() => {
    const refresh = () => setLogs(collectLogs());
    window.addEventListener(ERP_OPS_AUDIT_EVENT, refresh);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(ERP_OPS_AUDIT_EVENT, refresh);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const modules = useMemo(() => [...new Set(logs.map((l) => l.module).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")), [logs]);

  const filtered = useMemo(
    () =>
      logs.filter((l) => {
        if (filterAction !== "all" && l.action !== filterAction) return false;
        if (filterModule !== "all" && l.module !== filterModule) return false;
        if (filterUser && !l.user.includes(filterUser)) return false;
        return true;
      }),
    [logs, filterAction, filterModule, filterUser],
  );

  const columns = [
    { key: "timestamp", label: "التاريخ والوقت", render: (v: string) => <span className="text-xs font-mono">{formatWhen(v)}</span> },
    { key: "user", label: "المستخدم", render: (v: string) => <span className="font-semibold">{v || "—"}</span> },
    { key: "action", label: "الإجراء", render: (v: string) => <Badge variant={(actionColors[v] || "secondary") as "default"}>{v}</Badge> },
    { key: "module", label: "الوحدة" },
    { key: "recordId", label: "المرجع", render: (v: string) => <span className="font-mono text-xs">{v}</span> },
    { key: "summary", label: "التعديل" },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: (typeof logs)[number]) => (
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}>
          <Eye className="h-4 w-4" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="سجل التدقيق" subtitle="كل إجراء أو تعديل في النظام مع اسم المستخدم والتفصيل" onPrint={() => printTable({ title: "سجل التدقيق", columns, data: filtered })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="إجمالي السجلات" value={String(logs.length)} icon={History} iconColor="bg-primary/10 text-primary" />
        <StatCard title="تعديلات اليوم" value={String(logs.filter((l) => l.timestamp.startsWith(todayIsoDate())).length)} icon={Shield} iconColor="bg-warning/10 text-warning" />
        <StatCard title="عمليات حذف" value={String(logs.filter((l) => l.action === "حذف").length)} icon={Shield} iconColor="bg-destructive/10 text-destructive" />
      </div>

      <div className="flex flex-wrap gap-3">
        <Select value={filterAction} onValueChange={setFilterAction}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الإجراءات</SelectItem>
            <SelectItem value="إضافة">إضافة</SelectItem>
            <SelectItem value="تعديل">تعديل</SelectItem>
            <SelectItem value="حذف">حذف</SelectItem>
            <SelectItem value="اعتماد">اعتماد</SelectItem>
            <SelectItem value="رفض">رفض</SelectItem>
            <SelectItem value="تحصيل">تحصيل</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterModule} onValueChange={setFilterModule}>
          <SelectTrigger className="w-48"><SelectValue placeholder="الوحدة" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الوحدات</SelectItem>
            {modules.map((m) => (
              <SelectItem key={m} value={m}>{m}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input placeholder="بحث بالمستخدم..." value={filterUser} onChange={(e) => setFilterUser(e.target.value)} className="max-w-xs" />
      </div>

      <DataTable columns={columns} data={filtered} onRowClick={(row) => setViewItem(row)} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل السجل</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({
                التاريخ: formatWhen(viewItem.timestamp),
                المستخدم: viewItem.user,
                الإجراء: viewItem.action,
                الوحدة: viewItem.module,
                المرجع: viewItem.recordId,
                التعديل: viewItem.summary,
                "القيمة القديمة": viewItem.oldValue || "—",
                "القيمة الجديدة": viewItem.newValue || "—",
              }).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-border/50 pb-1.5">
                  <span className="text-sm text-muted-foreground">{k}</span>
                  <span className="text-sm font-medium text-left break-all">{v as string}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
