import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PayrollSubnav } from "@/components/hr/PayrollSubnav";
import { PayrollDemoBar } from "@/components/hr/PayrollDemoBar";
import { listPayrollPeriods, loadCommissions, loadPayrollRun, PAYROLL_STATUS_LABEL } from "@/lib/payrollIslamStorage";
import { currentPeriodKey, loadPayroll, payrollPeriodTotals } from "@/lib/payrollStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";
import { printTable } from "@/lib/printUtils";

export default function PayrollReportsPage() {
  const { isEmployeePortal } = useAuth();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, []);
  const periods = listPayrollPeriods();
  const [period, setPeriod] = useState(periods[0] || "");

  const report = useMemo(() => {
    const keys = period ? [period] : periods;
    return keys.map((key) => {
      const run = loadPayrollRun(key);
      const rows = loadPayroll(key);
      const tot = payrollPeriodTotals(rows);
      const commissions = loadCommissions(key);
      const commissionNet = commissions.reduce((s, r) => s + n(r.net), 0);
      return {
        periodKey: key,
        status: run ? PAYROLL_STATUS_LABEL[run.status] : "—",
        employees: rows.length,
        gross: tot.grossTotal,
        net: tot.netTotal,
        deductions: tot.grossTotal - tot.netTotal,
        tax: rows.reduce((s, r) => s + n(r.monthlyIncomeTax), 0),
        insurance: rows.reduce((s, r) => s + n(r.companyInsurance) + n(r.employeeSiShare), 0),
        debts: rows.reduce((s, r) => s + n(r.debtRepayment), 0),
        penalties: rows.reduce((s, r) => s + n(r.totalPenaltyAbsence), 0),
        withdrawals: rows.reduce((s, r) => s + n(r.withdrawals), 0),
        extras: rows.reduce((s, r) => s + n(r.totalExtra), 0),
        allowances: rows.reduce((s, r) => s + n(r.allowance1), 0),
        incentives: rows.reduce((s, r) => s + n(r.incentiveFixed), 0),
        bonuses: rows.reduce((s, r) => s + n(r.bonuses) + n(r.grants), 0),
        commissionNet,
        cost: tot.grossTotal + rows.reduce((s, r) => s + n(r.companyInsurance) + n(r.martyrsWage), 0),
      };
    });
  }, [period, periods, tick]);

  const yearly = useMemo(() => {
    const map = new Map<string, { gross: number; net: number }>();
    for (const key of listPayrollPeriods()) {
      const tot = payrollPeriodTotals(loadPayroll(key));
      map.set(key, { gross: tot.grossTotal, net: tot.netTotal });
    }
    return [...map.entries()].sort();
  }, [tick]);

  const current = report[0];

  if (isEmployeePortal) return <Navigate to="/hr/payroll" replace />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="تقارير المرتبات"
        subtitle="كشوف شهرية، استقطاعات، إضافات، وتكلفة الموظفين"
        onPrint={() =>
          printTable({
            title: "تقرير المرتبات",
            columns: [
              { key: "periodKey", label: "الفترة" },
              { key: "status", label: "الحالة" },
              { key: "gross", label: "المستحق" },
              { key: "net", label: "الصافي" },
              { key: "deductions", label: "المستقطع" },
              { key: "cost", label: "تكلفة الشركة" },
            ],
            data: report.map((r) => ({
              ...r,
              gross: fmtMoney(r.gross),
              net: fmtMoney(r.net),
              deductions: fmtMoney(r.deductions),
              cost: fmtMoney(r.cost),
            })),
          })
        }
      />
      {!isEmployeePortal ? <PayrollSubnav /> : null}
      {!isEmployeePortal ? <PayrollDemoBar periodKey={currentPeriodKey()} /> : null}

      <div>
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="">كل الفترات</option>
          {periods.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      {current ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Box title="كشف المرتبات الشهري" lines={[`الموظفون: ${current.employees}`, `المستحق: ${fmtMoney(current.gross)}`, `الصافي المنصرف: ${fmtMoney(current.net)}`]} />
          <Box
            title="تقرير الاستقطاعات"
            lines={[
              `تأمينات: ${fmtMoney(current.insurance)}`,
              `ضرائب: ${fmtMoney(current.tax)}`,
              `مديونيات: ${fmtMoney(current.debts)}`,
              `جزاءات: ${fmtMoney(current.penalties)}`,
              `مسحوبات: ${fmtMoney(current.withdrawals)}`,
            ]}
          />
          <Box
            title="تقرير الإضافات"
            lines={[
              `بدلات: ${fmtMoney(current.allowances)}`,
              `حوافز: ${fmtMoney(current.incentives)}`,
              `مكافآت: ${fmtMoney(current.bonuses)}`,
              `إضافي: ${fmtMoney(current.extras)}`,
              `عمولات: ${fmtMoney(current.commissionNet)}`,
            ]}
          />
          <Box title="تكلفة الموظفين على الشركة" lines={[`المستحق + تأمين شركة + أسر شهداء: ${fmtMoney(current.cost)}`]} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">لا توجد كشوف محفوظة بعد.</p>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">مقارنة شهرية</CardTitle>
        </CardHeader>
        <CardContent className="overflow-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-right">
                <th className="p-2">الشهر</th>
                <th className="p-2">المستحق</th>
                <th className="p-2">الصافي</th>
              </tr>
            </thead>
            <tbody>
              {yearly.map(([key, v]) => (
                <tr key={key} className="border-b">
                  <td className="p-2">{key}</td>
                  <td className="p-2 tabular-nums">{fmtMoney(v.gross)}</td>
                  <td className="p-2 tabular-nums">{fmtMoney(v.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

function Box({ title, lines }: { title: string; lines: string[] }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-sm">
        {lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </CardContent>
    </Card>
  );
}
