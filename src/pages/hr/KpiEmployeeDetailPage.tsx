import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, CalendarClock, Star, UserCog } from "lucide-react";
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
import {
  computeEmployeeKpi,
  employeeKpiTimeline,
  kpiTrend,
  monthLabel,
} from "@/lib/hrKpiEngine";
import { KPI_AXIS_COLORS, KPI_AXIS_LABELS, loadKpiSettings } from "@/lib/hrKpiSettings";
import { KpiAxisBreakdown } from "@/components/hr/KpiAxisBreakdown";
import { KpiManualEvalPanel } from "@/components/hr/KpiManualEvalPanel";
import { KpiScoreDial } from "@/components/hr/KpiScoreDial";
import { KpiTrendChart } from "@/components/hr/KpiTrendChart";

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

function nf(v: number) {
  return v.toLocaleString("ar-EG", { maximumFractionDigits: 1 });
}

function money(v: number) {
  return `${Math.round(v).toLocaleString("ar-EG")} ج.م`;
}

export default function KpiEmployeeDetailPage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const [searchParams] = useSearchParams();
  const { isAdmin, isHrStaff, isEmployeePortal, employeeId: sessionEmployeeId, employeeName, hrStaffName, displayEmail } = useAuth();
  const canManage = (isAdmin || isHrStaff) && !isEmployeePortal;
  const reviewerName = employeeName || hrStaffName || displayEmail || "مدير";

  const monthFromQuery = searchParams.get("month");
  const initial = parsePeriodKey(monthFromQuery && /^\d{4}-\d{2}$/.test(monthFromQuery) ? monthFromQuery : currentPeriodKey());
  const [month, setMonth] = useState(initial.monthIndex0);
  const [year, setYear] = useState(initial.year);
  const [tick, setTick] = useState(0);
  const periodKey = periodKeyOf(year, month);

  useEffect(() => {
    if (!monthFromQuery || !/^\d{4}-\d{2}$/.test(monthFromQuery)) return;
    const parsed = parsePeriodKey(monthFromQuery);
    setMonth(parsed.monthIndex0);
    setYear(parsed.year);
  }, [monthFromQuery]);

  useEffect(() => {
    const refresh = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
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
  const timeline = useMemo(() => (result ? employeeKpiTimeline(result) : []), [result]);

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

  const attW = settings.weights.attendance || 15;
  const punW = settings.weights.punctuality || 15;
  const errW = settings.weights.workErrors || 40;
  const taskW = settings.weights.tasks || 30;
  const attLeft = Math.max(0, attW - Math.min(attW, result.absenceDeduction));
  const punLeft = Math.max(0, punW - Math.min(punW, result.latePermissionDeduction));
  const errLeft = Math.max(0, errW - Math.min(errW, result.workErrorDeduction));
  const taskLeft = Math.max(0, taskW - Math.min(taskW, result.taskDeduction));
  const cuts = timeline.filter((e) => e.kind === "cut").length;

  const numberRows = [
    { label: "أيام الحضور", value: nf(result.attendance.presentDays) },
    { label: "أيام الغياب", value: nf(result.attendance.absenceDays) },
    { label: "خصم الغياب من الإجمالي", value: `${nf(result.absenceDeduction)}%` },
    { label: "ساعات التأخير", value: nf(result.attendance.delayHours) },
    { label: "ساعات الأذونات", value: nf(result.permissionHours) },
    { label: "تأخير + أذونات", value: nf(result.totalDelayHours) },
    { label: "خصم التأخير والأذونات من الإجمالي", value: `${nf(result.latePermissionDeduction)}%` },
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
    { label: "عدد أخطاء العمل", value: String(result.errorCount) },
    { label: "قيمة الجزاءات", value: money(result.penalties) },
    { label: "خصم أخطاء العمل", value: `${nf(result.workErrorDeduction)}%` },
    { label: "خصم إنجاز المهام", value: `${nf(result.taskDeduction)}%` },
    { label: "الراتب الأساسي", value: money(result.baseSalary) },
  ];

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/kpis">
            <ArrowRight className="h-4 w-4 ml-1" />
            رجوع للوحة الفريق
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
          <Button size="sm" onClick={() => document.getElementById("kpi-manual-eval")?.scrollIntoView({ behavior: "smooth" })}>
            <Star className="h-4 w-4 ml-1" />
            {result.hasManualReview ? "تعديل التقييم اليدوي" : "تقييم يدوي"}
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{employee.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {result.department} · {result.position || "—"} · {employee.id} · {monthLabel(periodKey)}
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
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,280px)_1fr]">
        <KpiScoreDial score={result.score} grade={result.grade} caption="الدرجة النهائية من 100" />
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <FormulaTile label="البداية" value="100" tone="navy" />
            <FormulaTile label="خصم الغياب" value={`−${nf(result.absenceDeduction)}`} tone="cut" />
            <FormulaTile label="خصم التأخير" value={`−${nf(result.latePermissionDeduction)}`} tone="cut" />
            <FormulaTile label="خصم الأخطاء" value={`−${nf(result.workErrorDeduction)}`} tone="cut" />
            <FormulaTile label="خصم المهام" value={`−${nf(result.taskDeduction)}`} tone="cut" />
            <FormulaTile label="النهائي" value={nf(result.score)} tone="ok" />
          </div>
          <p className="text-sm font-bold">
            100 − {nf(result.absenceDeduction)} غياب − {nf(result.latePermissionDeduction)} تأخير −{" "}
            {nf(result.workErrorDeduction)} أخطاء − {nf(result.taskDeduction)} مهام ={" "}
            <span className={result.grade.text}>{nf(result.score)}</span>
            <span className={cn("mr-2 rounded-full border px-2 py-0.5 text-xs", result.grade.tint, result.grade.text)}>
              {result.grade.label}
            </span>
          </p>
          <div>
            <div className="flex h-3 overflow-hidden rounded-full bg-muted">
              <span className="h-full bg-sky-500" style={{ width: `${attLeft}%` }} />
              <span className="h-full bg-indigo-500" style={{ width: `${punLeft}%` }} />
              <span className="h-full bg-rose-500" style={{ width: `${errLeft}%` }} />
              <span className="h-full bg-emerald-600" style={{ width: `${taskLeft}%` }} />
            </div>
            <p className="mt-1 text-[11px] font-bold text-muted-foreground">
              غياب {nf(attLeft)} من {attW} · تأخير {nf(punLeft)} من {punW} · أخطاء {nf(errLeft)} من {errW} · مهام{" "}
              {nf(taskLeft)} من {taskW}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <BandCard
          title="حضور وغياب 15%"
          value={`${nf(result.attendance.absenceDays)} أيام غياب`}
          cut={result.absenceDeduction}
          lines={[
            `حضور ${nf(result.attendance.presentDays)} يوم`,
            result.absenceDeduction <= 0
              ? "ضمن الـ 5 أيام المسموحة — لا خصم من الإجمالي"
              : result.attendance.absenceDays > 7
                ? "الخصم مجمّد عند اليوم السابع (−5% ثم −10% تراكمي) — قاعدة ما بعد 7 أيام ستُحدَّد لاحقاً"
                : result.attendance.absenceDays >= 7
                  ? "اليوم السادس −5% والسابع −10% تراكمي من إجمالي الـ KPI"
                  : "اليوم السادس −5% من إجمالي الـ KPI",
          ]}
        />
        <BandCard
          title="تأخير وأذونات 15%"
          value={`${nf(result.totalDelayHours)} ساعة`}
          cut={result.latePermissionDeduction}
          lines={[
            `تأخير ${nf(result.attendance.delayHours)} س · أذونات ${nf(result.permissionHours)} س`,
            result.latePermissionDeduction <= 0
              ? "ضمن رصيد 6 ساعات — لا خصم"
              : "كل ساعة فوق الـ 6 تخصم 5% من إجمالي الـ KPI",
          ]}
        />
        <BandCard
          title="أخطاء عمل 40%"
          value={`${nf(errLeft)} من ${errW}`}
          cut={result.workErrorDeduction}
          lines={[
            `${result.errorCount} جزاء · ${money(result.penalties)} · ${nf(result.penaltyDays)} يوم جزاء`,
            result.workErrorDeduction <= 0 ? "لا خصم يدوي على كارت الموظف" : "خصم يدوي من كارت الموظف (نسبة أو مبلغ)",
          ]}
        />
        <BandCard
          title="إنجاز مهام 30%"
          value={`${result.tasks.completed}/${result.tasks.total}`}
          cut={result.taskDeduction}
          lines={[
            `في الميعاد ${result.tasks.onTime} · متأخرة ${result.tasks.late} · لم تُنجز ${result.tasks.overdue}`,
            result.taskDeduction <= 0 ? "لا خصم يدوي على كارت الموظف" : "خصم يدوي من كارت الموظف (نسبة أو مبلغ)",
          ]}
        />
      </div>

      <Card id="kpi-manual-eval">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">التقييم اليدوي — أخطاء العمل وإنجاز المهام</CardTitle>
        </CardHeader>
        <CardContent>
          <KpiManualEvalPanel
            employeeId={employee.id}
            periodKey={periodKey}
            baseSalary={result.baseSalary}
            errW={errW}
            taskW={taskW}
            reviewerName={reviewerName}
            canEdit={canManage}
            onSaved={() => setTick((n) => n + 1)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">ماذا حصل هذا الشهر</CardTitle>
          <p className="text-xs text-muted-foreground">
            كل حركة بالترتيب: حضور، تأخير، أذونات، أخطاء عمل، مهام. {cuts} حركة خصم.
          </p>
        </CardHeader>
        <CardContent className="space-y-2">
          {timeline.length === 0 ? (
            <p className="text-sm text-muted-foreground">لا توجد حركات مسجّلة في هذه الفترة.</p>
          ) : (
            timeline.map((ev, i) => (
              <div
                key={`${ev.axis}-${ev.date}-${ev.title}-${i}`}
                className={cn(
                  "rounded-xl border p-3",
                  ev.kind === "cut" && "border-rose-500/40 bg-rose-500/5",
                  ev.kind === "plus" && "border-emerald-500/40 bg-emerald-500/5",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-extrabold">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: KPI_AXIS_COLORS[ev.axis] }} />
                      {ev.title}
                      <span className="rounded-full bg-muted px-2 py-px text-[10px] font-bold text-muted-foreground">
                        {KPI_AXIS_LABELS[ev.axis]}
                      </span>
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-bold text-muted-foreground">
                      <CalendarClock className="h-3.5 w-3.5" />
                      {ev.when}
                    </p>
                  </div>
                  {ev.impact != null && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums",
                        ev.impact < 0 ? "bg-rose-500/15 text-rose-700" : "bg-emerald-500/15 text-emerald-700",
                      )}
                    >
                      {ev.impact > 0 ? "+" : ""}
                      {ev.impact.toLocaleString("ar-EG", { maximumFractionDigits: 2 })}
                      {ev.axis === "attendance" || ev.axis === "punctuality"
                          ? " من الإجمالي"
                          : " نقطة"}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm font-bold leading-relaxed">{ev.detail}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-3 text-base font-extrabold">تفصيل كل محور</h2>
        <KpiAxisBreakdown result={result} />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">اتجاه الأداء — آخر 12 شهر</CardTitle>
        </CardHeader>
        <CardContent>
          <KpiTrendChart points={trend} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">كل الأرقام في الفترة</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {numberRows.map((row) => (
            <div key={row.label} className="rounded-xl border bg-muted/30 p-2.5">
              <p className="text-[11px] font-bold text-muted-foreground">{row.label}</p>
              <p className="text-base font-extrabold tabular-nums">{row.value}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function FormulaTile({ label, value, tone }: { label: string; value: string; tone: "navy" | "cut" | "ok" }) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2.5 text-center",
        tone === "navy" && "border-primary/30 bg-primary text-primary-foreground",
        tone === "cut" && "border-rose-500/25 bg-rose-500/5",
        tone === "ok" && "border-emerald-500/30 bg-emerald-500/10",
      )}
    >
      <p
        className={cn(
          "text-lg font-extrabold tabular-nums",
          tone === "cut" && "text-rose-600",
          tone === "ok" && "text-emerald-700",
        )}
      >
        {value}
      </p>
      <p className={cn("text-[10px] font-bold", tone === "navy" ? "text-primary-foreground/80" : "text-muted-foreground")}>
        {label}
      </p>
    </div>
  );
}

function BandCard({ title, value, cut, lines }: { title: string; value: string; cut: number; lines: string[] }) {
  return (
    <Card>
      <CardContent className="space-y-1.5 pt-4">
        <p className="text-[11px] font-bold text-muted-foreground">{title}</p>
        <p className="text-base font-extrabold">{value}</p>
        <p className={cn("text-sm font-extrabold", cut > 0 ? "text-rose-600" : "text-emerald-600")}>
          {cut > 0 ? `خصم ${nf(cut)}% من الإجمالي` : "بدون خصم"}
        </p>
        {lines.map((line) => (
          <p key={line} className="text-xs leading-relaxed text-muted-foreground">
            {line}
          </p>
        ))}
      </CardContent>
    </Card>
  );
}
