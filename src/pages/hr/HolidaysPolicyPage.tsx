import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  loadHrPolicy,
  saveHrPolicy,
  type CompanyHolidayPeriod,
  type HolidayKind,
  type HrPolicy,
} from "@/lib/hrPolicyStorage";
import { mergeEgyptHolidays } from "@/lib/egyptHolidays";
import { logOps } from "@/lib/opsAudit";
import { useAuth } from "@/hooks/useAuth";

const KIND_LABELS: Record<HolidayKind, string> = {
  "eid-fitr": "عيد الفطر",
  "eid-adha": "عيد الأضحى",
  seasonal: "موسمية",
  custom: "مخصصة",
};

export default function HolidaysPolicyPage() {
  const { employeeName, hrStaffName, displayEmail } = useAuth();
  const actor = employeeName || hrStaffName || displayEmail || "admin";
  const [p, setP] = useState<HrPolicy>(() => loadHrPolicy());

  const refresh = () => setP(loadHrPolicy());

  const saveGlobals = () => {
    saveHrPolicy(p);
    refresh();
    toast.success("تم حفظ إعدادات الإجازات");
  };

  const removePeriod = (id: string) => {
    const next = { ...p, companyHolidays: p.companyHolidays.filter((h) => h.id !== id) };
    saveHrPolicy(next);
    refresh();
    toast.success("تم حذف الفترة");
  };

  const sortedHolidays = useMemo(
    () => [...p.companyHolidays].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [p.companyHolidays]
  );

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-10">
      <PageHeader
        title="الأعياد والإجازات الرسمية"
        subtitle="تقويم مصري رسمي + فترات قابلة للتعديل. الشهر يُحسب 30 يوماً والجمعة راحة أسبوعية مدفوعة. العمل في العطلة = أجر عادي (1) أو حافز يوم بيومين (2) بدون خصم من المرتب."
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/employees">
            <ArrowRight className="h-4 w-4 ml-1" />
            الموظفين
          </Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/leaves">طلبات الإجازات</Link>
        </Button>
        <Button
          size="sm"
          variant="secondary"
          type="button"
          onClick={() => {
            const { next, added } = mergeEgyptHolidays(p.companyHolidays);
            const saved = { ...p, companyHolidays: next };
            saveHrPolicy(saved);
            refresh();
            logOps({
              module: "العطلات",
              action: "إضافة",
              recordId: "egypt-official",
              by: actor,
              summary: `تنزيل العطلات الرسمية المصرية (+${added})`,
            });
            toast.success(added ? `تم تنزيل ${added} عطلة رسمية` : "العطلات الرسمية موجودة بالفعل");
          }}
        >
          تنزيل العطلات الرسمية
        </Button>
        <Button size="sm" asChild>
          <Link to="/hr/employees/holidays/period/new">
            <Plus className="h-4 w-4 ml-1" />
            فترة عطلة جديدة
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">إعدادات عامة</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label>مضاعف راتب الأعياد الافتراضي (لحساب الرواتب)</Label>
            <Input
              type="number"
              min={1}
              step={0.5}
              value={p.holidaySalaryMultiplier}
              onChange={(e) =>
                setP({ ...p, holidaySalaryMultiplier: Math.max(1, Number(e.target.value) || 1) })
              }
            />
            <p className="text-xs text-muted-foreground">
              يُستخدم في شاشة الرواتب مع «احسب من السياسة»؛ يُحدَّث تلقائياً عند حفظ فترة بمضاعف أعلى إن
              لزم.
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
            <div className="text-right flex-1 min-w-0">
              <p className="font-medium">موافقة HR على طلبات الإجازة</p>
              <p className="text-xs text-muted-foreground">عند الإيقاف يُسمح بمسار مبسّط (حسب منطق الطلبات لاحقاً)</p>
            </div>
            <Switch
              checked={p.leaveRequiresHrApproval}
              onCheckedChange={(c) => setP({ ...p, leaveRequiresHrApproval: c })}
            />
          </div>
          <div className="space-y-2">
            <Label>حد ساعات الأذون الأسبوعية (سبت → جمعة)</Label>
            <Input
              type="number"
              min={0}
              step={0.5}
              value={p.weeklyPermissionHours}
              onChange={(e) =>
                setP({ ...p, weeklyPermissionHours: Math.max(0, Number(e.target.value) || 0) })
              }
            />
            <p className="text-xs text-muted-foreground">بعد استنفاذ الرصيد يُحظر طلب إذن جديد. الساعات غير المستخدمة تُعاد تلقائياً عند العودة مبكراً.</p>
          </div>
          <div className="space-y-2">
            <Label>حد الطلبات المعلّقة في النظام</Label>
            <Input
              type="number"
              min={1}
              value={p.maxPendingLeaveRequests}
              onChange={(e) =>
                setP({ ...p, maxPendingLeaveRequests: Math.max(1, Number(e.target.value) || 1) })
              }
            />
          </div>
          <Button onClick={saveGlobals}>حفظ الإعدادات العامة</Button>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-lg font-semibold mb-3">فترات الأعياد والإجازات</h2>
        {sortedHolidays.length === 0 ? (
          <p className="text-sm text-muted-foreground border border-dashed rounded-lg p-6 text-center">
            لا توجد فترات — أضف عيد الفطر أو الأضحى أو إجازة موسمية من الزر أعلاه.
          </p>
        ) : (
          <ul className="space-y-3">
            {sortedHolidays.map((h) => (
              <HolidayRow key={h.id} h={h} onRemove={() => removePeriod(h.id)} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function HolidayRow({ h, onRemove }: { h: CompanyHolidayPeriod; onRemove: () => void }) {
  return (
    <li className="rounded-lg border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium">{h.name}</p>
        <p className="text-sm text-muted-foreground">
          {KIND_LABELS[h.kind]} · {h.startDate} → {h.endDate} · {h.isWorkDay ? "يوم عمل" : "راحة مدفوعة"} · عمل في العطلة = ×{h.salaryMultiplierIfWorked}
        </p>
        {h.employeeNames?.length ? (
          <p className="text-xs text-primary mt-1">
            عطلة مسبّبة — العاملون: {h.employeeNames.join("، ")}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground mt-1">عطلة دورية / عامة</p>
        )}
      </div>
      <div className="flex gap-1 shrink-0">
        <Button variant="outline" size="sm" asChild>
          <Link to={`/hr/employees/holidays/period/${h.id}/edit`}>
            <Pencil className="h-4 w-4 ml-1" />
            تعديل
          </Link>
        </Button>
        <Button variant="ghost" size="icon" className="text-destructive" type="button" onClick={onRemove}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </li>
  );
}
