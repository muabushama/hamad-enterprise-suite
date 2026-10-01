import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { currentPeriodKey } from "@/lib/payrollStorage";
import { ERP_GOOGLE_PAYROLL_EVENT, loadGooglePayrollLive, type GooglePayrollRow } from "@/lib/googlePayrollStorage";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";

export function GooglePayrollEmployeeCard({ employeeId }: { employeeId: string }) {
  const periodKey = currentPeriodKey();
  const [row, setRow] = useState<GooglePayrollRow | undefined>(() => loadGooglePayrollLive(employeeId, periodKey));

  useEffect(() => {
    const refresh = () => setRow(loadGooglePayrollLive(employeeId, periodKey));
    refresh();
    window.addEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [employeeId, periodKey]);

  if (!row) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">رفع شيت المرتبات</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm text-muted-foreground">لا يوجد صف لهذا الموظف في رفع شيت المرتبات.</p>
          <Link to="/hr/payroll-2" className="text-xs text-primary hover:underline">
            فتح رفع شيت المرتبات
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">رفع شيت المرتبات — {periodKey}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
        <Line label="الأساسي" value={fmtMoney(n(row.baseSalary))} />
        <Line label="المستحق" value={fmtMoney(n(row.totalSalaryAllowances))} />
        <Line label="المكافآت" value={fmtMoney(n(row.bonuses))} />
        <Line label="الخصومات" value={fmtMoney(n(row.totalDeductedPlusExtra))} />
        <Line label="الضريبة" value={fmtMoney(n(row.monthlyIncomeTax))} />
        <Line label="التأمين" value={fmtMoney(n(row.insuranceAmount || row.companyInsurance))} />
        <Line label="الصافي" value={fmtMoney(n(row.net))} />
        <Line label="حالة الصرف" value={!row.paymentStatus || row.paymentStatus === "مسودة" ? "غير مصروف" : row.paymentStatus} />
        <Line label="المدفوع" value={fmtMoney(n(row.paidAmount))} />
        <Line label="المتبقي" value={fmtMoney(n(row.remainingAmount || row.net))} />
        <Link to="/hr/payroll-2" className="text-xs text-primary hover:underline sm:col-span-2">
          فتح رفع شيت المرتبات
        </Link>
      </CardContent>
    </Card>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}
