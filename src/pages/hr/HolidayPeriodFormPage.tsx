import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormCard } from "@/components/FormCard";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  loadHrPolicy,
  saveHrPolicy,
  nextHolidayPeriodId,
  type CompanyHolidayPeriod,
  type HolidayKind,
} from "@/lib/hrPolicyStorage";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { logOps } from "@/lib/opsAudit";
import { useAuth } from "@/hooks/useAuth";

const KIND_LABELS: Record<HolidayKind, string> = {
  "eid-fitr": "عيد الفطر",
  "eid-adha": "عيد الأضحى",
  seasonal: "موسمية",
  custom: "مخصصة",
};

export default function HolidayPeriodFormPage() {
  const navigate = useNavigate();
  const { employeeName, hrStaffName, displayEmail } = useAuth();
  const actor = employeeName || hrStaffName || displayEmail || "admin";
  const isNew = !!useMatch({ path: "/hr/employees/holidays/period/new", end: true });
  const editMatch = useMatch({ path: "/hr/employees/holidays/period/:periodId/edit", end: true });
  const periodId = editMatch?.params.periodId;

  const [name, setName] = useState("");
  const [kind, setKind] = useState<HolidayKind>("custom");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [salaryMultiplierIfWorked, setSalaryMultiplierIfWorked] = useState("2");
  const [isWorkDay, setIsWorkDay] = useState(false);
  const [isCaused, setIsCaused] = useState(false);
  const [employeeIds, setEmployeeIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);

  useEffect(() => {
    const pol = loadHrPolicy();
    if (isNew) {
      setName("");
      setKind("custom");
      setStartDate("");
      setEndDate("");
      setSalaryMultiplierIfWorked("2");
      setIsWorkDay(false);
      setIsCaused(false);
      setEmployeeIds([]);
      setReady(true);
      return;
    }
    if (!periodId) {
      setReady(false);
      return;
    }
    const row = pol.companyHolidays.find((h) => h.id === periodId);
    if (!row) {
      toast.error("الفترة غير موجودة");
      navigate("/hr/employees/holidays", { replace: true });
      return;
    }
    setName(row.name);
    setKind(row.kind);
    setStartDate(row.startDate);
    setEndDate(row.endDate);
    setSalaryMultiplierIfWorked(String(row.salaryMultiplierIfWorked));
    setIsWorkDay(row.isWorkDay === true);
    const ids = row.employeeIds ?? [];
    setEmployeeIds(ids);
    setIsCaused(ids.length > 0);
    setReady(true);
  }, [isNew, periodId, navigate]);

  const handleSave = () => {
    if (!name.trim()) {
      toast.error("أدخل اسم العطلة");
      return;
    }
    if (!startDate || !endDate) {
      toast.error("حدد تاريخ البداية والنهاية");
      return;
    }
    if (startDate > endDate) {
      toast.error("تاريخ النهاية يجب أن يكون بعد البداية أو مساوياً له");
      return;
    }
    if (!isNew && !periodId) return;
    if (isCaused && employeeIds.length === 0) {
      toast.error("عطلة مسبّبة: اختر عاملًا واحدًا على الأقل");
      return;
    }
    const mult = Math.max(1, Number(salaryMultiplierIfWorked) || 1);
    const pol = loadHrPolicy();
    const names = employeeIds.map((id) => employees.find((e) => e.id === id)?.name ?? id);
    const row: CompanyHolidayPeriod = {
      id: isNew ? nextHolidayPeriodId(pol.companyHolidays) : periodId!,
      name: name.trim(),
      kind,
      startDate,
      endDate,
      salaryMultiplierIfWorked: mult,
      isWorkDay,
      employeeIds: isCaused ? employeeIds : undefined,
      employeeNames: isCaused ? names : undefined,
    };
    const nextList = isNew
      ? [...pol.companyHolidays, row]
      : pol.companyHolidays.map((h) => (h.id === periodId ? row : h));

    const maxM = Math.max(1, ...nextList.map((h) => h.salaryMultiplierIfWorked));
    saveHrPolicy({
      ...pol,
      companyHolidays: nextList,
      holidaySalaryMultiplier: Math.max(pol.holidaySalaryMultiplier, maxM),
    });
    logOps({
      module: "العطلات",
      action: isNew ? "إضافة" : "تعديل",
      recordId: row.id,
      by: actor,
      summary: `${isNew ? "إضافة" : "تعديل"} عطلة ${row.name}`,
    });
    toast.success("تم حفظ فترة العطلة");
    navigate("/hr/employees/holidays");
  };

  if (!ready) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  return (
    <div className="space-y-6 max-w-lg mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/employees/holidays">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع للأعياد والإجازات
        </Link>
      </Button>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{isNew ? "فترة عطلة جديدة" : "تعديل فترة العطلة"}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          إذا وُجد عمل للموظف في يوم ضمن الفترة، يُحسب راتب ذلك اليوم مضروباً في المضاعف (مثلاً 2 = يوم بيومين).
        </p>
      </div>
      <FormCard title="تفاصيل الفترة">
          <div>
            <Label>الاسم</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: عيد الفطر ١٤٤٧" />
          </div>
          <div>
            <Label>التصنيف</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as HolidayKind)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(KIND_LABELS) as HolidayKind[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {KIND_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>من تاريخ</Label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} dir="ltr" className="font-mono" />
            </div>
            <div>
              <Label>إلى تاريخ</Label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} dir="ltr" className="font-mono" />
            </div>
          </div>
          <div>
            <Label>مضاعف الراتب عند العمل في يوم من الفترة</Label>
            <Input
              type="number"
              min={1}
              step={0.5}
              value={salaryMultiplierIfWorked}
              onChange={(e) => setSalaryMultiplierIfWorked(e.target.value)}
            />
            <p className="text-xs text-muted-foreground mt-1">1 = يوم بيوم (أجر عادي). 2 = حافز اليوم بيومين. لا يُخصم من المرتب إن لم يُعمل.</p>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label>يوم عمل؟</Label>
              <p className="text-xs text-muted-foreground">لو متوقف تُعامل العطلة كراحة مدفوعة مثل الجمعة ولا تُحسب غياباً</p>
            </div>
            <Switch checked={isWorkDay} onCheckedChange={setIsWorkDay} />
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label>عطلة مسبّبة (ربط بعدة عاملين)</Label>
              <p className="text-xs text-muted-foreground">العطل الدورية تُترك بدون ربط عاملين</p>
            </div>
            <Switch checked={isCaused} onCheckedChange={setIsCaused} />
          </div>
          {isCaused && (
            <div>
              <Label>العاملون المرتبطون بالعطلة</Label>
              <ScrollArea className="h-44 rounded-md border p-3 mt-1">
                <div className="space-y-2">
                  {employees.map((e) => (
                    <label key={e.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={employeeIds.includes(e.id)}
                        onCheckedChange={(c) => {
                          const on = c === true;
                          setEmployeeIds((prev) =>
                            on ? [...new Set([...prev, e.id])] : prev.filter((x) => x !== e.id)
                          );
                        }}
                      />
                      <span>
                        {e.name} ({e.id})
                      </span>
                    </label>
                  ))}
                </div>
              </ScrollArea>
            </div>
          )}
          <Button onClick={handleSave}>حفظ</Button>
      </FormCard>
    </div>
  );
}
