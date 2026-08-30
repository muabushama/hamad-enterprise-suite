import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { printTable } from "@/lib/printUtils";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { currentPeriodKey } from "@/lib/payrollStorage";
import {
  loadCommissions,
  recomputeCommission,
  saveCommissions,
  type CommissionStoredRow,
} from "@/lib/payrollIslamStorage";
import { parsePeriodKey, periodKeyOf } from "@/lib/islamPayrollEngine";
import { IslamCommissionSheet } from "@/components/hr/IslamPayrollSheets";
import { PayrollSubnav } from "@/components/hr/PayrollSubnav";
import { PayrollDemoBar } from "@/components/hr/PayrollDemoBar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export default function PayrollCommissionPage() {
  const location = useLocation();
  const { isEmployeePortal, employeeId } = useAuth();
  const initial = parsePeriodKey(currentPeriodKey());
  const [month, setMonth] = useState(initial.monthIndex0);
  const [year, setYear] = useState(initial.year);
  const periodKey = periodKeyOf(year, month);
  const [rows, setRows] = useState<CommissionStoredRow[]>(() => loadCommissions(periodKey));
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setRows(loadCommissions(periodKey));
    const refresh = () => setRows(loadCommissions(periodKey));
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, [location.pathname, periodKey]);

  useEffect(() => {
    saveCommissions(rows, periodKey);
  }, [rows, periodKey]);

  const visible = useMemo(() => {
    if (isEmployeePortal && employeeId) return rows.filter((r) => r.id === employeeId);
    return rows;
  }, [rows, isEmployeePortal, employeeId]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="العمولة والموظف"
        subtitle="صافي العمولة = قيمة العمولة − خصم الإدارة"
        onPrint={() =>
          printTable({
            title: `كشف العمولة ${AR_MONTHS[month]} ${year}`,
            columns: [
              { key: "code", label: "الكود" },
              { key: "name", label: "الاسم" },
              { key: "jobTitle", label: "الوظيفة" },
              { key: "commission", label: "قيمة العمولة" },
              { key: "adminDeduction", label: "خصم الإدارة" },
              { key: "net", label: "الصافي المنصرف" },
            ],
            data: visible,
          })
        }
      />
      {!isEmployeePortal ? <PayrollSubnav /> : null}
      {!isEmployeePortal ? <PayrollDemoBar periodKey={periodKey} /> : null}
      <div className="flex gap-3">
        <div>
          <Label className="text-xs">الشهر</Label>
          <select className="flex h-9 w-32 rounded-md border bg-background px-2 text-sm" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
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
      <IslamCommissionSheet
        rows={visible}
        canEdit={!isEmployeePortal}
        selectedId={selectedId}
        onSelect={setSelectedId}
        monthLabel={AR_MONTHS[month]}
        year={year}
        onPatch={(id, patch) => setRows((prev) => prev.map((r) => (r.id === id ? recomputeCommission({ ...r, ...patch, periodKey }) : r)))}
      />
    </div>
  );
}
