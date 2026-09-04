import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { loadHrPolicy } from "@/lib/hrPolicyStorage";
import { loadLeaves, saveLeaves, type LeaveRecord } from "@/lib/leavesStorage";
import { loadLeaveTypes, DEFAULT_LEAVE_TYPES, employeeLeaveTypeNames, isTimeOffLeaveName } from "@/lib/leaveTypesStorage";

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

  useEffect(() => {
    if (isNew) {
      setForm((f) => ({
        ...f,
        employeeId: isEmployeePortal ? employeeId || "" : employees[0]?.id || "",
      }));
      setReady(true);
      return;
    }
    const id = Number(leaveId);
    const row = loadLeaves().find((x) => x.id === id);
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
    if (!form.from || !form.to) {
      toast.error("حدد تاريخ البداية والنهاية");
      return;
    }
    if (!form.reason.trim()) {
      toast.error("سبب الإجازة مطلوب");
      return;
    }

    const days =
      Math.ceil((new Date(form.to).getTime() - new Date(form.from).getTime()) / 86400000) + 1;
    const finalDays = !isEmployeePortal && Number(daysValue) > 0 ? Number(daysValue) : days;
    if (finalDays <= 0) {
      toast.error("تاريخ النهاية يجب أن يكون بعد أو يساوي البداية");
      return;
    }

    const hoursNum = Number(form.hours) || 0;
    const timeOff = isTimeOffLeaveName(form.type);
    const category: LeaveRecord["category"] = timeOff ? "time_off" : "leave";

    const rows = loadLeaves();
    if (isNew) {
      const nextId = rows.length ? Math.max(...rows.map((r) => r.id)) + 1 : 1;
      const next: LeaveRecord = {
        id: nextId,
        employeeId: targetEmployeeId,
        employeeName: targetEmployeeName,
        type: isEmployeePortal && !timeOff ? "إجازة" : form.type,
        from: form.from,
        to: form.to,
        days: timeOff ? 0 : finalDays,
        status: "pending",
        reason: form.reason.trim(),
        payType: form.payType,
        seasonalHolidayId: form.seasonalHolidayId || undefined,
        hours: timeOff ? hoursNum || undefined : undefined,
        category,
      };
      saveLeaves([next, ...rows]);
      toast.success("تم حفظ طلب الإجازة");
    } else {
      const idNum = Number(leaveId);
      saveLeaves(
        rows.map((r) =>
          r.id === idNum
            ? {
                ...r,
                employeeId: targetEmployeeId,
                employeeName: targetEmployeeName,
                type: form.type,
                from: form.from,
                to: form.to,
                days: timeOff ? 0 : finalDays,
                reason: form.reason.trim(),
                payType: form.payType,
                seasonalHolidayId: form.seasonalHolidayId || undefined,
                hours: timeOff ? hoursNum || undefined : undefined,
                category,
              }
            : r
        )
      );
      toast.success("تم تعديل طلب الإجازة");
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
        {isNew ? "طلب إجازة جديد" : "تعديل طلب إجازة"}
      </h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">البيانات</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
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
              <p className="text-xs text-muted-foreground mb-1">الموظف يرى «إجازة» أو «مغادرة مؤقتة» فقط — الإدارة تحدد التصنيف لاحقاً.</p>
            ) : (
              <p className="text-xs text-muted-foreground mb-1">يمكن تغيير النوع بعد التقديم (مثلاً غير مدفوعة) أو تأجيل الطلب.</p>
            )}
            <Select
              value={form.type}
              onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}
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

          <div className="grid grid-cols-2 gap-3">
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
            <p className="text-xs text-muted-foreground">
              اختر تاريخ الإجازة من التقويم (من / إلى).
            </p>
          )}
          {isTimeOffLeaveName(form.type) && (
            <div>
              <Label>عدد الساعات (انصراف مبكر / منتصف اليوم / تأخير)</Label>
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
            <Label>سبب الإجازة</Label>
            <Textarea
              rows={3}
              value={form.reason}
              onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
              placeholder="اكتب السبب..."
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-2">
        <Button onClick={save}>حفظ</Button>
        <Button variant="outline" asChild>
          <Link to="/hr/leaves">إلغاء</Link>
        </Button>
      </div>
    </div>
  );
}
