import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { currentPeriodKey } from "@/lib/payrollStorage";
import { computeEmployeeKpi, kpiTrend, monthLabel } from "@/lib/hrKpiEngine";
import { KpiAxisBreakdown } from "@/components/hr/KpiAxisBreakdown";
import { KpiScoreDial } from "@/components/hr/KpiScoreDial";
import { KpiTrendChart } from "@/components/hr/KpiTrendChart";

export function EmployeeKpiCard({
  employeeId,
  periodKey = currentPeriodKey(),
  showTrend = true,
  showLink = true,
}: {
  employeeId: string;
  periodKey?: string;
  showTrend?: boolean;
  showLink?: boolean;
}) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, []);

  const employee = useMemo(
    () => loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === employeeId),
    [employeeId, tick],
  );

  const result = useMemo(
    () => (employee ? computeEmployeeKpi(employee, periodKey) : null),
    [employee, periodKey, tick],
  );

  const trend = useMemo(
    () => (employee && showTrend ? kpiTrend(employee, periodKey, 6) : []),
    [employee, periodKey, showTrend, tick],
  );

  if (!employee || !result) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-lg">مؤشر الأداء — {monthLabel(periodKey)}</CardTitle>
        {showLink && (
          <Link to={`/hr/kpis/${employeeId}?month=${periodKey}`} className="text-xs text-primary hover:underline">
            التفاصيل الكاملة
          </Link>
        )}
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-[minmax(0,240px)_1fr]">
        <KpiScoreDial score={result.score} grade={result.grade} caption="الدرجة النهائية من 100" />
        <div className="space-y-3">
          <KpiAxisBreakdown result={result} />
          {showTrend && trend.length > 1 && (
            <div className="rounded-xl border bg-card p-2">
              <p className="mb-1 text-xs font-semibold text-muted-foreground">اتجاه آخر 6 أشهر</p>
              <KpiTrendChart points={trend} height={160} />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
