import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormCard } from "@/components/FormCard";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { DEFAULT_EMPLOYEES, employeeWorkLocationIds, loadEmployees } from "@/lib/employeesStorage";
import { loadHrPolicy } from "@/lib/hrPolicyStorage";
import {
  loadLeaves,
  persistLeaves,
  newLeaveId,
  leaveIdEq,
  hoursBetweenTimes,
  applyAdminLeaveEdit,
  leaveAdminNoteText,
  leaveOriginalRequestLabel,
  withLeaveSnapshot,
  type LeaveRecord,
} from "@/lib/leavesStorage";
import {
  loadLeaveTypes,
  DEFAULT_LEAVE_TYPES,
  employeeLeaveTypeNames,
  employeeLeaveTypeDisplayName,
  isBreakLeaveName,
  isPermissionLeaveName,
  isTimeOffLeaveName,
  leaveTypesForRequestKind,
  requestKindOfType,
  type LeaveRequestKind,
} from "@/lib/leaveTypesStorage";
import { computeLeaveBalance, DEFAULT_ANNUAL_LEAVE_DAYS } from "@/lib/leaveBalance";
import { canRequestPermissionHours, summarizeWeeklyPermission } from "@/lib/permissionBalance";
import { logOps } from "@/lib/opsAudit";
import { ShiftBoundTimeField } from "@/components/hr/ShiftBoundTimeField";
import {
  defaultPermissionWindow,
  employeeAssignedLocations,
  employeeAssignedShift,
  formatClock12ar,
  shiftUsualTimes,
} from "@/lib/shiftClock";

type LeaveForm = {
  employeeId: string;
  type: string;
  from: string;
  to: string;
  reason: string;
  payType: "paid" | "unpaid" | "deducted";
  seasonalHolidayId: string;
  hours: string;
};

export default function LeaveFormPage() {
  const navigate = useNavigate();
  const isNew = !!useMatch({ path: "/hr/leaves/new", end: true });
  const editMatch = useMatch({ path: "/hr/leaves/:leaveId/edit", end: true });
  const leaveId = editMatch?.params.leaveId;
  const { isEmployeePortal, employeeId, employeeName, hrStaffName, displayEmail } = useAuth();
  const actor = employeeName || hrStaffName || displayEmail || "user";

  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);
  const policy = useMemo(() => loadHrPolicy(), []);
  const allTypes = useMemo(() => loadLeaveTypes(DEFAULT_LEAVE_TYPES).filter((t) => t.active), []);
  const [requestKind, setRequestKind] = useState<LeaveRequestKind>("leave");
  const typeOptions = useMemo(() => {
    if (isEmployeePortal) {
      const vis = employeeLeaveTypeNames(requestKind);
      return vis.length ? vis : requestKind === "permission" ? ["إذن"] : ["إجازة"];
    }
    const names = leaveTypesForRequestKind(requestKind, false).map((t) => t.name);
    if (requestKind === "leave") names.push("موسمية");
    return names.filter((name, index, arr) => arr.indexOf(name) === index);
  }, [isEmployeePortal, requestKind, allTypes]);

  const [ready, setReady] = useState(false);
  const [form, setForm] = useState<LeaveForm>({
    employeeId: "",
    type: "إجازة",
    from: "",
    to: "",
    reason: "",
    payType: "paid",
    seasonalHolidayId: "",
    hours: "",
  });
  const [daysValue, setDaysValue] = useState("");
  const [openTimer, setOpenTimer] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(30);
  const [fromTime, setFromTime] = useState("");
  const [toTime, setToTime] = useState("");
  const [existingRow, setExistingRow] = useState<LeaveRecord | null>(null);

  const targetEmpId = isEmployeePortal ? employeeId || "" : form.employeeId;
  const assignedShift = useMemo(() => employeeAssignedShift(targetEmpId), [targetEmpId]);
  const assignedLocations = useMemo(() => employeeAssignedLocations(targetEmpId), [targetEmpId]);
  const usualTimes = useMemo(() => shiftUsualTimes(assignedShift, 30), [assignedShift]);
  const weeklyPermission = useMemo(
    () => summarizeWeeklyPermission(targetEmpId, form.from || new Date().toISOString().slice(0, 10), undefined, leaveId),
    [targetEmpId, form.from, leaveId],
  );

  useEffect(() => {
    if (isNew) {
      const empId = isEmployeePortal ? employeeId || "" : employees[0]?.id || "";
      const today = new Date().toISOString().slice(0, 10);
      const window = defaultPermissionWindow(employeeAssignedShift(empId));
      setForm((f) => ({
        ...f,
        employeeId: empId,
        from: today,
        to: today,
      }));
      setFromTime(window.fromTime);
      setToTime(window.toTime);
      setExistingRow(null);
      setReady(true);
      return;
    }
    const row = loadLeaves().find((x) => leaveIdEq(x.id, leaveId));
    if (!row) {
      toast.error("طلب الإجازة غير موجود");
      navigate("/hr/leaves", { replace: true });
      return;
    }
    setExistingRow(row);
    setRequestKind(requestKindOfType(row.type));
    setForm({
      employeeId: row.employeeId,
      type: isEmployeePortal ? employeeLeaveTypeDisplayName(row.type) : row.type,
      from: row.from,
      to: row.to,
      reason: row.reason || "",
      payType: row.payType || "paid",
      seasonalHolidayId: row.seasonalHolidayId || "",
      hours: row.hours ? String(row.hours) : "",
    });
    setDaysValue(String(row.days || ""));
    setOpenTimer(Boolean(row.openTimer));
    setTimerMinutes(row.timerMinutes || (row.hours ? Math.round(row.hours * 60) : 30));
    const window = defaultPermissionWindow(employeeAssignedShift(row.employeeId));
    setFromTime(row.fromTime || window.fromTime);
    setToTime(row.toTime || window.toTime);
    setReady(true);
  }, [isNew, leaveId, navigate, isEmployeePortal, employeeId, employees]);

  const applySeasonalHoliday = (id: string) => {
    const h = policy.companyHolidays.find((x) => x.id === id);
    if (!h) return;
    setForm((f) => ({
      ...f,
      type: "موسمية",
      seasonalHolidayId: h.id,
      from: h.startDate,
      to: h.endDate,
      reason: f.reason.trim() ? f.reason : `إجازة موسمية: ${h.name}`,
    }));
  };

  const save = () => {
    const targetEmployeeId = isEmployeePortal ? employeeId || "" : form.employeeId;
    const emp = employees.find((e) => e.id === targetEmployeeId);
    const targetEmployeeName = isEmployeePortal ? employeeName : emp?.name;

    if (!targetEmployeeId || !targetEmployeeName) {
      toast.error("اختر موظفاً صحيحاً");
      return;
    }
    const permission = isPermissionLeaveName(form.type) || requestKind === "permission";
    const breakOff = isBreakLeaveName(form.type);
    const timeOff = permission || breakOff || isTimeOffLeaveName(form.type);
    const today = new Date().toISOString().slice(0, 10);
    const from = permission ? form.from || today : timeOff && isEmployeePortal ? today : form.from;
    const to = permission ? form.from || today : timeOff && isEmployeePortal ? today : form.to;
    if (!from || !to) {
      toast.error(permission ? "حدد يوم الإذن" : timeOff ? "اختَر مدة التايمر" : "حدد تاريخ البداية والنهاية");
      return;
    }
    if (permission) {
      if (!fromTime || !toTime) {
        toast.error("اختَر من الساعة إلى الساعة");
        return;
      }
      if (hoursBetweenTimes(fromTime, toTime) <= 0) {
        toast.error("ساعة النهاية لازم تكون بعد ساعة البداية");
        return;
      }
      if (!form.reason.trim()) {
        toast.error("سبب الإذن مطلوب");
        return;
      }
    }
    if (!timeOff && !form.reason.trim()) {
      toast.error("سبب الإجازة مطلوب");
      return;
    }
    if (breakOff && isEmployeePortal && !openTimer && timerMinutes <= 0) {
      toast.error("اختَر مدة التايمر أو تايمر مفتوح");
      return;
    }

    const days =
      Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1;
    const finalDays = !isEmployeePortal && Number(daysValue) > 0 ? Number(daysValue) : days;
    if (!timeOff && finalDays <= 0) {
      toast.error("تاريخ النهاية يجب أن يكون بعد أو يساوي البداية");
      return;
    }

    const hoursNum = permission
      ? hoursBetweenTimes(fromTime, toTime)
      : breakOff && isEmployeePortal
        ? openTimer ? 0 : timerMinutes / 60
        : Number(form.hours) || 0;
    const category: LeaveRecord["category"] = timeOff ? "time_off" : "leave";

    if (!timeOff) {
      const balance = computeLeaveBalance(
        emp || { annualLeaveDays: DEFAULT_ANNUAL_LEAVE_DAYS, joinDate: "" },
        loadLeaves().filter((l) => !leaveIdEq(l.id, leaveId)),
        targetEmployeeId,
      );
      if (finalDays > balance.remaining + 1e-9) {
        toast.error(`الرصيد المتاح ${balance.remaining.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} يوم فقط`);
        return;
      }
    }
    if (permission) {
      const gate = canRequestPermissionHours(targetEmployeeId, from, hoursNum, loadLeaves(), leaveId);
      if (!gate.ok) {
        toast.error(`رصيد الأذون الأسبوعي نفد — المتبقي ${gate.remainingHours.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} ساعة`);
        return;
      }
    }
    const reason = form.reason.trim() || (breakOff ? (openTimer ? "راحة — تايمر مفتوح" : `راحة — ${timerMinutes} دقيقة`) : "");
    const timerFields = breakOff
      ? {
          openTimer: isEmployeePortal ? openTimer : Boolean(openTimer && !hoursNum),
          timerMinutes: isEmployeePortal && !openTimer ? timerMinutes : undefined,
          fromTime: undefined,
          toTime: undefined,
        }
      : permission
        ? {
            openTimer: false,
            timerMinutes: undefined,
            fromTime,
            toTime,
          }
        : { openTimer: false, timerMinutes: undefined, fromTime: undefined, toTime: undefined };

    const rows = loadLeaves();
    const storedType = isEmployeePortal && !timeOff ? "إجازة" : form.type;
    if (isNew) {
      const next = withLeaveSnapshot({
        id: newLeaveId(),
        employeeId: targetEmployeeId,
        employeeName: targetEmployeeName,
        type: storedType,
        from,
        to,
        days: timeOff ? 0 : finalDays,
        status: "pending",
        reason,
        payType: form.payType,
        seasonalHolidayId: form.seasonalHolidayId || undefined,
        hours: timeOff ? hoursNum || undefined : undefined,
        requestedHours: permission ? hoursNum : undefined,
        category,
        shiftId: emp?.shiftId || assignedShift?.id,
        workLocationIds: employeeWorkLocationIds(emp),
        ...timerFields,
      });
      persistLeaves([next, ...rows]);
      logOps({
        module: "الإجازات",
        action: "إضافة",
        recordId: String(next.id),
        by: actor,
        summary: permission ? `طلب إذن ${hoursNum} ساعة` : `طلب إجازة ${finalDays} أيام`,
        after: next,
      });
      toast.success(permission ? "تم حفظ طلب الإذن" : breakOff ? "تم حفظ طلب الراحة" : "تم حفظ طلب الإجازة");
    } else {
      persistLeaves(
        rows.map((r) => {
          if (!leaveIdEq(r.id, leaveId)) return r;
          const patch: Partial<LeaveRecord> = {
            employeeId: targetEmployeeId,
            employeeName: targetEmployeeName,
            type: storedType,
            from,
            to,
            days: timeOff ? 0 : finalDays,
            reason,
            payType: form.payType,
            seasonalHolidayId: form.seasonalHolidayId || undefined,
            hours: timeOff ? hoursNum || undefined : undefined,
            category,
            shiftId: emp?.shiftId || assignedShift?.id,
            workLocationIds: employeeWorkLocationIds(emp),
            ...timerFields,
          };
          const next = isEmployeePortal ? { ...r, ...patch } : applyAdminLeaveEdit(r, patch, actor);
          logOps({
            module: "الإجازات",
            action: "تعديل",
            recordId: String(r.id),
            by: actor,
            summary: leaveAdminNoteText(next) || (permission ? "تعديل إذن" : "تعديل إجازة"),
            before: r,
            after: next,
          });
          return next;
        }),
      );
      toast.success(permission ? "تم تعديل طلب الإذن" : breakOff ? "تم تعديل طلب الراحة" : "تم تعديل طلب الإجازة");
    }
    navigate("/hr/leaves");
  };

  if (!ready) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  return (
    <div className="space-y-6 max-w-xl mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/leaves">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع للإجازات
        </Link>
      </Button>

      <h1 className="text-2xl font-bold">
        {isNew
          ? requestKind === "permission"
            ? "طلب إذن"
            : isBreakLeaveName(form.type)
              ? "طلب راحة"
              : "طلب إجازة جديد"
          : requestKind === "permission"
            ? "تعديل طلب إذن"
            : isBreakLeaveName(form.type)
              ? "تعديل طلب الراحة"
              : "تعديل طلب إجازة"}
      </h1>
      <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm font-bold">
        نوع الطلب المحدد: {requestKind === "permission" ? `إذن — ${form.type}` : `إجازة — ${employeeLeaveTypeDisplayName(form.type)}`}
      </p>
      {existingRow && (leaveOriginalRequestLabel(existingRow) || leaveAdminNoteText(existingRow)) ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs space-y-1">
          {leaveOriginalRequestLabel(existingRow) ? <p>{leaveOriginalRequestLabel(existingRow)}</p> : null}
          {leaveAdminNoteText(existingRow) ? <p className="font-medium">{leaveAdminNoteText(existingRow)}</p> : null}
        </div>
      ) : null}

      <FormCard title="البيانات">
          {!isEmployeePortal && (
            <div>
              <Label>الموظف</Label>
              <Select
                value={form.employeeId}
                onValueChange={(v) => {
                  const window = defaultPermissionWindow(employeeAssignedShift(v));
                  setForm((f) => ({ ...f, employeeId: v }));
                  setFromTime((cur) => cur || window.fromTime);
                  setToTime((cur) => cur || window.toTime);
                }}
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
            <Label>تصنيف الطلب</Label>
            <Select
              value={requestKind}
              onValueChange={(v) => {
                const kind = v as LeaveRequestKind;
                setRequestKind(kind);
                const first = kind === "permission"
                  ? (isEmployeePortal ? employeeLeaveTypeNames("permission")[0] : leaveTypesForRequestKind("permission")[0]?.name) || "إذن"
                  : (isEmployeePortal ? employeeLeaveTypeNames("leave")[0] : "إجازة") || "إجازة";
                setForm((f) => ({ ...f, type: first }));
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="leave">إجازة</SelectItem>
                <SelectItem value="permission">إذن</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>{requestKind === "permission" ? "نوع الإذن" : isEmployeePortal ? "نوع الإجازة" : "نوع الإجازة / التصنيف (للإدارة)"}</Label>
            {isEmployeePortal ? (
              <p className="text-xs font-bold text-zinc-800 mb-1">
                اختَر «إجازة» من التقويم، أو «إذن» من ساعة لساعة حسب شيفتك. الراحة من شاشة الحضور والانصراف.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground mb-1">عند اختيار إجازة تظهر أنواع الإجازات فقط، وعند اختيار إذن تظهر الأذون فقط.</p>
            )}
            <Select
              value={form.type}
              onValueChange={(v) => {
                const today = new Date().toISOString().slice(0, 10);
                setForm((f) => ({
                  ...f,
                  type: v,
                  from: f.from || today,
                  to: f.to || f.from || today,
                }));
                if (isPermissionLeaveName(v) && (!fromTime || !toTime)) {
                  const window = defaultPermissionWindow(assignedShift);
                  setFromTime((cur) => cur || window.fromTime);
                  setToTime((cur) => cur || window.toTime);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {typeOptions.map((n) => (
                    <SelectItem key={n} value={n}>
                      {n}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          {!isEmployeePortal && (
            <div>
              <Label>ربط بإجازة موسمية (اختياري)</Label>
              <Select
                value={form.seasonalHolidayId || "__none__"}
                onValueChange={(v) => {
                  if (v === "__none__") {
                    setForm((f) => ({ ...f, seasonalHolidayId: "" }));
                    return;
                  }
                  applySeasonalHoliday(v);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="بدون ربط موسمي" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">بدون ربط</SelectItem>
                  {policy.companyHolidays.map((h) => (
                    <SelectItem key={h.id} value={h.id}>
                      {h.name} ({h.startDate} → {h.endDate})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {isEmployeePortal && (
            <div className="rounded-md border bg-muted/30 p-3 space-y-1 text-sm">
              <p>
                <span className="text-muted-foreground">الشيفت المرتبط: </span>
                {assignedShift
                  ? `${assignedShift.name} — يبدأ ${formatClock12ar(assignedShift.startTime)} إلى ${formatClock12ar(assignedShift.endTime)}`
                  : "غير معيّن من الإدارة"}
              </p>
              <p>
                <span className="text-muted-foreground">أماكن العمل: </span>
                {assignedLocations.length
                  ? assignedLocations.map((l) => l.name).join(" · ")
                  : "غير معيّنة من الإدارة"}
              </p>
            </div>
          )}

          {requestKind === "permission" || isPermissionLeaveName(form.type) ? (
            <>
              <div>
                <Label>اليوم (التقويم)</Label>
                <Input
                  type="date"
                  value={form.from}
                  onChange={(e) => setForm((f) => ({ ...f, from: e.target.value, to: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <ShiftBoundTimeField
                  label="من الساعة"
                  value={fromTime}
                  options={usualTimes}
                  onChange={setFromTime}
                />
                <ShiftBoundTimeField
                  label="إلى الساعة"
                  value={toTime}
                  options={usualTimes}
                  onChange={setToTime}
                />
              </div>
              <p className="text-xs font-bold text-zinc-800">
                الوقت الافتراضي بداية شيفتك
                {assignedShift ? ` (${formatClock12ar(assignedShift.startTime)})` : " (10:00 صباحاً)"}
                . اختَر من القائمة أو اكتب يدوياً مثل 1:30 PM.
              </p>
              {!isEmployeePortal ? (
                <p className="text-xs text-muted-foreground">
                  رصيد الإذن هذا الأسبوع: {weeklyPermission.remainingHours.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} من {weeklyPermission.allowanceHours} ساعة
                  ({weeklyPermission.weekStart} → {weeklyPermission.weekEnd}).
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label>من (التقويم)</Label>
                  <Input
                    type="date"
                    value={form.from}
                    onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>إلى (التقويم)</Label>
                  <Input
                    type="date"
                    value={form.to}
                    onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))}
                  />
                </div>
              </div>
              {isEmployeePortal && (
                <p className="text-xs font-bold text-zinc-800">
                  اختر تاريخ الإجازة من التقويم (من / إلى).
                </p>
              )}
              {isTimeOffLeaveName(form.type) && !isPermissionLeaveName(form.type) && (
                <div>
                  <Label>عدد ساعات الإذن</Label>
                  <Input
                    type="number"
                    min={0.25}
                    step={0.25}
                    value={form.hours}
                    onChange={(e) => setForm((f) => ({ ...f, hours: e.target.value }))}
                    placeholder="جزء من الوردية بالساعات"
                  />
                </div>
              )}
            </>
          )}

          {!isEmployeePortal && (
            <div>
              <Label>عدد الأيام (اختياري)</Label>
              <Input
                type="number"
                min={1}
                value={daysValue}
                onChange={(e) => setDaysValue(e.target.value)}
                placeholder="يُحسب تلقائياً من التاريخ إذا تُرك فارغاً"
              />
            </div>
          )}

          {!isEmployeePortal && (
            <div>
              <Label>طريقة احتساب الراتب</Label>
              <Select
                value={form.payType}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, payType: v as LeaveForm["payType"] }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="paid">مدفوعة الأجر</SelectItem>
                  <SelectItem value="unpaid">غير مدفوعة</SelectItem>
                  <SelectItem value="deducted">محسوبة/خصم من الراتب</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <Label>
              {isPermissionLeaveName(form.type)
                ? "سبب الإذن"
                : isBreakLeaveName(form.type)
                  ? "ملاحظة (اختياري)"
                  : "سبب الإجازة"}
            </Label>
            <Textarea
              rows={3}
              value={form.reason}
              onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
              placeholder={
                isPermissionLeaveName(form.type)
                  ? "اكتب سبب الإذن..."
                  : isBreakLeaveName(form.type)
                    ? "اختياري — مثلاً سبب الراحة"
                    : "اكتب السبب..."
              }
            />
          </div>
      </FormCard>

      <div className="flex gap-2">
        <Button onClick={save}>حفظ</Button>
        <Button variant="outline" asChild>
          <Link to="/hr/leaves">إلغاء</Link>
        </Button>
      </div>
    </div>
  );
}
