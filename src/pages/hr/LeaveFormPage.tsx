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
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { loadHrPolicy } from "@/lib/hrPolicyStorage";
import { loadLeaves, persistLeaves, newLeaveId, leaveIdEq, hoursBetweenTimes, type LeaveRecord } from "@/lib/leavesStorage";
import {
  loadLeaveTypes,
  DEFAULT_LEAVE_TYPES,
  employeeLeaveTypeNames,
  isBreakLeaveName,
  isPermissionLeaveName,
  isTimeOffLeaveName,
} from "@/lib/leaveTypesStorage";
import { BreakTimerPicker } from "@/components/hr/BreakTimerPicker";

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
  const { isEmployeePortal, employeeId, employeeName } = useAuth();

  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);
  const policy = useMemo(() => loadHrPolicy(), []);
  const allTypes = useMemo(() => loadLeaveTypes(DEFAULT_LEAVE_TYPES).filter((t) => t.active), []);
  const typeOptions = useMemo(() => {
    if (isEmployeePortal) {
      const vis = employeeLeaveTypeNames();
      return vis.length ? vis : ["إجازة"];
    }
    const names = allTypes.map((t) => t.name);
    return [...names, "موسمية"].filter((name, index, arr) => arr.indexOf(name) === index);
  }, [isEmployeePortal, allTypes]);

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

  useEffect(() => {
    if (isNew) {
      setForm((f) => ({
        ...f,
        employeeId: isEmployeePortal ? employeeId || "" : employees[0]?.id || "",
      }));
      setReady(true);
      return;
    }
    const row = loadLeaves().find((x) => leaveIdEq(x.id, leaveId));
    if (!row) {
      toast.error("طلب الإجازة غير موجود");
      navigate("/hr/leaves", { replace: true });
      return;
    }
    setForm({
      employeeId: row.employeeId,
      type: row.type,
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
    setFromTime(row.fromTime || "");
    setToTime(row.toTime || "");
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
    const permission = isPermissionLeaveName(form.type);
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
    if (isNew) {
      const next: LeaveRecord = {
        id: newLeaveId(),
        employeeId: targetEmployeeId,
        employeeName: targetEmployeeName,
        type: isEmployeePortal && !timeOff ? "إجازة" : permission ? "إذن" : form.type,
        from,
        to,
        days: timeOff ? 0 : finalDays,
        status: "pending",
        reason,
        payType: form.payType,
        seasonalHolidayId: form.seasonalHolidayId || undefined,
        hours: timeOff ? hoursNum || undefined : undefined,
        category,
        ...timerFields,
      };
      persistLeaves([next, ...rows]);
      toast.success(permission ? "تم حفظ طلب الإذن" : breakOff ? "تم حفظ طلب الراحة" : "تم حفظ طلب الإجازة");
    } else {
      persistLeaves(
        rows.map((r) =>
          leaveIdEq(r.id, leaveId)
            ? {
                ...r,
                employeeId: targetEmployeeId,
                employeeName: targetEmployeeName,
                type: permission ? "إذن" : form.type,
                from,
                to,
                days: timeOff ? 0 : finalDays,
                reason,
                payType: form.payType,
                seasonalHolidayId: form.seasonalHolidayId || undefined,
                hours: timeOff ? hoursNum || undefined : undefined,
                category,
                ...timerFields,
              }
            : r
        )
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
          ? isPermissionLeaveName(form.type)
            ? "طلب إذن"
            : isBreakLeaveName(form.type)
              ? "طلب راحة"
              : "طلب إجازة جديد"
          : isPermissionLeaveName(form.type)
            ? "تعديل طلب إذن"
            : isBreakLeaveName(form.type)
              ? "تعديل طلب الراحة"
              : "تعديل طلب إجازة"}
      </h1>

      <FormCard title="البيانات">
          {!isEmployeePortal && (
            <div>
              <Label>الموظف</Label>
              <Select
                value={form.employeeId}
                onValueChange={(v) => setForm((f) => ({ ...f, employeeId: v }))}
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
            <Label>{isEmployeePortal ? "نوع الطلب" : "نوع الإجازة / التصنيف (للإدارة)"}</Label>
            {isEmployeePortal ? (
              <p className="text-xs font-bold text-zinc-800 mb-1">
                اختَر «إجازة» بالتقويم، أو «راحة» بتايمر، أو «إذن» من الساعة للساعة مع السبب.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground mb-1">يمكن تغيير النوع بعد التقديم (مثلاً غير مدفوعة) أو تأجيل الطلب.</p>
            )}
            <Select
              value={form.type}
              onValueChange={(v) => {
                const today = new Date().toISOString().slice(0, 10);
                setForm((f) => ({
                  ...f,
                  type: v,
                  from: isPermissionLeaveName(v) ? f.from || today : f.from,
                  to: isPermissionLeaveName(v) ? f.to || f.from || today : f.to,
                }));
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

          {isEmployeePortal && isBreakLeaveName(form.type) ? (
            <BreakTimerPicker
              openTimer={openTimer}
              minutes={timerMinutes}
              onChange={(next) => {
                setOpenTimer(next.openTimer);
                setTimerMinutes(next.minutes || 30);
              }}
            />
          ) : isPermissionLeaveName(form.type) ? (
            <>
              <div>
                <Label>اليوم</Label>
                <Input
                  type="date"
                  value={form.from}
                  onChange={(e) => setForm((f) => ({ ...f, from: e.target.value, to: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label>من الساعة</Label>
                  <Input type="time" value={fromTime} onChange={(e) => setFromTime(e.target.value)} />
                </div>
                <div>
                  <Label>إلى الساعة</Label>
                  <Input type="time" value={toTime} onChange={(e) => setToTime(e.target.value)} />
                </div>
              </div>
              <p className="text-xs font-bold text-zinc-800">اختَر من الساعة كام للساعة كام، ثم اكتب سبب الإذن تحت.</p>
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
                  <Label>عدد الساعات (انصراف مبكر / منتصف اليوم)</Label>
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
