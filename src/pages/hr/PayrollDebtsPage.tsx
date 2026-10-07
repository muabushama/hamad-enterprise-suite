import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { PayrollDebtsPanel } from "@/components/hr/PayrollAdminPanels";
import { applyDebtInstallmentsToPayroll, currentPeriodKey } from "@/lib/payrollStorage";

export default function PayrollDebtsPage() {
  const { isEmployeePortal, employeeName, hrStaffName, displayEmail } = useAuth();
  if (isEmployeePortal) return <Navigate to="/hr/payroll" replace />;
  const actor = employeeName || hrStaffName || displayEmail || "user";

  return (
    <div className="space-y-5">
      <PageHeader
        title="المديونيات والسلف"
        subtitle="طلبات السلف وجداول السداد وأقساط المديونية على المرتب"
      />
      <PayrollDebtsPanel
        canEdit
        actor={actor}
        onChanged={() => applyDebtInstallmentsToPayroll(currentPeriodKey(), true)}
      />
    </div>
  );
}
