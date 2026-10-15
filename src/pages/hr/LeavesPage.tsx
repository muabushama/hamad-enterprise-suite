import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Check, X, CalendarClock, Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { useAuth } from "@/hooks/useAuth";
import {
  ERP_LEAVES_CHANGED_EVENT,
  loadLeaves,
  persistLeaves,
  isArchivedLeaveStatus,
  leaveTimerLabel,
  leaveIdEq,
  newLeaveId,
  type LeaveId,
  type LeaveRecord,
} from "@/lib/leavesStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { loadHrPolicy } from "@/lib/hrPolicyStorage";
import { Card, CardContent } from "@/components/ui/card";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { computeLeaveBalance, DEFAULT_ANNUAL_LEAVE_DAYS } from "@/lib/leaveBalance";
import { loadLeaveTypes, DEFAULT_LEAVE_TYPES, isTimeOffLeaveName, isEmployeeHiddenLeaveName } from "@/lib/leaveTypesStorage";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

function remainingForEmployee(leaves: LeaveRecord[], eid: string, emp?: { annualLeaveDays?: number; joinDate?: string }) {
  return computeLeaveBalance(emp || { annualLeaveDays: DEFAULT_ANNUAL_LEAVE_DAYS, joinDate: "" }, leaves, eid).remaining;
}

type LeaveForm = {
  employeeId: string;
  type: string;
  from: string;
  to: string;
  reason: string;
};

export default function LeavesPage() {
  const navigate = useNavigate();
  const { isEmployeePortal, isAdmin, isHrStaff, employeeId, employeeName } = useAuth();
  const [leaves, setLeaves] = useState(loadLeaves);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<LeaveRecord | null>(null);
  const [form, setForm] = useState<LeaveForm>({
    employeeId: "",
    type: "إجازة",
    from: "",
    to: "",
    reason: "",
  });
  const [deleteLeaveId, setDeleteLeaveId] = useState<LeaveId | null>(null);

  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);

  const commitLeaves = useCallback((updater: (prev: LeaveRecord[]) => LeaveRecord[]) => {
    setLeaves((prev) => {
      persistLeaves(updater(prev));
      return loadLeaves();
    });
  }, []);

  useEffect(() => {
    const refresh = () => setLeaves(loadLeaves());
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_LEAVES_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_LEAVES_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const myId = employeeId ?? "";
  const myEmp = employees.find((e) => e.id === myId);
  const myBalance = myId
    ? computeLeaveBalance(myEmp || { annualLeaveDays: DEFAULT_ANNUAL_LEAVE_DAYS, joinDate: "" }, leaves, myId)
    : null;
  const adminMode = (isAdmin || isHrStaff) && !isEmployeePortal;
  const leaveTypes = useMemo(() => loadLeaveTypes(DEFAULT_LEAVE_TYPES), []);

  const visibleLeaves = useMemo(() => {
    if (isEmployeePortal && myId) return leaves.filter((l) => l.employeeId === myId);
    return leaves;
  }, [leaves, isEmployeePortal, myId]);

  const setStatus = (id: LeaveId, status: LeaveRecord["status"]) => {
    commitLeaves((prev) => prev.map((l) => (leaveIdEq(l.id, id) ? { ...l, status } : l)));
    toast.success("تم تحديث حالة الطلب");
  };

  const resetForm = () => {
    setEditItem(null);
    setForm({
      employeeId: isEmployeePortal ? myId : employees[0]?.id ?? "",
      type: "إجازة",
      from: "",
      to: "",
      reason: "",
    });
  };

  const openEdit = (row: LeaveRecord) => {
    setEditItem(row);
    setForm({
      employeeId: row.employeeId,
      type: row.type,
      from: row.from,
      to: row.to,
      reason: row.reason ?? "",
    });
    setOpen(true);
  };

  const handleSubmit = () => {
    if (!form.from || !form.to) {
      toast.error("حدد تاريخ البداية والنهاية");
      return;
    }
    if (!form.reason.trim()) {
      toast.error("يرجى كتابة سبب الإجازة");
      return;
    }
    const targetEmployeeId = isEmployeePortal ? myId : form.employeeId;
    const targetEmployee = employees.find((e) => e.id === targetEmployeeId);
    const targetEmployeeName = isEmployeePortal ? employeeName : targetEmployee?.name;

    if (!targetEmployeeId || !targetEmployeeName) {
      toast.error("اختر موظف صحيح لإتمام الطلب");
      return;
    }

    const days =
      Math.ceil((new Date(form.to).getTime() - new Date(form.from).getTime()) / 86400000) + 1;

    if (days <= 0) {
      toast.error("تاريخ النهاية يجب أن يكون بعد أو يساوي تاريخ البداية");
      return;
    }

    const category: LeaveRecord["category"] = isTimeOffLeaveName(form.type) ? "time_off" : "leave";

    if (editItem) {
      commitLeaves((prev) =>
        prev.map((l) =>
          leaveIdEq(l.id, editItem.id)
            ? {
                ...l,
                employeeId: targetEmployeeId,
                employeeName: targetEmployeeName,
                type: form.type,
                from: form.from,
                to: form.to,
                days,
                reason: form.reason.trim(),
                category,
              }
            : l
        )
      );
      toast.success("تم تعديل طلب الإجازة");
    } else {
      const pol = loadHrPolicy();
      const pendingCount = leaves.filter((l) => l.status === "pending").length;
      if (pendingCount >= pol.maxPendingLeaveRequests) {
        toast.error("تجاوز النظام الحد المسموح للطلبات المعلّقة — راجع سياسة الإجازات");
        return;
      }
      commitLeaves((prev) => [
        {
          id: newLeaveId(),
          employeeId: targetEmployeeId,
          employeeName: targetEmployeeName,
          type: form.type,
          from: form.from,
          to: form.to,
          days,
          status: "pending" as const,
          reason: form.reason.trim(),
          category,
        },
        ...prev,
      ]);
      toast.success("تم تقديم طلب الإجازة");
    }

    setOpen(false);
    resetForm();
  };

  const adminColumns = [
    { key: "id", label: "رقم الطلب" },
    {
      key: "employeeName",
      label: "الموظف",
      render: (_: unknown, row: LeaveRecord) => (
        <div className="text-sm font-medium">{row.employeeName}</div>
      ),
    },
    {
      key: "type",
      label: "نوع الإجازة",
      render: (_: unknown, row: LeaveRecord) => (
        <Select
          value={row.type}
          onValueChange={(v) => {
            const t = leaveTypes.find((x) => x.name === v);
            commitLeaves((prev) =>
              prev.map((l) =>
                leaveIdEq(l.id, row.id)
                  ? {
                      ...l,
                      type: v,
                      category:
                        (t && (t.kind === "early_leave" || t.kind === "lateness")) || isTimeOffLeaveName(v)
                          ? "time_off"
                          : "leave",
                    }
                  : l,
              ),
            );
            toast.success("تم تغيير نوع الإجازة");
          }}
        >
          <SelectTrigger className="h-8 w-[170px]" onClick={(e) => e.stopPropagation()}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {leaveTypes.filter((t) => t.active).map((t) => (
              <SelectItem key={t.id} value={t.name}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    { key: "from", label: "من" },
    { key: "to", label: "إلى" },
    {
      key: "days",
      label: "المدة",
      render: (_: unknown, row: LeaveRecord) => leaveTimerLabel(row) || row.days,
    },
    {
      key: "reason",
      label: "السبب",
      render: (_: unknown, row: LeaveRecord) => (
        <span className="text-xs text-muted-foreground line-clamp-2 max-w-[220px]">
          {row.reason?.trim() ? row.reason : "—"}
        </span>
      ),
    },
    {
      key: "payType",
      label: "طريقة الراتب",
      render: (_: unknown, row: LeaveRecord) =>
        row.payType === "unpaid"
          ? "غير مدفوعة"
          : row.payType === "deducted"
            ? "محسوبة/خصم"
            : "مدفوعة",
    },
    {
      key: "remaining",
      label: "الأيام المتاحة",
      render: (_: unknown, row: LeaveRecord) => {
        const emp = employees.find((e) => e.id === row.employeeId);
        const rem = remainingForEmployee(leaves, row.employeeId, emp);
        return <span className="font-medium tabular-nums">{rem.toLocaleString("ar-EG", { maximumFractionDigits: 2 })}</span>;
      },
    },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => <StatusBadge status={v} />,
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: LeaveRecord) => (
        <div className="flex flex-wrap gap-1 items-center">
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-success border-success/30"
            onClick={(e) => {
              e.stopPropagation();
              setStatus(row.id, "approved");
            }}
          >
            <Check className="h-3 w-3 ml-1" /> موافقة
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-destructive border-destructive/30"
            onClick={(e) => {
              e.stopPropagation();
              setStatus(row.id, "rejected");
            }}
          >
            <X className="h-3 w-3 ml-1" /> رفض
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={(e) => {
              e.stopPropagation();
              setStatus(row.id, "postponed");
            }}
          >
            <CalendarClock className="h-3 w-3 ml-1" /> تأجيل
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/hr/leaves/${row.id}/edit`);
            }}
          >
            <Edit className="h-3 w-3 ml-1" /> تعديل
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-destructive border-destructive/30"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteLeaveId(row.id);
            }}
          >
            <Trash2 className="h-3 w-3 ml-1" /> حذف
          </Button>
        </div>
      ),
    },
  ];

  const selfColumns = [
    {
      key: "type",
      label: "النوع",
      render: (_: unknown, row: LeaveRecord) =>
        row.category === "time_off" || isTimeOffLeaveName(row.type) ? row.type || "راحة" : "إجازة",
    },
    {
      key: "from",
      label: "المدة / التاريخ",
      render: (_: unknown, row: LeaveRecord) => {
        const timer = leaveTimerLabel(row);
        if (timer) return <span className="font-extrabold">{timer}</span>;
        return `${row.from} → ${row.to}`;
      },
    },
    { key: "to", label: "اليوم", render: (_: unknown, row: LeaveRecord) => row.from },
    { key: "days", label: "الأيام", render: (_: unknown, row: LeaveRecord) => (leaveTimerLabel(row) ? "—" : row.days) },
    {
      key: "reason",
      label: "السبب",
      render: (_: unknown, row: LeaveRecord) => (
        <span className="text-xs text-muted-foreground line-clamp-2 max-w-[200px]">
          {row.reason?.trim() ? row.reason : "—"}
        </span>
      ),
    },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => <StatusBadge status={v} />,
    },
  ];

  const columns = adminMode ? adminColumns : selfColumns;
  const inboxLeaves = visibleLeaves.filter((l) => l.status === "pending");
  const archiveLeaves = visibleLeaves.filter((l) => isArchivedLeaveStatus(l.status));

  return (
    <div className="space-y-6">
      <PageHeader
        title="الإجازات"
        subtitle={
          isEmployeePortal
            ? "تقديم طلباتك ومتابعة حالتها"
            : "إدارة كاملة لطلبات الإجازة (إضافة، تعديل، اعتماد، رفض، تأجيل)"
        }
        actionLabel={isEmployeePortal ? "طلب إجازة / راحة" : "تسجيل طلب (HR)"}
        onAction={() => navigate("/hr/leaves/new")}
        onPrint={() => printTable({ title: "الإجازات", columns, data: visibleLeaves })}
      />

      {isEmployeePortal && myId && myBalance && (
        <Card>
          <CardContent className="pt-6 flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-muted-foreground">الرصيد الافتتاحي: </span>
              <span className="font-bold">{myBalance.opening}</span> يوم
            </div>
            <div>
              <span className="text-muted-foreground">مسحوب: </span>
              <span className="font-bold">{myBalance.used}</span> يوم
            </div>
          </CardContent>
        </Card>
      )}

      {adminMode && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="text-sm text-muted-foreground flex-1">
            قسم HR يمكنه إضافة أو تعديل أو حذف أي طلب، مع قرار الموافقة/الرفض/التأجيل
            ومتابعة الرصيد المتاح لكل موظف.
          </p>
          <Button variant="outline" size="sm" asChild>
            <Link to="/hr/employees/holidays">الأعياد والإجازات الرسمية</Link>
          </Button>
        </div>
      )}

      <Tabs defaultValue="inbox">
        <TabsList>
          <TabsTrigger value="inbox">الطلبات الجارية ({inboxLeaves.length})</TabsTrigger>
          <TabsTrigger value="archive">الأرشيف — مقبول/مرفوض ({archiveLeaves.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="mt-4">
          <DataTable columns={columns} data={inboxLeaves} />
        </TabsContent>
        <TabsContent value="archive" className="mt-4">
          <DataTable columns={columns} data={archiveLeaves} />
        </TabsContent>
      </Tabs>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) resetForm();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editItem ? "تعديل طلب الإجازة" : "طلب إجازة"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {isEmployeePortal ? (
              <div className="rounded-md bg-muted/50 p-3 text-sm">
                <span className="text-muted-foreground">الموظف: </span>
                <span className="font-medium">{employeeName}</span>
              </div>
            ) : (
              <div>
                <Label>الموظف</Label>
                <Select
                  value={form.employeeId}
                  onValueChange={(v) => setForm({ ...form, employeeId: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="اختر موظف" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>نوع الإجازة</Label>
              <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {leaveTypes
                    .filter((t) => t.active && (!isEmployeePortal || !isEmployeeHiddenLeaveName(t.name)))
                    .map((t) => (
                    <SelectItem key={t.id} value={t.name}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>من</Label>
              <Input
                type="date"
                value={form.from}
                onChange={(e) => setForm({ ...form, from: e.target.value })}
              />
            </div>
            <div>
              <Label>إلى</Label>
              <Input
                type="date"
                value={form.to}
                onChange={(e) => setForm({ ...form, to: e.target.value })}
              />
            </div>
            <div>
              <Label>سبب الإجازة</Label>
              <Textarea
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                rows={3}
                placeholder="اكتب سبب الطلب باختصار..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSubmit}>{editItem ? "حفظ التعديل" : "تقديم الطلب"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteLeaveId}
        onOpenChange={(o) => {
          if (!o) setDeleteLeaveId(null);
        }}
        title="تأكيد حذف طلب الإجازة"
        description={
          deleteLeaveId
            ? `هل تريد حذف طلب الإجازة الخاص بـ «${leaves.find((l) => leaveIdEq(l.id, deleteLeaveId))?.employeeName || ""}»؟`
            : ""
        }
        onConfirm={() => {
          if (!deleteLeaveId) return;
          commitLeaves((prev) => prev.filter((l) => !leaveIdEq(l.id, deleteLeaveId)));
          toast.success("تم حذف الطلب");
          setDeleteLeaveId(null);
        }}
      />
    </div>
  );
}
