import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import {
  DEFAULT_DEPARTMENTS,
  loadDepartments,
  getDepartmentPath,
} from "@/lib/departmentsStorage";
import { DEFAULT_EMPLOYEES, employeeWorkLocationIds, ERP_EMPLOYEES_CHANGED_EVENT, loadEmployees } from "@/lib/employeesStorage";
import { GooglePayrollEmployeeCard } from "@/components/hr/GooglePayrollEmployeeCard";
import { EmployeeKpiCard } from "@/components/hr/EmployeeKpiCard";
import { EmployeeSalaryLedgerCard } from "@/components/hr/EmployeeSalaryLedgerCard";
import { EmployeeSheetColumnsCard } from "@/components/hr/EmployeeSheetColumnsCard";
import { EmployeeSalaryPayslips } from "@/components/hr/IslamPayslips";
import { EmployeeAdvancesCard } from "@/components/hr/EmployeeAdvancesCard";
import { EmployeeOvertimeHelper } from "@/components/hr/OvertimeHelper";
import { useAuth } from "@/hooks/useAuth";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { ERP_PAYROLL_CHANGED_EVENT, subscribePayrollLive } from "@/lib/payrollStorage";
import { ERP_GOOGLE_PAYROLL_EVENT } from "@/lib/googlePayrollStorage";
import { payslipRowForEmployee } from "@/lib/payrollEmployeeSync";
import { installGooglePayrollLiveSync } from "@/lib/googlePayrollSync";
import { loadShifts, DEFAULT_SHIFTS } from "@/lib/shiftsStorage";
import { loadWorkLocations, DEFAULT_WORK_LOCATIONS } from "@/lib/workLocationsStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { branchLabel } from "@/lib/activityBranchesStorage";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function EmployeeDetailPage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const navigate = useNavigate();
  const { isAdmin, isHrStaff, isEmployeePortal, employeeName, hrStaffName, displayEmail } = useAuth();
  const canEditPayroll = (isAdmin || isHrStaff) && !isEmployeePortal;
  const actor = employeeName || hrStaffName || displayEmail || "مدير النظام";

  useEffect(() => {
    if (canEditPayroll) installGooglePayrollLiveSync();
  }, [canEditPayroll]);

  const [empTick, setEmpTick] = useState(0);
  const emp = useMemo(() => {
    const list = loadEmployees(DEFAULT_EMPLOYEES);
    return list.find((e) => e.id === employeeId) ?? null;
  }, [employeeId, empTick]);

  useEffect(() => {
    const refresh = () => setEmpTick((n) => n + 1);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
    window.addEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
    window.addEventListener(ERP_EMPLOYEES_CHANGED_EVENT, refresh);
    const unsubLive = subscribePayrollLive(refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
      window.removeEventListener(ERP_GOOGLE_PAYROLL_EVENT, refresh);
      window.removeEventListener(ERP_EMPLOYEES_CHANGED_EVENT, refresh);
      unsubLive();
    };
  }, []);

  const deptPath = useMemo(() => {
    if (!emp?.departmentId) return emp?.department ?? "—";
    const nodes = loadDepartments(DEFAULT_DEPARTMENTS);
    return getDepartmentPath(nodes, emp.departmentId) || emp.department;
  }, [emp]);

  const shiftLabel = useMemo(() => {
    if (!emp?.shiftId) return "—";
    return loadShifts(DEFAULT_SHIFTS).find((s) => s.id === emp.shiftId)?.name ?? emp.shiftId;
  }, [emp]);

  const workLoc = (id?: string) => {
    if (!id) return "—";
    return loadWorkLocations(DEFAULT_WORK_LOCATIONS).find((l) => l.id === id)?.name ?? id;
  };

  const whName = useMemo(() => {
    if (!emp?.assignedWarehouseId) return "—";
    return loadWarehouses().find((w) => w.id === emp.assignedWarehouseId)?.name ?? emp.assignedWarehouseId;
  }, [emp]);

  const sheetRow = emp ? payslipRowForEmployee(emp.id) : undefined;
  const sheetSalary = sheetRow?.baseSalary || emp?.salary;
  const sheetCode = sheetRow?.code || emp?.salaryCode;

  if (!employeeId || !emp) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">الموظف غير موجود.</p>
        <Button variant="outline" asChild>
          <Link to="/hr/employees">رجوع للقائمة</Link>
        </Button>
      </div>
    );
  }

  const rows: { label: string; value: ReactNode }[] = [
    { label: "كود الموظف", value: emp.id },
    { label: "اللقب", value: emp.title || "—" },
    { label: "الاسم المختصر", value: emp.shortName || "—" },
    { label: "الاسم", value: emp.name },
    { label: "القسم", value: deptPath },
    { label: "فرع النشاط", value: branchLabel(emp.activityBranchId) },
    { label: "الوظيفة", value: emp.position || "—" },
    { label: "الهاتف", value: emp.phone || "—" },
    { label: "كود الراتب", value: sheetCode || "—" },
    { label: "الراتب", value: `${sheetSalary || "—"} ج.م` },
    { label: "تاريخ التعيين", value: emp.joinDate },
    { label: "العمر عند العمل", value: emp.ageAtWork || "—" },
    { label: "أيام الإجازة السنوية", value: String(emp.annualLeaveDays ?? 15) },
    { label: "حساب الإضافي", value: `${emp.overtimeMonthDays ?? 30} يوم / وردية ${emp.overtimeShiftHours ?? 11}س / بعد الساعة ${emp.overtimeAfterHour ?? 12}` },
    { label: "الرقم القومي", value: emp.nationalId ? <span dir="ltr" className="font-mono text-sm">{emp.nationalId}</span> : "—" },
    { label: "بريد الدخول", value: emp.loginEmail ? <span dir="ltr" className="font-mono text-sm">{emp.loginEmail}</span> : "—" },
    {
      label: "الحالة الاجتماعية",
      value: emp.maritalStatus === "married" ? "متزوج" : emp.maritalStatus === "single" ? "غير متزوج" : "—",
    },
    {
      label: "المعالون",
      value:
        emp.hasDependents === true ? "يعول" : emp.hasDependents === false ? "لا يعول" : "—",
    },
    { label: "الشيفت", value: shiftLabel },
    {
      label: "أماكن العمل",
      value: (() => {
        const ids = employeeWorkLocationIds(emp);
        if (!ids.length) return "—";
        return ids.map((id) => workLoc(id)).join("، ");
      })(),
    },
    { label: "مكان البصمة الافتراضي", value: workLoc(emp.defaultAttendanceLocationId || emp.primaryWorkLocationId) },
    { label: "المخزن المعيّن", value: whName },
  ];

  const extra: { label: string; value?: string }[] = [
    { label: "اللقب", value: emp.title },
    { label: "الاسم المختصر", value: emp.shortName },
    { label: "رقم تليفون 2", value: emp.phone2 },
    { label: "رقم تليفون 3", value: emp.phone3 },
    { label: "بريد إلكتروني 1", value: emp.email1 },
    { label: "بريد إلكتروني 2", value: emp.email2 },
    { label: "تاريخ الميلاد", value: emp.birthDate },
    { label: "الجنس", value: emp.gender === "male" ? "ذكر" : emp.gender === "female" ? "أنثى" : undefined },
    { label: "المحافظة", value: emp.governorate },
    { label: "المركز", value: emp.district },
    { label: "العنوان", value: emp.address },
    { label: "المؤهل الدراسي", value: emp.education },
    { label: "فصيلة الدم", value: emp.bloodType },
    { label: "موقف التجنيد", value: emp.militaryStatus },
    { label: "الموقف التأميني", value: emp.insuranceStatus },
    { label: "الرقم التأميني", value: emp.insuranceNumber },
    { label: "تاريخ التأمين", value: emp.insuranceDate },
    { label: "رخصة قيادة", value: emp.drivingLicense },
    { label: "اسم الوصي", value: emp.guardianName },
    { label: "إثبات شخصية الوصي", value: emp.guardianIdProof },
    { label: "رقم تليفون الوصي", value: emp.guardianPhone },
    { label: "اسم الزوج/الزوجة", value: emp.spouseName },
    { label: "الرقم القومي (أسرة)", value: emp.familyNationalIds },
    { label: "عدد الأبناء", value: emp.childrenCount },
    { label: "أسماء الأبناء", value: emp.childrenNames },
    { label: "اسم شخص للطوارئ", value: emp.emergencyName },
    { label: "رقم شخص للطوارئ", value: emp.emergencyPhone },
    { label: "ملاحظات أسرية", value: emp.familyNotes },
  ].filter((r) => !!r.value);

  const bank: { label: string; value?: string }[] = [
    { label: "اسم صاحب الحساب", value: emp.bankAccountHolder },
    { label: "كود الراتب", value: emp.salaryCode },
    { label: "اسم البنك", value: emp.bankName },
    { label: "الفرع", value: emp.bankBranch },
    { label: "رقم الحساب", value: emp.bankAccountNumber },
    { label: "الآي بان (IBAN)", value: emp.iban },
    { label: "الرمز التعريفي للبنك (SWIFT)", value: emp.bankSwift },
  ].filter((r) => !!r.value);

  const social: { label: string; value?: string }[] = [
    { label: "فيس بوك", value: emp.facebook },
    { label: "واتس اب", value: emp.whatsapp },
    { label: "وي شات", value: emp.wechat },
    { label: "فايبر", value: emp.viber },
    { label: "ايمو", value: emp.imo },
    { label: "تليجرام", value: emp.telegram },
    { label: "تويتر", value: emp.twitter },
    { label: "انستجرام", value: emp.instagram },
    { label: "يوتيوب", value: emp.youtube },
  ].filter((r) => !!r.value);

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-10">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/employees">
            <ArrowRight className="h-4 w-4 ml-1" />
            رجوع للقائمة
          </Link>
        </Button>
        <Button size="sm" onClick={() => navigate(`/hr/employees/${emp.id}/edit`)}>
          <Pencil className="h-4 w-4 ml-1" />
          تعديل
        </Button>
      </div>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">ملف الموظف</h1>
        <p className="text-muted-foreground mt-1">{emp.name}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">البيانات</CardTitle>
        </CardHeader>
        <CardContent className="space-y-0 divide-y">
          {rows.map(({ label, value }) => (
            <div key={label} className="flex flex-wrap justify-between gap-2 py-3">
              <span className="text-sm text-muted-foreground">{label}</span>
              <div className="text-sm font-medium text-end">{value}</div>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-2 py-3">
            <span className="text-sm text-muted-foreground">الحالة</span>
            <StatusBadge status={emp.status} />
          </div>
        </CardContent>
      </Card>

      <EmployeeSalaryLedgerCard employeeId={emp.id} />

      <EmployeeSheetColumnsCard employeeId={emp.id} />

      <EmployeeSalaryPayslips employeeId={emp.id} />

      <EmployeeKpiCard employeeId={emp.id} />

      <EmployeeOvertimeHelper employeeId={emp.id} employeeName={emp.name} canEdit={canEditPayroll} />

      <GooglePayrollEmployeeCard employeeId={emp.id} />

      <EmployeeAdvancesCard
        employeeId={emp.id}
        employeeName={emp.name}
        canRequest={isEmployeePortal}
        canReview={canEditPayroll}
        actor={actor}
      />

      {extra.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">بيانات إضافية</CardTitle>
          </CardHeader>
          <CardContent className="space-y-0 divide-y">
            {extra.map(({ label, value }) => (
              <div key={label} className="flex flex-wrap justify-between gap-2 py-3">
                <span className="text-sm text-muted-foreground">{label}</span>
                <div className="text-sm font-medium text-end">{value}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {bank.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">البيانات البنكية</CardTitle>
          </CardHeader>
          <CardContent className="space-y-0 divide-y">
            {bank.map(({ label, value }) => (
              <div key={label} className="flex flex-wrap justify-between gap-2 py-3">
                <span className="text-sm text-muted-foreground">{label}</span>
                <div className="text-sm font-medium text-end" dir="ltr">{value}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {social.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">وسائل التواصل</CardTitle>
          </CardHeader>
          <CardContent className="space-y-0 divide-y">
            {social.map(({ label, value }) => (
              <div key={label} className="flex flex-wrap justify-between gap-2 py-3">
                <span className="text-sm text-muted-foreground">{label}</span>
                <div className="text-sm font-medium text-end">{value}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {!!emp.customFields?.length && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">حقول مخصصة</CardTitle>
          </CardHeader>
          <CardContent className="space-y-0 divide-y">
            {emp.customFields.map((c) => (
              <div key={c.id} className="flex flex-wrap justify-between gap-2 py-3">
                <span className="text-sm text-muted-foreground">{c.label || "—"}</span>
                <div className="text-sm font-medium text-end">{c.value || "—"}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">أفراد الأسرة</CardTitle>
        </CardHeader>
        <CardContent>
          {!emp.familyMembers?.length ? (
            <p className="text-sm text-muted-foreground">لا توجد بيانات مسجّلة</p>
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">الاسم</TableHead>
                    <TableHead className="text-right">صلة القرابة</TableHead>
                    <TableHead className="text-right">الهاتف</TableHead>
                    <TableHead className="text-right">سنة الميلاد</TableHead>
                    <TableHead className="text-right">ملاحظات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {emp.familyMembers.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell>{m.name || "—"}</TableCell>
                      <TableCell>{m.relation || "—"}</TableCell>
                      <TableCell dir="ltr" className="font-mono text-xs">
                        {m.phone || "—"}
                      </TableCell>
                      <TableCell>{m.birthYear || "—"}</TableCell>
                      <TableCell className="max-w-[12rem] whitespace-normal break-words text-xs">
                        {m.notes || "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
