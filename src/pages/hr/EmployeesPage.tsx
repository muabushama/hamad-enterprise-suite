import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Eye, Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadEmployees,
  saveEmployees,
  ERP_EMPLOYEES_CHANGED_EVENT,
  type StoredEmployee,
} from "@/lib/employeesStorage";
import { payslipRowForEmployee, removeEmployeePayrollRow } from "@/lib/payrollEmployeeSync";
import { ERP_CLOUD_SYNC_EVENT, flushCloudSyncNow, pushEmptyHrKeys } from "@/lib/cloudSync";
import { refreshHrFromServer, useHrServerRefresh } from "@/lib/hrDirectFetch";
import { currentPeriodKey, ERP_PAYROLL_CHANGED_EVENT } from "@/lib/payrollStorage";
import { ERP_GOOGLE_PAYROLL_EVENT, loadGooglePayrollRun } from "@/lib/googlePayrollStorage";
import { getGooglePayrollFocusPeriod, installGooglePayrollLiveSync } from "@/lib/googlePayrollSync";
import { employeeMatchesPayrollCode } from "@/lib/payrollRowMatch";
import { dailySalaryOf } from "@/lib/employeeSalaryLedger";
import { fmtMoney } from "@/lib/islamPayrollEngine";
import { wipeHrOperationalData } from "@/lib/systemDataBackup";
import { useAuth } from "@/hooks/useAuth";

function employeeListSalary(emp: StoredEmployee): string {
  const periods = [getGooglePayrollFocusPeriod(), currentPeriodKey()].filter(Boolean);
  const unique = [...new Set(periods)];
  for (const periodKey of unique) {
    const grow = loadGooglePayrollRun(periodKey)?.rows.find(
      (row) => row.employeeId === emp.id || row.id === emp.id || employeeMatchesPayrollCode(emp, row.code),
    );
    const fromGoogle = String(grow?.computed?.baseSalary || grow?.baseSalary || "").trim();
    if (fromGoogle) return fromGoogle;
  }
  for (const periodKey of unique) {
    const slip = String(payslipRowForEmployee(emp.id, periodKey)?.baseSalary || "").trim();
    if (slip) return slip;
  }
  return String(emp.salary || "").trim();
}

export default function EmployeesPage() {
  const navigate = useNavigate();
  const { isAdmin, isHrStaff, isEmployeePortal } = useAuth();
  const canSyncGoogle = (isAdmin || isHrStaff) && !isEmployeePortal;

  useEffect(() => {
    if (canSyncGoogle) installGooglePayrollLiveSync();
  }, [canSyncGoogle]);
  const [employees, setEmployees] = useState<StoredEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<StoredEmployee | null>(null);
  const [wipingHr, setWipingHr] = useState(false);

  const wipeHrForCleanTrial = async () => {
    if (
      !window.confirm(
        "تصفير كل بيانات الموارد البشرية؟\nهيتشال الموظفون والحضور والإجازات والمرتبات 1 و2.\nربط Google وحسابات الدخول الإدارية تفضل.",
      )
    ) {
      return;
    }
    setWipingHr(true);
    try {
      wipeHrOperationalData();
      await pushEmptyHrKeys();
      await flushCloudSyncNow();
      toast.success("اتصفّرت بيانات الموارد البشرية. الصفحة هتتحدث…");
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تصفير بيانات الموارد البشرية");
      setWipingHr(false);
    }
  };

  const reload = useCallback(() => setEmployees(loadEmployees([])), []);

  const afterServerRefresh = useCallback((ok: boolean) => {
    reload();
    setLoading(false);
    if (!ok && loadEmployees([]).length === 0) {
      setLoadError("تعذر جلب الموظفين من السحابة");
    } else if (ok) {
      setLoadError(null);
    }
  }, [reload]);

  useHrServerRefresh(true, afterServerRefresh);

  const retryLoad = useCallback(async () => {
    setLoading(true);
    try {
      await refreshHrFromServer();
      afterServerRefresh(true);
    } catch {
      afterServerRefresh(false);
    }
  }, [afterServerRefresh]);

  useEffect(() => {
    const onSync = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      reload();
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, onSync);
    window.addEventListener(ERP_EMPLOYEES_CHANGED_EVENT, reload);
    window.addEventListener(ERP_PAYROLL_CHANGED_EVENT, reload);
    window.addEventListener(ERP_GOOGLE_PAYROLL_EVENT, reload);
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, onSync);
      window.removeEventListener(ERP_EMPLOYEES_CHANGED_EVENT, reload);
      window.removeEventListener(ERP_PAYROLL_CHANGED_EVENT, reload);
      window.removeEventListener(ERP_GOOGLE_PAYROLL_EVENT, reload);
      window.removeEventListener("focus", reload);
    };
  }, [reload]);

  const listRows = employees.map((emp) => {
    const salary = employeeListSalary(emp);
    const daily = dailySalaryOf(salary);
    return { ...emp, salary, dailySalary: daily > 0 ? fmtMoney(daily) : "—" };
  });

  const columns = [
    { key: "id", label: "كود الموظف" },
    {
      key: "name",
      label: "الاسم",
      render: (v: string) => (
        <span className="whitespace-normal break-words min-w-[8rem] max-w-[18rem] inline-block">
          {v}
        </span>
      ),
    },
    { key: "department", label: "القسم" },
    { key: "position", label: "الوظيفة" },
    { key: "phone", label: "الهاتف" },
    { key: "salary", label: "الراتب (ج.م)" },
    { key: "dailySalary", label: "اليومي (÷30)" },
    {
      key: "loginEmail",
      label: "بريد الدخول",
      render: (v: string) => (
        <span className="font-mono text-xs" dir="ltr">
          {v || "—"}
        </span>
      ),
    },
    { key: "joinDate", label: "تاريخ التعيين" },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => <StatusBadge status={v} />,
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: StoredEmployee) => (
        <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            onClick={() => navigate(`/hr/employees/${row.id}`)}
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-info"
            onClick={() => navigate(`/hr/employees/${row.id}/edit`)}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-destructive"
            onClick={() => {
              setDeleteItem(row);
              setDeleteOpen(true);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="الموظفين"
        subtitle="بيانات الموظفين وبريد وكلمة مرور الدخول لبوابة الموظف — الإضافة والتعديل في صفحة كاملة"
        actionLabel="موظف جديد"
        onAction={() => navigate("/hr/employees/new")}
        onPrint={() =>
          printTable({ title: "الموظفين", columns, data: listRows })
        }
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => navigate("/hr/employees/departments")}>
          هيكل الأقسام والفروع
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate("/hr/employees/shifts")}>
          الشيفتات
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate("/hr/employees/holidays")}>
          الأعياد والإجازات الرسمية
        </Button>
        {isAdmin && (
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/accounts")}>
            حسابات وصلاحيات الدخول
          </Button>
        )}
        {isAdmin ? (
          <Button variant="destructive" size="sm" onClick={() => void wipeHrForCleanTrial()} disabled={wipingHr}>
            {wipingHr ? "جارٍ التصفير…" : "تصفير بيانات الموارد البشرية"}
          </Button>
        ) : null}
      </div>
      {loadError ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <span>{loadError}</span>
          <Button variant="outline" size="sm" onClick={() => void retryLoad()} disabled={loading}>
            إعادة المحاولة
          </Button>
        </div>
      ) : null}
      <DataTable
        columns={columns}
        data={listRows}
        emptyMessage={loading ? "جارٍ جلب الموظفين…" : "لا توجد بيانات"}
        onRowClick={(row) => navigate(`/hr/employees/${row.id}`)}
      />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="حذف الموظف"
        description="هيتم حذف الموظف من القائمة ومن كشف المرتبات في السيستم. لو صفّه لسه في شيت جوجل، لوّن الصف بالأحمر في الشيت واضغط «حذف نهائي» في رفع شيت المرتبات عشان يتمسح من الشيت كمان."
        onConfirm={() => {
          if (!deleteItem) return;
          removeEmployeePayrollRow(deleteItem);
          const next = employees.filter((item) => item.id !== deleteItem.id);
          setEmployees(next);
          if (!saveEmployees(next)) {
            toast.error("الموظف اتشال من الشيت، لكن حفظ القائمة فشل لأن التخزين المحلي ممتلئ.");
            setDeleteItem(null);
            return;
          }
          toast.success("تم حذف الموظف من السيستم");
          setDeleteItem(null);
        }}
      />
    </div>
  );
}
