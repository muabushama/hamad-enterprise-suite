import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader } from "@/components/PageHeader";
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
import { kpiGrade, loadKpiSettings } from "@/lib/hrKpiSettings";
import {
  computeAllKpis,
  computeAllKpisRange,
  departmentAverages,
  kpiOtherDeduction,
  monthLabel,
  type EmployeeKpiResult,
} from "@/lib/hrKpiEngine";
import { KpiSettingsPanel } from "@/components/hr/KpiSettingsPanel";
import { EmployeeKpiCard } from "@/components/hr/EmployeeKpiCard";
import { KpiReviewDialog } from "@/components/hr/KpiReviewDialog";
import { KpiScoreDial } from "@/components/hr/KpiScoreDial";
import {
  KpiCardsView,
  KpiListView,
  KpiSheetView,
  KpiViewChooser,
  KpiWeightStrip,
  loadKpiBoardView,
  saveKpiBoardView,
  type KpiBoardView,
} from "@/components/hr/KpiBoardViews";

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

type ListFilter = "all" | "watch" | "pending" | "top";

function nf(v: number) {
  return v.toLocaleString("ar-EG", { maximumFractionDigits: 1 });
}

function mean(rows: EmployeeKpiResult[], pick: (r: EmployeeKpiResult) => number) {
  if (!rows.length) return 0;
  return rows.reduce((s, r) => s + pick(r), 0) / rows.length;
}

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
  const [tab, setTab] = useState("board");
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [boardView, setBoardView] = useState<KpiBoardView>(() => loadKpiBoardView());
  const [tick, setTick] = useState(0);
  const [reviewFor, setReviewFor] = useState<EmployeeKpiResult | null>(null);

  const periodKey = periodKeyOf(year, month);
  const periodTitle = rangeMode ? `${monthLabel(fromKey)} — ${monthLabel(toKey)}` : monthLabel(periodKey);

  const openEmployee = (row: EmployeeKpiResult) => {
    navigate(`/hr/kpis/${row.employeeId}?month=${rangeMode ? toKey : periodKey}`);
  };

  const changeBoardView = (view: KpiBoardView) => {
    setBoardView(view);
    saveKpiBoardView(view);
  };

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

  const scoped = useMemo(() => {
    let rows = results;
    if (isEmployeePortal && employeeId) rows = rows.filter((r) => r.employeeId === employeeId);
    if (deptFilter) rows = rows.filter((r) => r.department === deptFilter);
    if (search.trim()) {
      const q = search.trim();
      rows = rows.filter((r) => (r.employeeName + r.employeeId + r.position).includes(q));
    }
    return rows;
  }, [results, isEmployeePortal, employeeId, deptFilter, search]);

  const average = scoped.length ? scoped.reduce((s, r) => s + r.score, 0) / scoped.length : 0;
  const excellentCount = scoped.filter((r) => r.grade.key === "excellent" || r.grade.key === "veryGood").length;
  const weakCount = scoped.filter((r) => r.grade.key === "weak" || r.grade.key === "fair").length;
  const pendingReviews = scoped.filter((r) => !r.hasManualReview).length;
  const avgAbsenceCut = mean(scoped, (r) => r.absenceDeduction);
  const avgLateCut = mean(scoped, (r) => r.latePermissionDeduction);
  const avgOtherCut = mean(scoped, kpiOtherDeduction);
  const companyGrade = kpiGrade(average, settings);

  const visible = useMemo(() => {
    if (listFilter === "watch") return scoped.filter((r) => r.grade.key === "weak" || r.grade.key === "fair");
    if (listFilter === "pending") return scoped.filter((r) => !r.hasManualReview);
    if (listFilter === "top") return scoped.filter((r) => r.grade.key === "excellent" || r.grade.key === "veryGood");
    return scoped;
  }, [scoped, listFilter]);

  const deptRows = useMemo(() => departmentAverages(scoped), [scoped]);
  const gradeRows = useMemo(() => {
    const order = ["excellent", "veryGood", "good", "fair", "weak"] as const;
    return order
      .map((key) => {
        const sample = scoped.find((r) => r.grade.key === key);
        return {
          key,
          name: sample?.grade.label || { excellent: "ممتاز", veryGood: "جيد جداً", good: "جيد", fair: "مقبول", weak: "ضعيف" }[key],
          value: scoped.filter((r) => r.grade.key === key).length,
          hex: sample?.grade.hex || "#94a3b8",
        };
      })
      .filter((d) => d.value > 0);
  }, [scoped]);

  const attW = settings.weights.attendance || 15;
  const punW = settings.weights.punctuality || 15;
  const errW = settings.weights.workErrors || 40;
  const taskW = settings.weights.tasks || 30;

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
          <EmployeeKpiCard employeeId={employeeId} periodKey={periodKey} showLink={false} showTrend />
        ) : (
          <p className="text-sm text-muted-foreground">حسابك غير مرتبط بملف موظف.</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="مؤشر أداء الموظفين"
        subtitle={`${periodTitle} · ${
          boardView === "sheet"
            ? "جدول واحد. اضغط الصف فتظهر المعادلة كاملة."
            : boardView === "list"
              ? "كل موظف صف هادئ والدرجة والتفاصيل ظاهرة مباشرة."
              : "كل موظف بطاقة فيها الخصم بالكامل"
        }`}
        onPrint={() =>
          printTable({
            title: `مؤشر أداء الموظفين — ${periodTitle}`,
            columns: [
              { key: "employeeId", label: "الكود" },
              { key: "employeeName", label: "الاسم" },
              { key: "department", label: "القسم" },
              { key: "absenceDays", label: "أيام الغياب" },
              { key: "absenceCut", label: "خصم الغياب" },
              { key: "delayHours", label: "تأخير + أذونات" },
              { key: "lateCut", label: "خصم التأخير" },
              { key: "errorCut", label: "خصم أخطاء العمل" },
              { key: "taskCut", label: "خصم المهام" },
              { key: "score", label: "النهائي" },
              { key: "grade", label: "التقدير" },
            ],
            data: visible.map((r) => ({
              employeeId: r.employeeId,
              employeeName: r.employeeName,
              department: r.department,
              absenceDays: nf(r.attendance.absenceDays),
              absenceCut: `${nf(r.absenceDeduction)}%`,
              delayHours: nf(r.totalDelayHours),
              lateCut: `${nf(r.latePermissionDeduction)}%`,
              errorCut: `${nf(r.workErrorDeduction)}%`,
              taskCut: `${nf(r.taskDeduction)}%`,
              score: nf(r.score),
              grade: r.grade.label,
            })),
          })
        }
      />

      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card px-3 py-2.5">
        {rangeMode ? (
          <>
            <Field label="من فترة">
              <Input className="w-32" type="month" value={fromKey} onChange={(e) => setFromKey(e.target.value)} />
            </Field>
            <Field label="إلى فترة">
              <Input className="w-32" type="month" value={toKey} onChange={(e) => setToKey(e.target.value)} />
            </Field>
          </>
        ) : (
          <>
            <Field label="الشهر">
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
            </Field>
            <Field label="السنة">
              <Input className="w-24" type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || year)} />
            </Field>
          </>
        )}
        <Field label="القسم">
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
        </Field>
        <Field label="بحث">
          <Input className="w-40" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="الاسم أو الكود" />
        </Field>
        <Button variant={rangeMode ? "default" : "outline"} size="sm" onClick={() => setRangeMode((v) => !v)}>
          {rangeMode ? "شهر واحد" : "فترة مخصصة"}
        </Button>
      </div>

      <Tabs value={tab} onValueChange={setTab} dir="rtl">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="board">لوحة الفريق</TabsTrigger>
          <TabsTrigger value="review">التقييم اليدوي</TabsTrigger>
          <TabsTrigger value="settings">الإعدادات</TabsTrigger>
        </TabsList>

        <TabsContent value="board" className="space-y-4">
          <KpiViewChooser value={boardView} onChange={changeBoardView} />

          <div className="grid gap-2 sm:grid-cols-3">
            <FilterStat
              active={listFilter === "top"}
              label="ممتاز وجيد جداً"
              value={String(excellentCount)}
              hint={scoped.length ? `${Math.round((excellentCount / scoped.length) * 100)}% من الفريق` : "—"}
              onClick={() => setListFilter((v) => (v === "top" ? "all" : "top"))}
            />
            <FilterStat
              active={listFilter === "watch"}
              label="تحت الملاحظة"
              value={String(weakCount)}
              hint="مقبول أو ضعيف"
              danger={weakCount > 0}
              onClick={() => setListFilter((v) => (v === "watch" ? "all" : "watch"))}
            />
            <FilterStat
              active={listFilter === "pending"}
              label="تقييم يدوي ناقص"
              value={String(pendingReviews)}
              hint="أخطاء العمل والمهام من كارت الموظف"
              warn={pendingReviews > 0}
              onClick={() => setListFilter((v) => (v === "pending" ? "all" : "pending"))}
            />
          </div>

          <KpiWeightStrip attW={attW} punW={punW} errW={errW} taskW={taskW} />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              {boardView === "sheet"
                ? "جدول واحد. اضغط الصف لفتح صفحة الموظف."
                : boardView === "list"
                  ? "صف واسع لكل موظف. الدرجة والتفاصيل ظاهرة مباشرة."
                  : "بطاقة لكل موظف. الأوزان الأربعة والتفاصيل ظاهرة بدون ضغط."}{" "}
              {listFilter !== "all" ? `· ${visible.length} من ${scoped.length}` : `${visible.length} موظف`}
            </p>
            {listFilter !== "all" && (
              <Button variant="ghost" size="sm" onClick={() => setListFilter("all")}>
                عرض الكل
              </Button>
            )}
          </div>

          {boardView === "sheet" ? (
            <KpiSheetView rows={visible} attW={attW} punW={punW} onOpen={openEmployee} />
          ) : boardView === "list" ? (
            <KpiListView rows={visible} attW={attW} punW={punW} policy={settings.policy} onOpen={openEmployee} />
          ) : (
            <KpiCardsView rows={visible} attW={attW} punW={punW} policy={settings.policy} onOpen={openEmployee} />
          )}

          <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
            <KpiScoreDial score={average} grade={companyGrade} size="sm" caption={`${scoped.length} موظف · ${companyGrade.label}`} />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <BridgeTile label="البداية" value="100" tone="navy" />
              <BridgeTile label="متوسط خصم الغياب" value={`−${nf(avgAbsenceCut)}`} tone="cut" />
              <BridgeTile label="متوسط خصم التأخير" value={`−${nf(avgLateCut)}`} tone="cut" />
              <BridgeTile label="متوسط خصم الباقي" value={`−${nf(avgOtherCut)}`} tone="cut" />
              <BridgeTile label="متوسط الشركة" value={nf(average)} tone="ok" />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">متوسط الأقسام</CardTitle>
              </CardHeader>
              <CardContent>
                {deptRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لا توجد بيانات.</p>
                ) : (
                  <div style={{ height: Math.max(180, deptRows.length * 42) }} dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={deptRows} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <YAxis type="category" dataKey="department" width={110} tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(v: number) => [nf(v), "المتوسط"]} contentStyle={{ fontSize: 12, direction: "rtl" }} />
                        <Bar dataKey="average" radius={[0, 6, 6, 0]}>
                          {deptRows.map((row) => (
                            <Cell key={row.department} fill={kpiGrade(row.average, settings).hex} />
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
                <CardTitle className="text-base">توزيع التقديرات</CardTitle>
              </CardHeader>
              <CardContent>
                {gradeRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لا توجد بيانات.</p>
                ) : (
                  <div className="grid items-center gap-3 sm:grid-cols-[160px_1fr]">
                    <div style={{ height: 160 }} dir="ltr">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={gradeRows} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={2}>
                            {gradeRows.map((d) => (
                              <Cell key={d.key} fill={d.hex} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(v: number, name: string) => [v, name]} contentStyle={{ fontSize: 12, direction: "rtl" }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <ul className="space-y-1.5 text-sm">
                      {gradeRows.map((d) => (
                        <li key={d.key} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 font-bold">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.hex }} />
                            {d.name}
                          </span>
                          <span className="tabular-nums text-muted-foreground">{d.value}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="review" className="space-y-4">
          <p className="text-sm text-muted-foreground">
            الغياب والتأخير يتحسبوا تلقائي. أخطاء العمل وإنجاز المهام تقييم يدوي: ادخل على كارت الموظف أو قيّم من هنا
            بالنسبة أو بالمبلغ (والمبلغ يتحوّل لنسبة من الراتب).
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...scoped].sort((a, b) => Number(a.hasManualReview) - Number(b.hasManualReview)).map((r) => (
              <Card key={r.employeeId} className={cn("border", r.hasManualReview ? "" : "border-amber-500/40")}>
                <CardContent className="flex items-center justify-between gap-3 pt-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.employeeName}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.department}</p>
                    <p className={cn("mt-1 text-xs font-bold", r.hasManualReview ? "text-emerald-600" : "text-amber-600")}>
                      {r.hasManualReview
                        ? `أخطاء −${nf(r.workErrorDeduction)}% · مهام −${nf(r.taskDeduction)}%`
                        : "بانتظار التقييم اليدوي"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                    <Button size="sm" variant="outline" onClick={() => navigate(`/hr/kpis/${r.employeeId}?month=${rangeMode ? toKey : periodKey}`)}>
                      الكارت
                    </Button>
                    {canManage && (
                      <Button size="sm" variant="outline" onClick={() => setReviewFor(r)}>
                        {r.hasManualReview ? "تعديل" : "تقييم"}
                      </Button>
                    )}
                  </div>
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
          baseSalary={reviewFor.baseSalary}
          errW={errW}
          taskW={taskW}
          onSaved={() => setTick((n) => n + 1)}
        />
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function BridgeTile({ label, value, tone }: { label: string; value: string; tone: "navy" | "cut" | "ok" }) {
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

function FilterStat({
  label,
  value,
  hint,
  active,
  danger,
  warn,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  active?: boolean;
  danger?: boolean;
  warn?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-xl border bg-card px-3 py-2.5 text-right transition hover:border-primary/40",
        active && "border-primary ring-1 ring-primary/30",
      )}
    >
      <p className="text-[11px] font-bold text-muted-foreground">{label}</p>
      <p className={cn("text-2xl font-extrabold tabular-nums", danger && "text-rose-600", warn && "text-amber-600")}>{value}</p>
      <p className="text-[11px] text-muted-foreground">{hint}</p>
    </button>
  );
}

