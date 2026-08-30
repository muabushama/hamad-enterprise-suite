import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { printTable } from "@/lib/printUtils";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import {
  loadAnnualIncentives,
  loadAnnualPool,
  loadPayrollIslamSettings,
  saveAnnualIncentives,
  saveAnnualPool,
  type AnnualBonusPool,
  type AnnualIncentiveRow,
} from "@/lib/payrollIslamStorage";
import { computeIslamAnnualBonus, fmtMoney, n } from "@/lib/islamPayrollEngine";
import { IslamAnnualSheet } from "@/components/hr/IslamPayrollSheets";
import { PayrollSubnav } from "@/components/hr/PayrollSubnav";
import { PayrollDemoBar } from "@/components/hr/PayrollDemoBar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function PayrollAnnualPage() {
  const location = useLocation();
  const { isEmployeePortal, employeeId } = useAuth();
  const [year, setYear] = useState(new Date().getFullYear());
  const [rows, setRows] = useState<AnnualIncentiveRow[]>(() => loadAnnualIncentives(year));
  const [pool, setPool] = useState<AnnualBonusPool>(() => loadAnnualPool());

  useEffect(() => {
    setRows(loadAnnualIncentives(year));
    setPool(loadAnnualPool());
    const refresh = () => {
      setRows(loadAnnualIncentives(year));
      setPool(loadAnnualPool());
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, [location.pathname, year]);

  useEffect(() => {
    saveAnnualIncentives(rows, year);
  }, [rows, year]);

  const visible = useMemo(() => {
    if (isEmployeePortal && employeeId) return rows.filter((r) => r.id === employeeId);
    return rows;
  }, [rows, isEmployeePortal, employeeId]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="الحوافز والمنح والمكافآت والأرباح السنوية"
        subtitle="الحصة = القيمة ÷ أشهر التقسيم — الصرف خلال 12 شهراً = الحصة × نسبة الاحتفاظ (من الإعدادات)"
        onPrint={() =>
          printTable({
            title: `الحوافز السنوية ${year}`,
            columns: [
              { key: "code", label: "الكود" },
              { key: "name", label: "الاسم" },
              { key: "performanceRate", label: "معدل الأداء %" },
              { key: "bonusAmount", label: "القيمة" },
              { key: "monthlyShare", label: "الحصة الشهرية" },
              { key: "twelveMonthPayout", label: "خلال 12 شهراً" },
            ],
            data: visible,
          })
        }
      />
      {!isEmployeePortal ? <PayrollSubnav /> : null}
      {!isEmployeePortal ? (
        <PayrollDemoBar periodKey={`${year}-${String(new Date().getMonth() + 1).padStart(2, "0")}`} />
      ) : null}
      <div>
        <Label className="text-xs">السنة</Label>
        <Input className="w-28" type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || year)} />
      </div>
      <IslamAnnualSheet
        pool={pool}
        canEdit={!isEmployeePortal}
        rows={visible}
        onPool={(patch) => {
          const next = { ...pool, ...patch };
          const settings = loadPayrollIslamSettings();
          const c = computeIslamAnnualBonus(n(next.bonusAmount), {
            splitMonths: settings.annualSplitMonths,
            retention: settings.annualRetention,
          });
          const saved = { ...next, monthlyShare: fmtMoney(c.monthlyShare), twelveMonthPayout: fmtMoney(c.twelveMonthPayout) };
          setPool(saved);
          saveAnnualPool(saved);
        }}
        onPatch={(id, patch) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))}
      />
    </div>
  );
}
