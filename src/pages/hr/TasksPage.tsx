import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/StatusBadge";
import { printTable } from "@/lib/printUtils";
import { useAuth } from "@/hooks/useAuth";
import {
  loadHrTasks,
  saveHrTasks,
  DEFAULT_HR_TASKS,
  type HrTaskRow,
  taskAssigneeLabel,
  taskVisibleToEmployee,
  taskVisibleOnBranchOrWarehouse,
} from "@/lib/hrTasksStorage";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { Pencil } from "lucide-react";

const priorityLabel: Record<HrTaskRow["priority"], string> = {
  high: "عالية",
  medium: "متوسطة",
  low: "منخفضة",
};

export default function TasksPage() {
  const navigate = useNavigate();
  const { isAdmin, isHrStaff, isEmployeePortal, employeeId, employeeName } = useAuth();
  const canAssign = isAdmin || isHrStaff;
  const [rows, setRows] = useState<HrTaskRow[]>(() => loadHrTasks(DEFAULT_HR_TASKS));
  const [filterBranch, setFilterBranch] = useState<string>("all");
  const [filterWarehouse, setFilterWarehouse] = useState<string>("all");

  const warehouses = useMemo(() => loadWarehouses().filter((w) => w.isActive !== false), []);
  const branches = useMemo(() => {
    const set = new Set<string>();
    for (const w of warehouses) set.add((w.location || "").trim() || "فرع غير محدد");
    for (const r of rows) if (r.branchName) set.add(r.branchName);
    return [...set].sort((a, b) => a.localeCompare(b, "ar"));
  }, [warehouses, rows]);

  useEffect(() => {
    saveHrTasks(rows);
  }, [rows]);

  const visibleRows = useMemo(() => {
    let list = rows;
    if (isEmployeePortal && employeeId) {
      const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === employeeId);
      const wh = emp?.assignedWarehouseId
        ? warehouses.find((w) => w.id === emp.assignedWarehouseId)
        : undefined;
      const branchName = wh ? (wh.location || "").trim() || "فرع غير محدد" : undefined;
      list = rows.filter(
        (r) =>
          taskVisibleToEmployee(r, employeeId) ||
          taskVisibleOnBranchOrWarehouse(r, {
            employeeId,
            warehouseId: emp?.assignedWarehouseId,
            branchName,
          })
      );
    }
    if (filterBranch !== "all") {
      list = list.filter((r) => r.branchName === filterBranch);
    }
    if (filterWarehouse !== "all") {
      list = list.filter((r) => r.warehouseId === filterWarehouse);
    }
    return list;
  }, [rows, isEmployeePortal, employeeId, filterBranch, filterWarehouse, warehouses]);

  const columns = [
    { key: "title", label: "المهمة" },
    {
      key: "branchName",
      label: "الفرع",
      render: (_: unknown, row: HrTaskRow) => row.branchName || "—",
    },
    {
      key: "warehouseName",
      label: "المخزن",
      render: (_: unknown, row: HrTaskRow) => row.warehouseName || "—",
    },
    {
      key: "assigneeName",
      label: "المكلّفون",
      render: (_: unknown, row: HrTaskRow) => (
        <span className="text-sm whitespace-normal break-words max-w-[14rem] inline-block">
          {taskAssigneeLabel(row)}
        </span>
      ),
    },
    { key: "dueDate", label: "تاريخ التسليم" },
    {
      key: "window",
      label: "الجدولة",
      render: (_: unknown, row: HrTaskRow) => (
        <div className="text-[11px] text-muted-foreground leading-5">
          <div>من: {row.startAt ? row.startAt.slice(0, 16) : "—"}</div>
          <div>إلى: {row.endAt ? row.endAt.slice(0, 16) : "—"}</div>
          <div>ساعات: {row.estimatedHours ?? "—"}</div>
          <div>مكان: {row.locationName || row.startLocationName || "—"}</div>
          {row.secondmentFromNames?.length ? (
            <div>انتداب من: {row.secondmentFromNames.join("، ")}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "priority",
      label: "الأولوية",
      render: (v: HrTaskRow["priority"]) => priorityLabel[v],
    },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => <StatusBadge status={v} />,
    },
    { key: "assignedBy", label: "مُسندة بواسطة" },
    {
      key: "progressTimeline",
      label: "تتبع التنفيذ",
      render: (_: unknown, row: HrTaskRow) => (
        <div className="text-[11px] leading-5 text-muted-foreground">
          <div>استلام: {row.receivedAt || "—"}</div>
          <div>بدء: {row.startedAt || "—"}</div>
          <div>انتهاء: {row.completedAt || "—"}</div>
        </div>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: HrTaskRow) => (
        <div className="flex flex-wrap gap-1">
          {canAssign && (
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate(`/hr/tasks/${row.id}/edit`)}>
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          {canAssign && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setRows((prev) =>
                    prev.map((r) =>
                      r.id === row.id
                        ? {
                            ...r,
                            status: "in_progress",
                            receivedAt: r.receivedAt || new Date().toLocaleString("ar-EG"),
                            startedAt: r.startedAt || new Date().toLocaleString("ar-EG"),
                          }
                        : r
                    )
                  )
                }
              >
                جاري
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setRows((prev) =>
                    prev.map((r) =>
                      r.id === row.id
                        ? {
                            ...r,
                            status: "completed",
                            receivedAt: r.receivedAt || new Date().toLocaleString("ar-EG"),
                            startedAt: r.startedAt || new Date().toLocaleString("ar-EG"),
                            completedAt: new Date().toLocaleString("ar-EG"),
                          }
                        : r
                    )
                  )
                }
              >
                إغلاق
              </Button>
            </>
          )}
          {!canAssign && employeeId && taskVisibleToEmployee(row, employeeId) && row.status !== "completed" && (
            <>
              {row.status === "pending" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setRows((prev) =>
                      prev.map((r) =>
                        r.id === row.id
                          ? {
                              ...r,
                              status: "received",
                              receivedAt: new Date().toLocaleString("ar-EG"),
                            }
                          : r
                      )
                    )
                  }
                >
                  تم الاستلام
                </Button>
              )}
              {row.status === "received" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setRows((prev) =>
                      prev.map((r) =>
                        r.id === row.id
                          ? {
                              ...r,
                              status: "in_progress",
                              startedAt: new Date().toLocaleString("ar-EG"),
                            }
                          : r
                      )
                    )
                  }
                >
                  تم البدء
                </Button>
              )}
              {row.status === "in_progress" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setRows((prev) =>
                      prev.map((r) =>
                        r.id === row.id
                          ? {
                              ...r,
                              status: "completed",
                              completedAt: new Date().toLocaleString("ar-EG"),
                            }
                          : r
                      )
                    )
                  }
                >
                  تم الانتهاء
                </Button>
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEmployeePortal ? "مهامي" : "توزيع مهام العاملين"}
        subtitle={
          isEmployeePortal
            ? `عرض مهامك ومهام فرعك/مخزنك (${employeeName || ""})`
            : "العنوان يظهر الفرع — التفاصيل تربط بالمخزن — الموظفون يظهرون على حساب الفرع/المخزن"
        }
        actionLabel={canAssign ? "إسناد مهمة" : undefined}
        onAction={canAssign ? () => navigate("/hr/tasks/new") : undefined}
        onPrint={() => printTable({ title: isEmployeePortal ? "مهامي" : "توزيع مهام العاملين", columns, data: visibleRows })}
      />

      {canAssign && (
        <div className="flex flex-wrap gap-4">
          <div className="space-y-1 min-w-[180px]">
            <Label className="text-xs">تصفية بالفرع</Label>
            <Select value={filterBranch} onValueChange={setFilterBranch}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل الفروع</SelectItem>
                {branches.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 min-w-[180px]">
            <Label className="text-xs">تصفية بالمخزن</Label>
            <Select value={filterWarehouse} onValueChange={setFilterWarehouse}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل المخازن</SelectItem>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      <DataTable columns={columns} data={visibleRows} />
    </div>
  );
}
