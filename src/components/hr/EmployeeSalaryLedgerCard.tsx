import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { ERP_EMPLOYEES_CHANGED_EVENT } from "@/lib/employeesStorage";
import { ERP_GOOGLE_PAYROLL_EVENT } from "@/lib/googlePayrollStorage";
import { ERP_PAYROLL_CHANGED_EVENT, currentPeriodKey } from "@/lib/payrollStorage";
import { fmtMoney } from "@/lib/islamPayrollEngine";
import { buildSalaryLedger, SALARY_DAYS_PER_MONTH, type SalaryLedgerLine } from "@/lib/employeeSalaryLedger";

const REFRESH_EVENTS = [
  ERP_CLOUD_SYNC_EVENT,
  ERP_GOOGLE_PAYROLL_EVENT,
  ERP_PAYROLL_CHANGED_EVENT,
  ERP_EMPLOYEES_CHANGED_EVENT,
  "erp-payroll-advances-updated",
  "storage",
];

const AR_WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

function egp(value: number) {
  return `${fmtMoney(value)} ج.م`;
}

function dayLabel(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = AR_WEEKDAYS[new Date(y, m - 1, d).getDay()] || "";
  return `${weekday} ${d}/${m}`;
}

export function EmployeeSalaryLedgerCard({ employeeId, periodKey }: { employeeId: string; periodKey?: string }) {
  const key = periodKey || currentPeriodKey();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    REFRESH_EVENTS.forEach((name) => window.addEventListener(name, refresh));
    return () => REFRESH_EVENTS.forEach((name) => window.removeEventListener(name, refresh));
  }, []);

  const ledger = useMemo(() => buildSalaryLedger(employeeId, key), [employeeId, key, tick]);
  const lines: { line: SalaryLedgerLine; plus: boolean }[] = [
    ...ledger.advanceDeductions.map((line) => ({ line, plus: false })),
    ...ledger.kpiDeductions.map((line) => ({ line, plus: false })),
    ...ledger.taskBonuses.map((line) => ({ line, plus: true })),
  ];
  const days = [...ledger.days].reverse();

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">المرتب اليومي والشهري — {key}</CardTitle>
        {!ledger.hasSheetRow && (
          <p className="text-xs text-muted-foreground">
            مفيش صف للموظف في شيت المرتبات للفترة دي — الأرقام محسوبة من الراتب المسجّل على ملف الموظف.
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Tile
            label="مرتب اليوم"
            value={ledger.today ? egp(ledger.today.total) : "—"}
            hint={
              ledger.today
                ? ledger.today.advance > 0
                  ? `${egp(ledger.today.base)} أساسي + ${egp(ledger.today.advance)} سلفة`
                  : "الأساسي بس — مفيش سلفة النهارده"
                : "الفترة دي مش الشهر الحالي"
            }
            tone="navy"
          />
          <Tile
            label="اليومي الأساسي"
            value={egp(ledger.dailyBase)}
            hint={`${egp(ledger.baseSalary)} ÷ ${SALARY_DAYS_PER_MONTH}`}
          />
          <Tile label="المرتب الشهري من الشيت" value={egp(ledger.sheetMonthly)} hint="معامل حساب الإضافي" />
          <Tile
            label="الصافي النهائي"
            value={egp(ledger.finalMonthly)}
            hint="بعد السلف وخصومات وإضافات الـ KPI"
            tone="ok"
          />
        </div>

        <div className="space-y-2">
          <p className="text-sm font-extrabold">خصومات وإضافات المرتب الشهري</p>
          {lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">مفيش خصومات أو إضافات على المرتب الشهري في الفترة دي.</p>
          ) : (
            lines.map(({ line, plus }) => (
              <div
                key={line.id}
                className={cn(
                  "flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3 text-sm",
                  plus ? "border-emerald-500/40 bg-emerald-500/5" : "border-rose-500/40 bg-rose-500/5",
                )}
              >
                <p className="min-w-0 flex-1 font-bold leading-relaxed">{line.text}</p>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums",
                    plus ? "bg-emerald-500/15 text-emerald-700" : "bg-rose-500/15 text-rose-700",
                  )}
                >
                  {plus ? "+" : "−"}
                  {egp(line.amount)}
                </span>
              </div>
            ))
          )}
          <div className="overflow-hidden rounded-xl border text-sm">
            <SummaryRow label="المرتب الشهري من الشيت" value={ledger.sheetMonthly} />
            <SummaryRow label="السلف" value={ledger.totalAdvances} sign="−" />
            <SummaryRow label="خصومات KPI" value={ledger.totalKpiDeductions} sign="−" />
            <SummaryRow label="مكافآت" value={ledger.totalBonuses} sign="+" />
            <SummaryRow label="الصافي النهائي" value={ledger.finalMonthly} total />
          </div>
        </div>

        {days.length > 0 && (
          <details className="rounded-xl border">
            <summary className="cursor-pointer select-none p-3 text-sm font-extrabold">
              أيام الشهر لحد النهارده ({days.length} يوم)
            </summary>
            <div className="max-h-80 overflow-y-auto border-t">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                  <tr>
                    <th className="p-2 text-right">اليوم</th>
                    <th className="p-2 text-right">الأساسي</th>
                    <th className="p-2 text-right">سلفة</th>
                    <th className="p-2 text-right">إجمالي اليوم</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((day) => (
                    <tr key={day.date} className={cn("border-t", day.advance > 0 && "bg-amber-50")}>
                      <td className="p-2">{dayLabel(day.date)}</td>
                      <td className="p-2 tabular-nums">{egp(day.base)}</td>
                      <td className="p-2 tabular-nums">{day.advance > 0 ? egp(day.advance) : "—"}</td>
                      <td className="p-2 font-bold tabular-nums">{egp(day.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

function SummaryRow({ label, value, sign, total }: { label: string; value: number; sign?: "−" | "+"; total?: boolean }) {
  const empty = Boolean(sign) && !(value > 0);
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-t px-3 py-2.5 first:border-t-0",
        total && "border-t-2 bg-emerald-500/10",
      )}
    >
      <span className={cn("font-bold", total ? "text-base font-extrabold" : "text-muted-foreground")}>{label}</span>
      <span
        className={cn(
          "font-extrabold tabular-nums",
          total && "text-base text-emerald-700",
          !empty && sign === "−" && "text-rose-700",
          !empty && sign === "+" && "text-emerald-700",
          empty && "font-bold text-muted-foreground",
        )}
      >
        {sign && !empty ? `${sign} ` : ""}
        {egp(value)}
      </span>
    </div>
  );
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "navy" | "ok" }) {
  return (
    <div
      className={cn(
        "rounded-xl border p-3",
        tone === "navy" && "border-primary/30 bg-primary text-primary-foreground",
        tone === "ok" && "border-emerald-500/30 bg-emerald-500/10",
      )}
    >
      <p className={cn("text-[11px] font-bold", tone === "navy" ? "text-primary-foreground/80" : "text-muted-foreground")}>
        {label}
      </p>
      <p className={cn("text-lg font-extrabold tabular-nums", tone === "ok" && "text-emerald-700")}>{value}</p>
      {hint && (
        <p className={cn("text-[11px]", tone === "navy" ? "text-primary-foreground/80" : "text-muted-foreground")}>{hint}</p>
      )}
    </div>
  );
}
