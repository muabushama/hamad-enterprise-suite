import { useEffect, useState } from "react";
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
  DEFAULT_EMPLOYEES,
  type StoredEmployee,
} from "@/lib/employeesStorage";
import { removeEmployeePayrollRow } from "@/lib/payrollEmployeeSync";
import { ERP_CLOUD_SYNC_EVENT, flushCloudSyncNow, pushEmptyHrKeys } from "@/lib/cloudSync";
import { wipeHrOperationalData } from "@/lib/systemDataBackup";
import { useAuth } from "@/hooks/useAuth";

export default function EmployeesPage() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const [employees, setEmployees] = useState<StoredEmployee[]>(() =>
    loadEmployees(DEFAULT_EMPLOYEES)
  );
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

  useEffect(() => {
    const reload = () => setEmployees(loadEmployees(DEFAULT_EMPLOYEES));
    const onSync = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      reload();
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, onSync);
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, onSync);
      window.removeEventListener("focus", reload);
    };
  }, []);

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
          printTable({ title: "الموظفين", columns, data: employees })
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
      <DataTable
        columns={columns}
        data={employees}
        onRowClick={(row) => navigate(`/hr/employees/${row.id}`)}
      />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="حذف الموظف"
        description="هيتم حذف الموظف من القائمة، ويتشال صفّه من شيت المرتبات عن طريق الكود بتاعه."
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
          toast.success("تم حذف الموظف وصفه من شيت المرتبات");
          setDeleteItem(null);
        }}
      />
    </div>
  );
}
