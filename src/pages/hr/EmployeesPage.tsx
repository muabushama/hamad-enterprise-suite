import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Eye, Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { employeeDeleteBlockers } from "@/lib/referenceGuards";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadEmployees,
  saveEmployees,
  DEFAULT_EMPLOYEES,
  type StoredEmployee,
} from "@/lib/employeesStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { useAuth } from "@/hooks/useAuth";

export default function EmployeesPage() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const [employees, setEmployees] = useState<StoredEmployee[]>(() =>
    loadEmployees(DEFAULT_EMPLOYEES)
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<StoredEmployee | null>(null);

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
      </div>
      <DataTable
        columns={columns}
        data={employees}
        onRowClick={(row) => navigate(`/hr/employees/${row.id}`)}
      />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (!deleteItem) return;
          // الحذف يترك سجلات حضور ومرتبات وإجازات ومهام تشير لموظف غير موجود
          const blockers = employeeDeleteBlockers(deleteItem.id);
          if (blockers.length > 0) {
            toast.error(
              `لا يمكن حذف «${deleteItem.name}» — مرتبط بـ ${blockers.join("، ")}. غيّر حالته إلى «غير نشط» بدلاً من الحذف.`
            );
            setDeleteItem(null);
            return;
          }
          const next = employees.filter((item) => item.id !== deleteItem.id);
          setEmployees(next);
          saveEmployees(next);
          toast.success("تم الحذف بنجاح");
          setDeleteItem(null);
        }}
      />
    </div>
  );
}
