import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowRight, Star, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { currentPeriodKey } from "@/lib/payrollStorage";
import { parsePeriodKey, periodKeyOf } from "@/lib/islamPayrollEngine";
import { computeEmployeeKpi, kpiTrend, monthLabel } from "@/lib/hrKpiEngine";
import { findKpiReview } from "@/lib/hrKpiStorage";
import { loadKpiSettings } from "@/lib/hrKpiSettings";
import { KpiAxisBreakdown } from "@/components/hr/KpiAxisBreakdown";
import { KpiReviewDialog } from "@/components/hr/KpiReviewDialog";
import { KpiScoreDial } from "@/components/hr/KpiScoreDial";
import { KpiTrendChart } from "@/components/hr/KpiTrendChart";

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export default function KpiEmployeeDetailPage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const { isAdmin, isHrStaff, isEmployeePortal, employeeId: sessionEmployeeId, employeeName, hrStaffName, displayEmail } = useAuth();
  const canManage = (isAdmin || isHrStaff) && !isEmployeePortal;
  const reviewerName = employeeName || hrStaffName || displayEmail || "مدير";

  const initial = parsePeriodKey(currentPeriodKey());
  const [month, setMonth] = useState(initial.monthIndex0);
  const [year, setYear] = useState(initial.year);
  const [tick, setTick] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const periodKey = periodKeyOf(year, month);

  useEffect(() => {
    const refresh = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      setTick((n) => n + 1);
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, []);

  const settings = useMemo(() => loadKpiSettings(), [tick]);
  const employee = useMemo(
    () => loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === employeeId) ?? null,
    [employeeId, tick],
  );
  const result = useMemo(
    () => (employee ? computeEmployeeKpi(employee, periodKey, settings) : null),
    [employee, periodKey, settings, tick],
  );
  const trend = useMemo(
    () => (employee ? kpiTrend(employee, periodKey, 12, settings) : []),
    [employee, periodKey, settings, tick],
  );
  const review = useMemo(
    () => (employeeId ? findKpiReview(employeeId, periodKey) : undefined),
    [employeeId, periodKey, tick],
  );

  if (isEmployeePortal && sessionEmployeeId && employeeId !== sessionEmployeeId) {
    return <Navigate to="/hr/kpis" replace />;
  }

  if (!employee || !result) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">الموظف غير موجود.</p>
        <Button variant="outline" asChild>
          <Link to="/hr/kpis">رجوع للمؤشرات</Link>
        </Button>
      </div>
    );
  }

  const nf = (v: number) => v.toLocaleString("ar-EG", { maximumFractionDigits: 1 });
  const money = (v: number) => `${Math.round(v).toLocaleString("ar-EG")} ج.م`;

  const rawRows: { label: string; value: string }[] = [
    { label: "أيام الحضور", value: nf(result.attendance.presentDays) },
    { label: "أيام الغياب", value: nf(result.attendance.absenceDays) },
    { label: "ساعات التأخير", value: nf(result.attendance.delayHours) },
    { label: "ساعات الانصراف المبكر", value: nf(result.attendance.earlyLeaveHours) },
    { label: "ساعات إضافية", value: nf(result.attendance.overtimeHours) },
    { label: "ساعات تجاوز رصيد الوقت", value: nf(result.attendance.timeExcessHours) },
    { label: "إجازات غير مدفوعة", value: nf(result.attendance.unpaidLeaveDays) },
    { label: "إجمالي المهام", value: String(result.tasks.total) },
    { label: "مهام منجزة", value: String(result.tasks.completed) },
    { label: "منجزة في الميعاد", value: String(result.tasks.onTime) },
    { label: "منجزة متأخرة", value: String(result.tasks.late) },
    { label: "متأخرة ولم تُنجز", value: String(result.tasks.overdue) },
    { label: "أيام الجزاء", value: nf(result.penaltyDays) },
    { label: "قيمة الجزاءات", value: money(result.penalties) },
    { label: "الحوافز والمكافآت والمنح", value: money(result.incentives) },
    { label: "الراتب الأساسي", value: money(result.baseSalary) },
  ];

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/kpis">
            <ArrowRight className="h-4 w-4 ml-1" />
            رجوع للمؤشرات
          </Link>
        </Button>
        {!isEmployeePortal && (
          <Button variant="outline" size="sm" asChild>
            <Link to={`/hr/employees/${employee.id}`}>
              <UserCog className="h-4 w-4 ml-1" />
              ملف الموظف
            </Link>
          </Button>
        )}
        {canManage && (
          <Button size="sm" onClick={() => setReviewOpen(true)}>
            <Star className="h-4 w-4 ml-1" />
            {result.hasManualReview ? "تعديل تقييم المدير" : "تقييم المدير"}
          </Button>
        )}
      </div>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">مؤشر أداء — {employee.name}</h1>
        <p className="mt-1 text-muted-foreground">
          {result.department} · {result.position} · {monthLabel(periodKey)}
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
        <div>
          <Label className="text-xs">الشهر</Label>
          <select
            className="flex h-9 w-32 rounded-md border bg-background px-2 text-sm"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
          >
            {AR_MONTHS.map((label, i) => (
              <option key={label} value={i}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-xs">السنة</Label>
          <Input className="w-24" type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || year)} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,300px)_1fr]">
        <div className="space-y-3">
          <KpiScoreDial score={result.score} grade={result.grade} caption="الدرجة النهائية من 100" />
          <Card>
            <CardContent className="space-y-2 pt-4">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">التقدير</span>
                <span className={cn("font-bold", result.grade.text)}>{result.grade.label}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">تقييم المدير</span>
                <span className="font-semibold">
                  {result.hasManualReview ? nf(result.axes.manual.score!) : "غير مسجّل"}
                </span>
              </div>
              {review?.reviewedBy && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">قيّمه</span>
                  <span className="font-semibold">{review.reviewedBy}</span>
                </div>
              )}
              {review?.note && (
                <div className="rounded-lg bg-muted/50 p-2 text-xs leading-relaxed">{review.note}</div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <KpiAxisBreakdown result={result} />
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">اتجاه الأداء — آخر 12 شهر</CardTitle>
            </CardHeader>
            <CardContent>
              <KpiTrendChart points={trend} />
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">المدخلات الخام للفترة</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {rawRows.map((row) => (
            <div key={row.label} className="rounded-xl border bg-muted/30 p-2.5">
              <p className="text-[11px] text-muted-foreground">{row.label}</p>
              <p className="text-base font-bold tabular-nums">{row.value}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <KpiReviewDialog
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        employeeId={employee.id}
        employeeName={employee.name}
        periodKey={periodKey}
        reviewerName={reviewerName}
        canEdit={canManage}
        onSaved={() => setTick((n) => n + 1)}
      />
    </div>
  );
}
