import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Award, ClipboardCheck, Gauge, TrendingDown, UserCheck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { printTable } from "@/lib/printUtils";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { currentPeriodKey } from "@/lib/payrollStorage";
import { parsePeriodKey, periodKeyOf } from "@/lib/islamPayrollEngine";
import { KPI_AXIS_KEYS, KPI_AXIS_LABELS, loadKpiSettings } from "@/lib/hrKpiSettings";
import {
  computeAllKpis,
  computeAllKpisRange,
  departmentAverages,
  monthLabel,
  type EmployeeKpiResult,
} from "@/lib/hrKpiEngine";
import { KpiAxisBreakdown } from "@/components/hr/KpiAxisBreakdown";
import { KpiReviewDialog } from "@/components/hr/KpiReviewDialog";
import { KpiSettingsPanel } from "@/components/hr/KpiSettingsPanel";
import { EmployeeKpiCard } from "@/components/hr/EmployeeKpiCard";

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export default function KpisPage() {
  const navigate = useNavigate();
  const { isAdmin, isHrStaff, isEmployeePortal, employeeId, employeeName, hrStaffName, displayEmail } = useAuth();
  const canManage = (isAdmin || isHrStaff) && !isEmployeePortal;
  const reviewerName = employeeName || hrStaffName || displayEmail || "مدير";

  const initial = parsePeriodKey(currentPeriodKey());
  const [month, setMonth] = useState(initial.monthIndex0);
  const [year, setYear] = useState(initial.year);
  const [rangeMode, setRangeMode] = useState(false);
  const [fromKey, setFromKey] = useState(periodKeyOf(initial.year, 0));
  const [toKey, setToKey] = useState(currentPeriodKey());
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [tab, setTab] = useState("overview");
  const [tick, setTick] = useState(0);
  const [reviewFor, setReviewFor] = useState<EmployeeKpiResult | null>(null);

  const periodKey = periodKeyOf(year, month);
  const periodTitle = rangeMode ? `${monthLabel(fromKey)} — ${monthLabel(toKey)}` : monthLabel(periodKey);

  useEffect(() => {
    const refresh = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement) {
        const tag = el.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable) return;
      }
      setTick((n) => n + 1);
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, []);

  const settings = useMemo(() => loadKpiSettings(), [tick, tab]);

  const results = useMemo(
    () => (rangeMode ? computeAllKpisRange(fromKey, toKey, settings) : computeAllKpis(periodKey, settings)),
    [rangeMode, fromKey, toKey, periodKey, settings, tick],
  );

  const departments = useMemo(
    () => [...new Set(results.map((r) => r.department).filter(Boolean))],
    [results],
  );

  const visible = useMemo(() => {
    let rows = results;
    if (isEmployeePortal && employeeId) rows = rows.filter((r) => r.employeeId === employeeId);
    if (deptFilter) rows = rows.filter((r) => r.department === deptFilter);
    if (search.trim()) {
      const q = search.trim();
      rows = rows.filter((r) => (r.employeeName + r.employeeId + r.position).includes(q));
    }
    return rows;
  }, [results, isEmployeePortal, employeeId, deptFilter, search]);

  const average = visible.length ? visible.reduce((s, r) => s + r.score, 0) / visible.length : 0;
  const excellentCount = visible.filter((r) => r.grade.key === "excellent" || r.grade.key === "veryGood").length;
  const weakCount = visible.filter((r) => r.grade.key === "weak" || r.grade.key === "fair").length;
  const taskTotal = visible.reduce((s, r) => s + r.tasks.total, 0);
  const taskDone = visible.reduce((s, r) => s + r.tasks.completed, 0);
  const pendingReviews = visible.filter((r) => !r.hasManualReview).length;

  const attendanceAvg = useMemo(() => {
    const scored = visible.map((r) => r.axes.attendance.score).filter((v): v is number => typeof v === "number");
    return scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : 0;
  }, [visible]);

  const deptRows = useMemo(() => departmentAverages(visible), [visible]);
  const topFive = visible.slice(0, 5);
  const bottomFive = [...visible].reverse().slice(0, 5);
  const nf = (v: number) => v.toLocaleString("ar-EG", { maximumFractionDigits: 1 });

  // في بوابة الموظف نعرض مؤشره فقط
  if (isEmployeePortal) {
    return (
      <div className="space-y-6">
        <PageHeader title="مؤشر أدائي" subtitle={`تقييم الأداء لشهر ${monthLabel(periodKey)}`} />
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
        {employeeId ? (
          <EmployeeKpiCard employeeId={employeeId} periodKey={periodKey} showLink={false} />
        ) : (
          <p className="text-sm text-muted-foreground">حسابك غير مرتبط بملف موظف.</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="مؤشر معدل أداء الموظفين (KPIs)"
        subtitle={`تقييم مرجّح من الحضور والمهام والجزاءات والحوافز وتقييم المدير — ${periodTitle}`}
        onPrint={() =>
          printTable({
            title: `مؤشر أداء الموظفين — ${periodTitle}`,
            columns: [
              { key: "employeeId", label: "الكود" },
              { key: "employeeName", label: "الاسم" },
              { key: "department", label: "القسم" },
              { key: "attendance", label: "الحضور" },
              { key: "tasks", label: "المهام" },
              { key: "discipline", label: "الالتزام" },
              { key: "initiative", label: "المبادرة" },
              { key: "manual", label: "تقييم المدير" },
              { key: "score", label: "الدرجة" },
              { key: "grade", label: "التقدير" },
            ],
            data: visible.map((r) => ({
              employeeId: r.employeeId,
              employeeName: r.employeeName,
              department: r.department,
              attendance: r.axes.attendance.score != null ? nf(r.axes.attendance.score) : "—",
              tasks: r.axes.tasks.score != null ? nf(r.axes.tasks.score) : "—",
              discipline: r.axes.discipline.score != null ? nf(r.axes.discipline.score) : "—",
              initiative: r.axes.initiative.score != null ? nf(r.axes.initiative.score) : "—",
              manual: r.axes.manual.score != null ? nf(r.axes.manual.score) : "—",
              score: nf(r.score),
              grade: r.grade.label,
            })),
          })
        }
      />

      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
        {rangeMode ? (
          <>
            <div>
              <Label className="text-xs">من فترة</Label>
              <Input className="w-32" type="month" value={fromKey} onChange={(e) => setFromKey(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">إلى فترة</Label>
              <Input className="w-32" type="month" value={toKey} onChange={(e) => setToKey(e.target.value)} />
            </div>
          </>
        ) : (
          <>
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
              <Input
                className="w-24"
                type="number"
                value={year}
                onChange={(e) => setYear(Number(e.target.value) || year)}
              />
            </div>
          </>
        )}
        <div>
          <Label className="text-xs">القسم</Label>
          <select
            className="flex h-9 w-44 rounded-md border bg-background px-2 text-sm"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
          >
            <option value="">كل الأقسام</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-xs">بحث بالاسم أو الكود</Label>
          <Input className="w-40" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button variant={rangeMode ? "default" : "outline"} size="sm" onClick={() => setRangeMode((v) => !v)}>
          {rangeMode ? "رجوع لشهر واحد" : "فترة مخصصة"}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="متوسط الأداء العام"
          value={nf(average)}
          change={`${visible.length} موظف في النطاق`}
          icon={Gauge}
          iconColor="bg-primary/10 text-primary"
        />
        <StatCard
          title="ممتاز وجيد جداً"
          value={String(excellentCount)}
          change={visible.length ? `${Math.round((excellentCount / visible.length) * 100)}% من الموظفين` : "—"}
          changeType="positive"
          icon={Award}
          iconColor="bg-emerald-500/10 text-emerald-600"
        />
        <StatCard
          title="تحت الملاحظة"
          value={String(weakCount)}
          change="مقبول أو ضعيف"
          changeType={weakCount > 0 ? "negative" : "neutral"}
          icon={TrendingDown}
          iconColor="bg-rose-500/10 text-rose-600"
        />
        <StatCard
          title="إنجاز المهام"
          value={taskTotal ? `${Math.round((taskDone / taskTotal) * 100)}%` : "—"}
          change={`${taskDone} من ${taskTotal} مهمة`}
          icon={ClipboardCheck}
          iconColor="bg-violet-500/10 text-violet-600"
        />
        <StatCard
          title="متوسط الانضباط"
          value={nf(attendanceAvg)}
          change={pendingReviews ? `${pendingReviews} بانتظار تقييم المدير` : "كل التقييمات مكتملة"}
          changeType={pendingReviews ? "negative" : "positive"}
          icon={UserCheck}
          iconColor="bg-sky-500/10 text-sky-600"
        />
      </div>

      <Tabs value={tab} onValueChange={setTab} dir="rtl">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="overview">نظرة عامة</TabsTrigger>
          <TabsTrigger value="employees">جدول الموظفين</TabsTrigger>
          <TabsTrigger value="review">التقييم اليدوي</TabsTrigger>
          <TabsTrigger value="settings">الإعدادات</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">متوسط الأداء حسب القسم</CardTitle>
              </CardHeader>
              <CardContent>
                {deptRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لا توجد بيانات.</p>
                ) : (
                  <div style={{ height: Math.max(200, deptRows.length * 46) }} dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={deptRows} layout="vertical" margin={{ top: 6, right: 24, left: 8, bottom: 6 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <YAxis type="category" dataKey="department" width={120} tick={{ fontSize: 10 }} />
                        <Tooltip
                          formatter={(v: number) => [nf(v), "المتوسط"]}
                          contentStyle={{ fontSize: 12, direction: "rtl" }}
                        />
                        <Bar dataKey="average" radius={[0, 6, 6, 0]}>
                          {deptRows.map((row) => (
                            <Cell
                              key={row.department}
                              fill={
                                row.average >= settings.gradeThresholds.veryGood
                                  ? "#10b981"
                                  : row.average >= settings.gradeThresholds.good
                                    ? "#0ea5e9"
                                    : row.average >= settings.gradeThresholds.fair
                                      ? "#f59e0b"
                                      : "#f43f5e"
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">متوسط كل محور</CardTitle>
              </CardHeader>
              <CardContent>
                <div style={{ height: 240 }} dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={KPI_AXIS_KEYS.map((k) => {
                        const scored = visible
                          .map((r) => r.axes[k].score)
                          .filter((v): v is number => typeof v === "number");
                        return {
                          axis: KPI_AXIS_LABELS[k],
                          value: scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : 0,
                          key: k,
                        };
                      })}
                      margin={{ top: 6, right: 12, left: 0, bottom: 6 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="axis" tick={{ fontSize: 9 }} interval={0} angle={-20} height={54} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={36} />
                      <Tooltip
                        formatter={(v: number) => [nf(v), "المتوسط"]}
                        contentStyle={{ fontSize: 12, direction: "rtl" }}
                      />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                        {KPI_AXIS_KEYS.map((k) => (
                          <Cell key={k} fill={{ attendance: "#0ea5e9", tasks: "#8b5cf6", discipline: "#f43f5e", initiative: "#f59e0b", manual: "#10b981" }[k]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <RankCard title="أعلى خمسة" rows={topFive} onOpen={(id) => navigate(`/hr/kpis/${id}`)} />
            <RankCard title="أقل خمسة — تحتاج متابعة" rows={bottomFive} onOpen={(id) => navigate(`/hr/kpis/${id}`)} />
          </div>

          {visible.length === 1 && <KpiAxisBreakdown result={visible[0]} />}
        </TabsContent>

        <TabsContent value="employees" className="space-y-4">
          <div className="overflow-auto rounded-xl border bg-card">
            <table className="w-full min-w-[900px] border-collapse text-sm">
              <thead>
                <tr>
                  {["#", "الكود", "الاسم", "القسم", ...KPI_AXIS_KEYS.map((k) => KPI_AXIS_LABELS[k]), "الدرجة", "التقدير"].map(
                    (h) => (
                      <th
                        key={h}
                        className="sticky top-0 z-10 whitespace-nowrap border-b bg-muted/60 px-2 py-2 text-right text-xs font-bold"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-6 text-center text-sm text-muted-foreground">
                      لا توجد بيانات للفترة المحددة.
                    </td>
                  </tr>
                ) : (
                  visible.map((r, i) => (
                    <tr
                      key={r.employeeId}
                      className="cursor-pointer border-b hover:bg-muted/40"
                      onClick={() => navigate(`/hr/kpis/${r.employeeId}`)}
                    >
                      <td className="px-2 py-2 text-xs text-muted-foreground">{i + 1}</td>
                      <td className="whitespace-nowrap px-2 py-2 text-xs">{r.employeeId}</td>
                      <td className="px-2 py-2 font-semibold">{r.employeeName}</td>
                      <td className="px-2 py-2 text-xs text-muted-foreground">{r.department}</td>
                      {KPI_AXIS_KEYS.map((k) => (
                        <td key={k} className="px-2 py-2 text-xs tabular-nums">
                          {r.axes[k].score != null ? nf(r.axes[k].score!) : "—"}
                        </td>
                      ))}
                      <td className={cn("px-2 py-2 text-base font-bold tabular-nums", r.grade.text)}>{nf(r.score)}</td>
                      <td className="px-2 py-2">
                        <span className={cn("rounded-full border px-2 py-0.5 text-xs font-bold", r.grade.tint, r.grade.text)}>
                          {r.grade.label}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="review" className="space-y-4">
          <p className="text-sm text-muted-foreground">
            تقييم المدير يمثّل {settings.weights.manual}% من الدرجة قبل إعادة التوزيع. الموظف اللي مفيش له تقييم يتم
            استبعاد المحور وإعادة توزيع وزنه على باقي المحاور.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((r) => (
              <Card key={r.employeeId} className={cn("border", r.hasManualReview ? "" : "border-amber-500/40")}>
                <CardContent className="flex items-center justify-between gap-3 pt-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.employeeName}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.department}</p>
                    <p className={cn("mt-1 text-xs font-bold", r.hasManualReview ? "text-emerald-600" : "text-amber-600")}>
                      {r.hasManualReview ? `تقييم المدير ${nf(r.axes.manual.score!)}` : "بانتظار التقييم"}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setReviewFor(r)}>
                    {r.hasManualReview ? "تعديل" : "تقييم"}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="settings">
          <KpiSettingsPanel canEdit={canManage} onSaved={() => setTick((n) => n + 1)} />
        </TabsContent>
      </Tabs>

      {reviewFor && (
        <KpiReviewDialog
          open={!!reviewFor}
          onOpenChange={(v) => !v && setReviewFor(null)}
          employeeId={reviewFor.employeeId}
          employeeName={reviewFor.employeeName}
          periodKey={rangeMode ? toKey : periodKey}
          reviewerName={reviewerName}
          canEdit={canManage}
          onSaved={() => setTick((n) => n + 1)}
        />
      )}
    </div>
  );
}

function RankCard({
  title,
  rows,
  onOpen,
}: {
  title: string;
  rows: EmployeeKpiResult[];
  onOpen: (employeeId: string) => void;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">لا توجد بيانات.</p>
        ) : (
          rows.map((r, i) => (
            <button
              key={r.employeeId}
              type="button"
              onClick={() => onOpen(r.employeeId)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border p-2 text-right transition hover:shadow-sm",
                r.grade.tint,
              )}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-background text-xs font-bold">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{r.employeeName}</p>
                <p className="truncate text-[11px] text-muted-foreground">{r.department}</p>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-background/70">
                  <div className="h-full rounded-full" style={{ width: `${r.score}%`, backgroundColor: r.grade.hex }} />
                </div>
              </div>
              <div className="shrink-0 text-center">
                <p className={cn("text-xl font-extrabold tabular-nums", r.grade.text)}>
                  {r.score.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}
                </p>
                <p className={cn("text-[10px] font-bold", r.grade.text)}>{r.grade.label}</p>
              </div>
            </button>
          ))
        )}
      </CardContent>
    </Card>
  );
}
