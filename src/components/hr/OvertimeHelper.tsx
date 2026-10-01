import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { currentPeriodKey, ERP_PAYROLL_CHANGED_EVENT, subscribePayrollLive } from "@/lib/payrollStorage";
import { patchPayrollEmployeeRow, payslipRowForEmployee } from "@/lib/payrollEmployeeSync";
import { payrollPatchFromCell, visiblePayrollSheetColumns } from "@/lib/payrollSheetLayout";

export function OvertimeHelper({
  defaultMonthly = "12000",
  monthDays = 30,
  shiftHours = 11,
  afterHour = 12,
  title,
  minutesEditable = false,
  defaultMinutes = 120,
  footer,
  onValue,
}: {
  defaultMonthly?: string;
  monthDays?: number;
  shiftHours?: number;
  afterHour?: number;
  title?: string;
  minutesEditable?: boolean;
  defaultMinutes?: number;
  footer?: React.ReactNode;
  onValue?: (value: number) => void;
}) {
  const [monthly, setMonthly] = useState(() => String(defaultMonthly || "12000").replace(/,/g, ""));
  const [minutes, setMinutes] = useState(() => String(defaultMinutes || 120));
  const days = monthDays > 0 ? monthDays : 30;
  const hours = shiftHours > 0 ? shiftHours : 11;
  const after = afterHour > 0 ? afterHour : 12;
  const m = n(monthly);
  const daily = days ? m / days : 0;
  const hourly = hours ? daily / hours : 0;
  const perMinute = hourly / 60;
  const usedMinutes = minutesEditable ? n(minutes) : 120;
  const value = perMinute * usedMinutes;

  useEffect(() => {
    onValue?.(value);
  }, [value, onValue]);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">
          {title || `محول الوقت الإضافي (${days} يوماً × وردية ${hours} ساعة — الإضافي بعد الساعة ${after})`}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-5">
        <div>
          <Label className="text-xs">مرتب شهري مرجعي</Label>
          <Input className="bg-slate-100" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
        </div>
        <div>
          <Label className="text-xs">يومي ÷ {days}</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(daily)} />
        </div>
        <div>
          <Label className="text-xs">ساعة ÷ {hours}</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(hourly)} />
        </div>
        <div>
          <Label className="text-xs">÷ 60 (دقيقة)</Label>
          <Input readOnly className="bg-amber-50" value={fmtMoney(perMinute)} />
        </div>
        <div>
          <Label className="text-xs">× {minutesEditable ? "دقائق" : "120 دقيقة"}</Label>
          {minutesEditable ? (
            <div className="flex gap-2">
              <Input
                className="w-20 bg-slate-100"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
              <Input readOnly className="bg-amber-50 font-semibold" value={fmtMoney(value)} />
            </div>
          ) : (
            <Input readOnly className="bg-amber-50 font-semibold" value={fmtMoney(value)} />
          )}
        </div>
        {footer ? <div className="sm:col-span-5">{footer}</div> : null}
      </CardContent>
    </Card>
  );
}

/** نفس المحول لكن على بيانات موظف واحد: مرتبه المرجعي وأجره الإضافي في كشف الشهر */
export function EmployeeOvertimeHelper({
  employeeId,
  employeeName,
  canEdit,
  monthDays = 30,
  shiftHours = 11,
  afterHour = 12,
}: {
  employeeId: string;
  employeeName?: string;
  canEdit: boolean;
  monthDays?: number;
  shiftHours?: number;
  afterHour?: number;
}) {
  const periodKey = currentPeriodKey();
  const [row, setRow] = useState(() => payslipRowForEmployee(employeeId, periodKey));
  const [value, setValue] = useState(0);

  useEffect(() => {
    const refresh = () => setRow(payslipRowForEmployee(employeeId, periodKey));
    refresh();
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
    const unsubLive = subscribePayrollLive(refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
      unsubLive();
    };
  }, [employeeId, periodKey]);

  const monthly = useMemo(() => String(row?.baseSalary || row?.insuredSalary || "0"), [row]);
  const currentOvertime = n(String(row?.overtimePay || "0"));

  const apply = (mode: "set" | "add") => {
    if (!canEdit || !row) {
      toast.error("مفيش صف لهذا الموظف في كشف الشهر الحالي");
      return;
    }
    const next = mode === "add" ? currentOvertime + value : value;
    const col = visiblePayrollSheetColumns().find((c) => c.key === "overtimePay") || { key: "overtimePay", label: "أجر إضافي" };
    const patch = payrollPatchFromCell(row, col, String(Math.round(next * 100) / 100));
    if (!patch) return;
    const saved = patchPayrollEmployeeRow(employeeId, patch, periodKey);
    if (!saved) {
      toast.error("مفيش صف لهذا الموظف في كشف الشهر الحالي");
      return;
    }
    setRow(saved);
    toast.success(`تم تسجيل ${fmtMoney(next)} في الأجر الإضافي`);
  };

  return (
    <OvertimeHelper
      key={monthly}
      title={`محول الوقت الإضافي — ${employeeName || employeeId} (${monthDays} يوماً × وردية ${shiftHours} ساعة — الإضافي بعد الساعة ${afterHour})`}
      defaultMonthly={monthly}
      monthDays={monthDays}
      shiftHours={shiftHours}
      afterHour={afterHour}
      minutesEditable
      onValue={setValue}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            الأجر الإضافي الحالي في كشف الشهر: {fmtMoney(currentOvertime)}
          </span>
          {canEdit ? (
            <>
              <Button size="sm" onClick={() => apply("add")}>
                أضف للأجر الإضافي
              </Button>
              <Button size="sm" variant="outline" onClick={() => apply("set")}>
                استبدل القيمة
              </Button>
            </>
          ) : null}
        </div>
      }
    />
  );
}
