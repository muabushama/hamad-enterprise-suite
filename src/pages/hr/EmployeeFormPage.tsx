import { useEffect, useRef, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormCard } from "@/components/FormCard";
import { toast } from "sonner";
import { OWNER_ADMIN_EMAIL, hashAccountPassword } from "@/lib/demoAuth";
import { syncPortalLoginFromEmployee } from "@/lib/portalLogins";
import { n as parseNum } from "@/lib/islamPayrollEngine";
import {
  loadEmployees,
  nextEmployeeId,
  employeeWorkLocationIds,
  persistEmployeeWorkLocations,
  type FamilyMember,
  type StoredEmployee,
  type CustomField,
} from "@/lib/employeesStorage";
import { createRecord, getRecord, updateRecord } from "@/lib/db/records";
import {
  DEFAULT_DEPARTMENTS,
  loadDepartments,
  getDepartmentPath,
  flattenForSelect,
  resolveDepartmentIdForLegacyName,
} from "@/lib/departmentsStorage";
import { loadShifts, DEFAULT_SHIFTS } from "@/lib/shiftsStorage";
import { loadWorkLocations, DEFAULT_WORK_LOCATIONS } from "@/lib/workLocationsStorage";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { warehousesForActivityBranch, workLocationsForActivityBranch } from "@/lib/orgScope";
import { loadWarehouses } from "@/lib/warehouses";
import { loadHrStaff } from "@/lib/hrStaffStorage";
import { useAuth } from "@/hooks/useAuth";
import { applyEmployeeToCurrentPayroll } from "@/lib/payrollEmployeeSync";
import { ERP_CLOUD_SYNC_EVENT, pinLocalSyncKey, pushEmployeesNow, whenCloudHydratedOrTimeout } from "@/lib/cloudSync";
import { adminResetEmployeeDevice, fetchEmployeeDeviceStatus } from "@/lib/erpAccessClient";

function fmId() {
  return `fm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function emptyCustomSlots(count = 5): CustomField[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `cf-empty-${i + 1}`,
    label: "",
    value: "",
  }));
}

type FormState = {
  name: string;
  departmentId: string;
  department: string;
  position: string;
  phone: string;
  salary: string;
  salaryCode: string;
  loginEmail: string;
  loginPassword: string;
  annualLeaveDays: string;
  contractEndDate: string;
  joinDate: string;
  maritalStatus: "" | "married" | "single";
  hasDependents: "" | "yes" | "no";
  familyMembers: FamilyMember[];
  shiftId: string;
  activityBranchId: string;
  workLocationIds: string[];
  defaultAttendanceLocationId: string;
  assignedWarehouseId: string;
  floatingAttendance: boolean;
  overtimeMonthDays: string;
  overtimeShiftHours: string;
  overtimeAfterHour: string;
  // بيانات الدخول والتواصل والبنك
  title: string;
  shortName: string;
  phone2: string;
  phone3: string;
  email1: string;
  email2: string;
  facebook: string;
  whatsapp: string;
  wechat: string;
  viber: string;
  imo: string;
  telegram: string;
  twitter: string;
  instagram: string;
  youtube: string;
  bankAccountHolder: string;
  iban: string;
  bankAccountNumber: string;
  bankName: string;
  bankSwift: string;
  bankBranch: string;
  // بيانات عامة
  birthDate: string;
  gender: "" | "male" | "female";
  governorate: string;
  district: string;
  address: string;
  ageAtWork: string;
  insuranceDate: string;
  insuranceNumber: string;
  drivingLicense: string;
  militaryStatus: string;
  insuranceStatus: string;
  taxStatus: string;
  bloodType: string;
  education: string;
  guardianName: string;
  guardianIdProof: string;
  guardianPhone: string;
  nationalId: string;
  // بيانات الأسرة
  spouseName: string;
  childrenCount: string;
  childrenNames: string;
  familyNationalIds: string;
  familyNotes: string;
  emergencyName: string;
  emergencyPhone: string;
  customFields: CustomField[];
};

const EXTRA_TEXT_DEFAULTS = {
  title: "", shortName: "", phone2: "", phone3: "", email1: "", email2: "",
  facebook: "", whatsapp: "", wechat: "", viber: "", imo: "", telegram: "",
  twitter: "", instagram: "", youtube: "",
  bankAccountHolder: "", iban: "", bankAccountNumber: "", bankName: "", bankSwift: "", bankBranch: "",
  birthDate: "", governorate: "", district: "", address: "", ageAtWork: "",
  insuranceDate: "", insuranceNumber: "", drivingLicense: "", militaryStatus: "",
  insuranceStatus: "", taxStatus: "", bloodType: "", education: "",
  guardianName: "", guardianIdProof: "", guardianPhone: "",
  spouseName: "", nationalId: "", childrenCount: "", childrenNames: "",
  familyNationalIds: "", familyNotes: "", emergencyName: "", emergencyPhone: "",
};

function newFormDefaults(): FormState {
  const deptNodes = loadDepartments(DEFAULT_DEPARTMENTS);
  const opts = flattenForSelect(deptNodes);
  const first = opts[0]?.id ?? "";
  return {
    name: "",
    departmentId: first,
    department: first ? getDepartmentPath(deptNodes, first) : "",
    position: "",
    phone: "",
    salary: "",
    salaryCode: "",
    loginEmail: "",
    loginPassword: "",
    annualLeaveDays: "15",
    contractEndDate: "",
    joinDate: new Date().toISOString().split("T")[0],
    maritalStatus: "",
    hasDependents: "",
    familyMembers: [],
    shiftId: "",
    activityBranchId: "",
    workLocationIds: [],
    defaultAttendanceLocationId: "",
    assignedWarehouseId: "",
    floatingAttendance: false,
    overtimeMonthDays: "30",
    overtimeShiftHours: "11",
    overtimeAfterHour: "12",
    gender: "",
    customFields: emptyCustomSlots(5),
    ...EXTRA_TEXT_DEFAULTS,
  };
}

export default function EmployeeFormPage() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const isNew = !!useMatch({ path: "/hr/employees/new", end: true });
  const editMatch = useMatch({ path: "/hr/employees/:employeeId/edit", end: true });
  const editId = editMatch?.params.employeeId;

  const deptNodes = loadDepartments(DEFAULT_DEPARTMENTS);
  const deptOptions = flattenForSelect(deptNodes);
  const shifts = loadShifts(DEFAULT_SHIFTS);
  const activityBranches = loadActivityBranches();
  const allWorkLocs = loadWorkLocations(DEFAULT_WORK_LOCATIONS);
  const allWarehouses = loadWarehouses();

  const [form, setForm] = useState<FormState>(() => newFormDefaults());
  const [ready, setReady] = useState(false);
  const dirtyRef = useRef(false);
  const applyingServerRef = useRef(false);
  const [deviceInfo, setDeviceInfo] = useState<{
    device_model?: string;
    android_version?: string;
    registered_at?: string;
    last_login_at?: string;
    last_ip?: string;
    status?: string;
  } | null>(null);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dirtyRef.current = false;
    let cancelled = false;
    const fillForm = (row: StoredEmployee) => {
    const nodes = loadDepartments(DEFAULT_DEPARTMENTS);
    let departmentId = row.departmentId ?? "";
    if (!departmentId) {
      departmentId = resolveDepartmentIdForLegacyName(nodes, row.department);
    }
    const path = departmentId ? getDepartmentPath(nodes, departmentId) : row.department;
    const savedCustom = (row.customFields ?? []).map((c) => ({ ...c, id: c.id || fmId() }));
    const paddedCustom =
      savedCustom.length >= 5
        ? savedCustom
        : [...savedCustom, ...emptyCustomSlots(5 - savedCustom.length)];
    applyingServerRef.current = true;
    setForm({
      name: row.name,
      departmentId,
      department: path || row.department,
      position: row.position,
      phone: row.phone,
      salary: String(parseNum(row.salary)),
      salaryCode: row.salaryCode ?? "",
      loginEmail: row.loginEmail ?? "",
      loginPassword: "",
      annualLeaveDays: String(row.annualLeaveDays ?? 15),
      contractEndDate: row.contractEndDate ?? "",
      joinDate: row.joinDate ?? "",
      maritalStatus: row.maritalStatus ?? "",
      hasDependents:
        row.hasDependents === true ? "yes" : row.hasDependents === false ? "no" : "",
      familyMembers: (row.familyMembers?.length ? row.familyMembers : []).map((m) => ({
        ...m,
        id: m.id || fmId(),
      })),
      shiftId: row.shiftId ?? "",
      activityBranchId: row.activityBranchId ?? "",
      workLocationIds: employeeWorkLocationIds(row),
      defaultAttendanceLocationId: row.defaultAttendanceLocationId ?? row.primaryWorkLocationId ?? "",
      assignedWarehouseId: row.assignedWarehouseId ?? "",
      floatingAttendance: !!row.floatingAttendance,
      overtimeMonthDays: String(row.overtimeMonthDays ?? 30),
      overtimeShiftHours: String(row.overtimeShiftHours ?? 11),
      overtimeAfterHour: String(row.overtimeAfterHour ?? 12),
      gender: row.gender ?? "",
      customFields: paddedCustom,
      title: row.title ?? "",
      shortName: row.shortName ?? "",
      phone2: row.phone2 ?? "",
      phone3: row.phone3 ?? "",
      email1: row.email1 ?? "",
      email2: row.email2 ?? "",
      facebook: row.facebook ?? "",
      whatsapp: row.whatsapp ?? "",
      wechat: row.wechat ?? "",
      viber: row.viber ?? "",
      imo: row.imo ?? "",
      telegram: row.telegram ?? "",
      twitter: row.twitter ?? "",
      instagram: row.instagram ?? "",
      youtube: row.youtube ?? "",
      bankAccountHolder: row.bankAccountHolder ?? "",
      iban: row.iban ?? "",
      bankAccountNumber: row.bankAccountNumber ?? "",
      bankName: row.bankName ?? "",
      bankSwift: row.bankSwift ?? "",
      bankBranch: row.bankBranch ?? "",
      birthDate: row.birthDate ?? "",
      governorate: row.governorate ?? "",
      district: row.district ?? "",
      address: row.address ?? "",
      ageAtWork: row.ageAtWork ?? "",
      insuranceDate: row.insuranceDate ?? "",
      insuranceNumber: row.insuranceNumber ?? "",
      drivingLicense: row.drivingLicense ?? "",
      militaryStatus: row.militaryStatus ?? "",
      insuranceStatus: row.insuranceStatus ?? "",
      taxStatus: row.taxStatus ?? "",
      bloodType: row.bloodType ?? "",
      education: row.education ?? "",
      guardianName: row.guardianName ?? "",
      guardianIdProof: row.guardianIdProof ?? "",
      guardianPhone: row.guardianPhone ?? "",
      spouseName: row.spouseName ?? "",
      nationalId: row.nationalId ?? "",
      childrenCount: row.childrenCount ?? "",
      childrenNames: row.childrenNames ?? "",
      familyNationalIds: row.familyNationalIds ?? "",
      familyNotes: row.familyNotes ?? "",
      emergencyName: row.emergencyName ?? "",
      emergencyPhone: row.emergencyPhone ?? "",
    });
    };

    const showRow = async () => {
      if (!editId) return false;
      const row =
        loadEmployees([]).find((e) => e.id === editId) ||
        (await getRecord<StoredEmployee>("erp_employees_v1", editId));
      if (!row) return false;
      fillForm(row);
      setReady(true);
      return true;
    };
    const onCloud = () => {
      if (cancelled || dirtyRef.current || isNew || !editId) return;
      void showRow();
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, onCloud);

    void (async () => {
      if (isNew) {
        applyingServerRef.current = true;
        setForm(newFormDefaults());
        setReady(true);
        return;
      }
      if (!editId) {
        setReady(true);
        return;
      }
      if (await showRow()) return;
      if (cancelled) return;
      if (!(await showRow())) {
        toast.error("الموظف غير موجود");
        navigate("/hr/employees", { replace: true });
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, onCloud);
    };
  }, [isNew, editId, navigate]);

  useEffect(() => {
    if (!ready || applyingServerRef.current) {
      applyingServerRef.current = false;
      return;
    }
    dirtyRef.current = true;
  }, [form, ready]);

  useEffect(() => {
    if (!isAdmin || isNew || !editId) {
      setDeviceInfo(null);
      return;
    }
    let cancelled = false;
    void fetchEmployeeDeviceStatus(editId).then((device) => {
      if (!cancelled) setDeviceInfo(device as typeof deviceInfo);
    });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, isNew, editId]);

  const setDepartmentById = (id: string) => {
    const nodes = loadDepartments(DEFAULT_DEPARTMENTS);
    const path = id ? getDepartmentPath(nodes, id) : "";
    setForm((f) => ({ ...f, departmentId: id, department: path }));
  };

  const addFamilyRow = () => {
    setForm((f) => ({
      ...f,
      familyMembers: [...f.familyMembers, { id: fmId(), name: "", relation: "" }],
    }));
  };

  const updateFamily = (id: string, patch: Partial<FamilyMember>) => {
    setForm((f) => ({
      ...f,
      familyMembers: f.familyMembers.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const removeFamily = (id: string) => {
    setForm((f) => ({
      ...f,
      familyMembers: f.familyMembers.filter((m) => m.id !== id),
    }));
  };

  const addCustomField = () => {
    setForm((f) => ({ ...f, customFields: [...f.customFields, { id: fmId(), label: "", value: "" }] }));
  };
  const updateCustomField = (id: string, patch: Partial<CustomField>) => {
    setForm((f) => ({
      ...f,
      customFields: f.customFields.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };
  const removeCustomField = (id: string) => {
    setForm((f) => ({ ...f, customFields: f.customFields.filter((c) => c.id !== id) }));
  };

  const t = (v: string) => v.trim() || undefined;
  const buildExtraFields = (): Partial<StoredEmployee> => ({
    title: t(form.title),
    shortName: t(form.shortName),
    phone2: t(form.phone2),
    phone3: t(form.phone3),
    email1: t(form.email1),
    email2: t(form.email2),
    facebook: t(form.facebook),
    whatsapp: t(form.whatsapp),
    wechat: t(form.wechat),
    viber: t(form.viber),
    imo: t(form.imo),
    telegram: t(form.telegram),
    twitter: t(form.twitter),
    instagram: t(form.instagram),
    youtube: t(form.youtube),
    bankAccountHolder: t(form.bankAccountHolder),
    salaryCode: t(form.salaryCode),
    iban: t(form.iban),
    bankAccountNumber: t(form.bankAccountNumber),
    bankName: t(form.bankName),
    bankSwift: t(form.bankSwift),
    bankBranch: t(form.bankBranch),
    birthDate: t(form.birthDate),
    gender: form.gender || undefined,
    governorate: t(form.governorate),
    district: t(form.district),
    address: t(form.address),
    ageAtWork: t(form.ageAtWork),
    insuranceDate: t(form.insuranceDate),
    insuranceNumber: t(form.insuranceNumber),
    drivingLicense: t(form.drivingLicense),
    militaryStatus: t(form.militaryStatus),
    insuranceStatus: t(form.insuranceStatus),
    taxStatus: t(form.taxStatus),
    bloodType: t(form.bloodType),
    education: t(form.education),
    guardianName: t(form.guardianName),
    guardianIdProof: t(form.guardianIdProof),
    guardianPhone: t(form.guardianPhone),
    spouseName: t(form.spouseName),
    nationalId: t(form.nationalId),
    childrenCount: t(form.childrenCount),
    childrenNames: t(form.childrenNames),
    familyNationalIds: t(form.familyNationalIds),
    familyNotes: t(form.familyNotes),
    emergencyName: t(form.emergencyName),
    emergencyPhone: t(form.emergencyPhone),
    customFields: form.customFields
      .filter((c) => c.label.trim() || c.value.trim())
      .map((c) => ({ id: c.id, label: c.label.trim(), value: c.value.trim() })),
  });

  const handleSave = async () => {
    if (saving) return;
    if (!form.name.trim()) {
      toast.error("الاسم مطلوب للحفظ السريع");
      return;
    }
    if (!form.departmentId) {
      toast.error("القسم مطلوب للحفظ السريع");
      return;
    }
    if (!form.activityBranchId) {
      toast.error("حدد فرع النشاط للموظف حتى لا يظهر في كل الفروع");
      return;
    }
    if (!form.workLocationIds.length) {
      toast.error("حدد مكان عمل واحد على الأقل (مكتب أو مخزن الفرع)");
      return;
    }
    if (!form.position.trim()) {
      toast.error("الوظيفة مطلوبة للحفظ السريع");
      return;
    }
    if (!form.phone.trim()) {
      toast.error("رقم التليفون مطلوب للحفظ السريع");
      return;
    }
    // يُخزَّن الراتب كرقم خام. التنسيق للعرض فقط — تخزينه بصيغة ar-EG يجعله غير قابل للقراءة رقمياً.
    const salaryFormatted = String(parseNum(form.salary));
    const annual = Math.max(0, Number(form.annualLeaveDays) || 0);
    const loginEmail = form.loginEmail.trim() || undefined;
    const pwdTrim = form.loginPassword.trim();
    if (loginEmail && !pwdTrim && isNew) {
      toast.error("أدخل كلمة مرور الدخول مع البريد حتى لا يُحفظ حساب ناقص");
      return;
    }
    if (
      loginEmail &&
      loginEmail.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase()
    ) {
      toast.error("لا يمكن استخدام بريد المدير العام لحساب موظف");
      return;
    }
    const emailLower = loginEmail?.toLowerCase();
    if (emailLower) {
      const staffHit = loadHrStaff().some((x) => x.loginEmail.trim().toLowerCase() === emailLower);
      if (staffHit) {
        toast.error("البريد مستخدم لحساب إداري. استخدم بريداً آخر أو أدر الحساب من صفحة الصلاحيات");
        return;
      }
    }
    const nodes = loadDepartments(DEFAULT_DEPARTMENTS);
    const deptLabel = getDepartmentPath(nodes, form.departmentId);

    const maritalStatus =
      form.maritalStatus === "married" || form.maritalStatus === "single"
        ? form.maritalStatus
        : undefined;
    const hasDependents =
      form.hasDependents === "yes" ? true : form.hasDependents === "no" ? false : undefined;

    const familyClean = form.familyMembers
      .filter((m) => m.name.trim() || m.relation.trim())
      .map((m) => ({
        ...m,
        name: m.name.trim(),
        relation: m.relation.trim(),
        phone: m.phone?.trim() || undefined,
        birthYear: m.birthYear?.trim() || undefined,
        notes: m.notes?.trim() || undefined,
      }));

    const workLocationIds = [...new Set(form.workLocationIds.filter(Boolean))];
    const defaultAttendanceLocationId = workLocationIds.includes(form.defaultAttendanceLocationId)
      ? form.defaultAttendanceLocationId
      : workLocationIds[0];
    const primaryWorkLocationId = workLocationIds[0];

    setSaving(true);
    const list = loadEmployees([]);
    if (emailLower) {
      const empHit = list.some(
        (x) => x.loginEmail?.trim().toLowerCase() === emailLower && x.id !== editId
      );
      if (empHit) {
        setSaving(false);
        toast.error("البريد مستخدم لموظف آخر");
        return;
      }
    }

    if (isNew) {
      const id = nextEmployeeId(list);
      const row: StoredEmployee = {
        id,
        name: form.name.trim(),
        department: deptLabel,
        departmentId: form.departmentId,
        position: form.position.trim(),
        phone: form.phone.trim(),
        salary: salaryFormatted,
        salaryCode: form.salaryCode.trim() || id,
        joinDate: form.joinDate.trim() || new Date().toISOString().split("T")[0],
        status: "active",
        loginEmail,
        loginPasswordHash: pwdTrim ? await hashAccountPassword(pwdTrim) : undefined,
        annualLeaveDays: annual,
        contractEndDate: form.contractEndDate.trim() || undefined,
        maritalStatus,
        hasDependents,
        familyMembers: familyClean.length ? familyClean : undefined,
        shiftId: form.shiftId || undefined,
        activityBranchId: form.activityBranchId || undefined,
        workLocationIds,
        primaryWorkLocationId: primaryWorkLocationId || undefined,
        defaultAttendanceLocationId: defaultAttendanceLocationId || undefined,
        updatedAtMs: Date.now(),
        assignedWarehouseId: form.assignedWarehouseId || undefined,
        floatingAttendance: form.floatingAttendance || undefined,
        overtimeMonthDays: Number(form.overtimeMonthDays) || 30,
        overtimeShiftHours: Number(form.overtimeShiftHours) || 11,
        overtimeAfterHour: Number(form.overtimeAfterHour) || 12,
        ...buildExtraFields(),
      };
      const saved = await createRecord("erp_employees_v1", row as unknown as Record<string, unknown>);
      if (!saved.ok) {
        setSaving(false);
        toast.error(saved.error || "تعذر حفظ الموظف.");
        return;
      }
      pinLocalSyncKey("erp_employees_v1");
      if (row.loginEmail && row.loginPasswordHash) syncPortalLoginFromEmployee(row);
      try {
        applyEmployeeToCurrentPayroll(row);
      } catch {
        /* المرتبات لا توقف الحفظ */
      }
      toast.success("تم إضافة الموظف");
      void pushEmployeesNow().catch((err) => {
        toast.error(err instanceof Error ? err.message : "الموظف اتحفظ هنا، لكن الرفع للسحابة فشل");
      });
    } else if (editId) {
      const prev = list.find((e) => e.id === editId);
      if (!prev) {
        setSaving(false);
        toast.error("الموظف غير موجود");
        return;
      }
      const row: StoredEmployee = {
        ...prev,
        name: form.name.trim(),
        department: deptLabel,
        departmentId: form.departmentId,
        position: form.position.trim(),
        phone: form.phone.trim(),
        salary: salaryFormatted,
        salaryCode: form.salaryCode.trim() || undefined,
        joinDate: form.joinDate.trim() || prev.joinDate,
        loginEmail,
        // كلمة مرور فارغة = الإبقاء على الحالية
        loginPassword: pwdTrim ? undefined : prev.loginPassword,
        loginPasswordHash: pwdTrim ? await hashAccountPassword(pwdTrim) : prev.loginPasswordHash,
        annualLeaveDays: annual,
        contractEndDate: form.contractEndDate.trim() || undefined,
        maritalStatus,
        hasDependents,
        familyMembers: familyClean.length ? familyClean : undefined,
        shiftId: form.shiftId || undefined,
        activityBranchId: form.activityBranchId || undefined,
        workLocationIds,
        primaryWorkLocationId: primaryWorkLocationId || undefined,
        defaultAttendanceLocationId: defaultAttendanceLocationId || undefined,
        updatedAtMs: Date.now(),
        assignedWarehouseId: form.assignedWarehouseId || undefined,
        floatingAttendance: form.floatingAttendance || undefined,
        overtimeMonthDays: Number(form.overtimeMonthDays) || 30,
        overtimeShiftHours: Number(form.overtimeShiftHours) || 11,
        overtimeAfterHour: Number(form.overtimeAfterHour) || 12,
        ...buildExtraFields(),
      };
      const saved = await updateRecord("erp_employees_v1", editId, row as unknown as Record<string, unknown>);
      if (!saved.ok) {
        setSaving(false);
        toast.error(saved.error || "تعذر حفظ تعديل الموظف.");
        return;
      }
      pinLocalSyncKey("erp_employees_v1");
      if (row.loginEmail && row.loginPasswordHash) syncPortalLoginFromEmployee(row);
      try {
        applyEmployeeToCurrentPayroll(row);
      } catch {
        /* المرتبات لا توقف الحفظ */
      }
      toast.success("تم حفظ التعديلات");
      void pushEmployeesNow().catch((err) => {
        toast.error(err instanceof Error ? err.message : "التعديل اتحفظ هنا، لكن الرفع للسحابة فشل");
      });
    }
    navigate("/hr/employees");
  };

  const txt = (
    key: keyof FormState,
    label: string,
    opts?: { type?: string; dir?: string; placeholder?: string }
  ) => (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input
        type={opts?.type}
        dir={opts?.dir}
        placeholder={opts?.placeholder}
        value={(form[key] as string) ?? ""}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  if (!ready) {
    return (
      <div className="py-16 text-center text-muted-foreground text-sm">جاري تحميل البيانات…</div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-10">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/employees">
            <ArrowRight className="h-4 w-4 ml-1" />
            رجوع للقائمة
          </Link>
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/hr/employees/departments">هيكل الأقسام</Link>
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/hr/employees/shifts">الشيفتات</Link>
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/hr/employees/holidays">الأعياد والإجازات</Link>
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/hr/locations">أماكن العمل</Link>
        </Button>
      </div>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {isNew ? "إضافة موظف جديد" : "تعديل بيانات الموظف"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          حفظ سريع: الاسم + القسم + الوظيفة + التليفون فقط. باقي البيانات اختيارية وتُستكمل لاحقاً.
        </p>
      </div>

      <FormCard title="بيانات العامل — التواصل والبنك">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label className="text-xs">كود الموظف</Label>
              <Input readOnly className="bg-muted font-mono" value={isNew ? "(يُولَّد عند الحفظ)" : editId || ""} />
            </div>
            <div>
              <Label className="text-xs">اللقب (سيد / سيدة)</Label>
              <Select value={form.title || "unset"} onValueChange={(v) => setForm({ ...form, title: v === "unset" ? "" : v })}>
                <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unset">— غير محدد —</SelectItem>
                  <SelectItem value="سيد">سيد</SelectItem>
                  <SelectItem value="سيدة">سيدة</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {txt("shortName", "الاسم المختصر")}
            <div className="sm:col-span-2">
              <Label className="text-xs">اسم الموظف *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">الرقم القومي</Label>
              <Input
                dir="ltr"
                inputMode="numeric"
                maxLength={14}
                placeholder="14 رقم"
                value={form.nationalId}
                onChange={(e) => setForm({ ...form, nationalId: e.target.value.replace(/\D/g, "").slice(0, 14) })}
              />
            </div>
            {txt("phone", "رقم التليفون 1 *")}
            {txt("phone2", "رقم التليفون 2")}
            {txt("phone3", "رقم التليفون 3")}
            {txt("email1", "البريد الإلكتروني 1", { type: "email", dir: "ltr" })}
            {txt("email2", "البريد الإلكتروني 2", { type: "email", dir: "ltr" })}
            {txt("facebook", "فيس بوك")}
            {txt("bankAccountHolder", "اسم صاحب الحساب")}
            {txt("salaryCode", "كود الراتب", { dir: "ltr" })}
            {txt("iban", "رقم الآي بان", { dir: "ltr" })}
            {txt("bankAccountNumber", "رقم الحساب", { dir: "ltr" })}
            {txt("bankName", "اسم البنك")}
            {txt("bankSwift", "الرمز التعريفي للبنك", { dir: "ltr" })}
            {txt("bankBranch", "الفرع")}
            <div>
              <Label className="text-xs">القسم *</Label>
              <Select value={form.departmentId} onValueChange={(id) => setDepartmentById(id)}>
                <SelectTrigger><SelectValue placeholder="اختر القسم" /></SelectTrigger>
                <SelectContent className="max-h-72">
                  {deptOptions.map((o) => (
                    <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground mt-1">
                <Link className="text-primary underline" to="/hr/employees/departments">إدارة الأقسام</Link>
              </p>
            </div>
            <div>
              <Label className="text-xs">المسمى الوظيفي *</Label>
              <Input value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">الشفت</Label>
              <Select value={form.shiftId || "none"} onValueChange={(v) => setForm({ ...form, shiftId: v === "none" ? "" : v })}>
                <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— غير محدد —</SelectItem>
                  {shifts.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}{s.split ? " (فترتين)" : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">الراتب الصافي في اليد (ج.م)</Label>
              <Input type="number" value={form.salary} onChange={(e) => setForm({ ...form, salary: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">رصيد الإجازات عند الإضافة (يوم) — الافتراضي 15</Label>
              <Input type="number" min={0} value={form.annualLeaveDays} onChange={(e) => setForm({ ...form, annualLeaveDays: e.target.value })} />
              <p className="text-[11px] text-muted-foreground mt-1">يُدخل يدوياً لكل موظف. يُضاف يوم وربع عن كل شهر خدمة.</p>
            </div>
            <div>
              <Label className="text-xs">تاريخ انتهاء العقد</Label>
              <Input type="date" value={form.contractEndDate} onChange={(e) => setForm({ ...form, contractEndDate: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">أيام الشهر لحساب الإضافي</Label>
              <Input type="number" min={1} value={form.overtimeMonthDays} onChange={(e) => setForm({ ...form, overtimeMonthDays: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">ساعات الوردية (الإضافي)</Label>
              <Input type="number" min={1} value={form.overtimeShiftHours} onChange={(e) => setForm({ ...form, overtimeShiftHours: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">الإضافي يبدأ بعد الساعة</Label>
              <Input type="number" min={1} value={form.overtimeAfterHour} onChange={(e) => setForm({ ...form, overtimeAfterHour: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">فرع النشاط *</Label>
              <Select
                value={form.activityBranchId || "none"}
                onValueChange={(v) => {
                  const activityBranchId = v === "none" ? "" : v;
                  const nextLocs = workLocationsForActivityBranch(activityBranchId || undefined, allWorkLocs);
                  const allowed = new Set(nextLocs.map((l) => l.id));
                  const workLocationIds = form.workLocationIds.filter((id) => !activityBranchId || allowed.has(id));
                  const nextWh = warehousesForActivityBranch(activityBranchId || undefined, activityBranches, allWarehouses);
                  const assignedWarehouseId =
                    nextWh.some((w) => w.id === form.assignedWarehouseId) ? form.assignedWarehouseId : "";
                  setForm({
                    ...form,
                    activityBranchId,
                    workLocationIds,
                    assignedWarehouseId,
                    defaultAttendanceLocationId: workLocationIds.includes(form.defaultAttendanceLocationId)
                      ? form.defaultAttendanceLocationId
                      : workLocationIds[0] || "",
                  });
                }}
              >
                <SelectTrigger><SelectValue placeholder="اختر الفرع" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— اختر فرع النشاط —</SelectItem>
                  {activityBranches.filter((b) => b.isActive !== false).map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.code} — {b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground mt-1">
                <Link className="text-primary underline" to="/warehouse/branches">فروع النشاط</Link>
                {" · "}
                <Link className="text-primary underline" to="/hr/locations">أماكن العمل</Link>
              </p>
            </div>
            <div>
              <Label className="text-xs">المخزن المعيّن</Label>
              <Select value={form.assignedWarehouseId || "none"} onValueChange={(v) => setForm({ ...form, assignedWarehouseId: v === "none" ? "" : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {warehousesForActivityBranch(form.activityBranchId || undefined, activityBranches, allWarehouses).map((w) => (
                    <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
      </FormCard>

      <FormCard title="أماكن العمل" defaultOpen>
          <p className="text-[11px] text-muted-foreground">
            عيّن للموظف أكثر من مكان عمل — كل مكان له لوكيشن بصمة مستقل. بعد إنشاء الموظف يمكن فتح التعديل وإضافة أماكن جديدة في أي وقت.
          </p>
          <div className="space-y-2 rounded-md border border-border p-3">
            {workLocationsForActivityBranch(form.activityBranchId || undefined, allWorkLocs).length === 0 ? (
              <p className="text-xs text-muted-foreground">
                لا توجد أماكن عمل لهذا الفرع.{" "}
                <Link className="text-primary underline" to="/hr/locations/new">أضف مكان عمل</Link>
              </p>
            ) : (
              workLocationsForActivityBranch(form.activityBranchId || undefined, allWorkLocs).map((l) => {
                const checked = form.workLocationIds.includes(l.id);
                const kind =
                  l.kind === "warehouse" ? "مخزن" : l.kind === "shop" ? "محل" : l.kind === "office" ? "مكتب" : "أخرى";
                const geo = l.lat && l.lng ? `${l.lat}, ${l.lng}` : "بدون إحداثيات";
                return (
                  <label key={l.id} className="flex items-start gap-2 text-sm cursor-pointer">
                    <Checkbox
                      className="mt-0.5"
                      checked={checked}
                      onCheckedChange={(v) => {
                        const on = v === true;
                        const next = on
                          ? [...form.workLocationIds, l.id]
                          : form.workLocationIds.filter((id) => id !== l.id);
                        const nextDefault = next.includes(form.defaultAttendanceLocationId)
                          ? form.defaultAttendanceLocationId
                          : (next[0] || "");
                        const picked = allWorkLocs.find((x) => x.id === l.id);
                        setForm({
                          ...form,
                          workLocationIds: next,
                          defaultAttendanceLocationId: nextDefault,
                          activityBranchId: form.activityBranchId || picked?.activityBranchId || "",
                          assignedWarehouseId:
                            form.assignedWarehouseId ||
                            (on ? picked?.warehouseId || "" : ""),
                        });
                        if (editId) {
                          const saved = persistEmployeeWorkLocations(editId, next, nextDefault);
                          if (saved) {
                            pinLocalSyncKey("erp_employees_v1");
                            pinLocalSyncKey("erp_hr_work_locations_v1");
                            toast.success(on ? `تم ربط «${l.name}» بحساب الموظف` : `تم فك «${l.name}» من حساب الموظف`);
                            void pushEmployeesNow().catch((err) => {
                              toast.error(err instanceof Error ? err.message : "مكان العمل اتحفظ هنا، لكن الرفع للسحابة فشل");
                            });
                          }
                        }
                      }}
                    />
                    <span>
                      <span className="font-medium">{l.name}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {kind} — {geo}
                        {l.radiusMeters ? ` — نطاق ${l.radiusMeters}م` : ""}
                      </span>
                    </span>
                  </label>
                );
              })
            )}
          </div>
          {form.workLocationIds.length > 1 && (
            <div>
              <Label className="text-xs">مكان البصمة الافتراضي</Label>
              <Select
                value={form.defaultAttendanceLocationId || form.workLocationIds[0]}
                onValueChange={(v) => {
                  setForm({ ...form, defaultAttendanceLocationId: v });
                  if (editId) {
                    persistEmployeeWorkLocations(editId, form.workLocationIds, v);
                    pinLocalSyncKey("erp_employees_v1");
                    void pushEmployeesNow().catch(() => undefined);
                  }
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {form.workLocationIds.map((id) => {
                    const loc = allWorkLocs.find((l) => l.id === id);
                    return (
                      <SelectItem key={`d-${id}`} value={id}>{loc?.name || id}</SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm mt-2">
            <Checkbox
              checked={form.floatingAttendance}
              onCheckedChange={(v) => setForm({ ...form, floatingAttendance: v === true })}
            />
            حضور ميداني (سائق/مندوب) — لا يُغلق الحضور تلقائياً عند مغادرة نطاق GPS
          </label>
      </FormCard>

      <FormCard title="بيانات عامة">
          <div className="grid gap-4 sm:grid-cols-3">
            {txt("birthDate", "تاريخ الميلاد", { type: "date" })}
            <div>
              <Label className="text-xs">الجنس</Label>
              <Select value={form.gender || "unset"} onValueChange={(v) => setForm({ ...form, gender: v === "unset" ? "" : (v as "male" | "female") })}>
                <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unset">— غير محدد —</SelectItem>
                  <SelectItem value="male">ذكر</SelectItem>
                  <SelectItem value="female">أنثى</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {txt("governorate", "المحافظة")}
            {txt("district", "المركز")}
            {txt("address", "العنوان")}
            {txt("joinDate", "تاريخ التعيين", { type: "date" })}
            {txt("ageAtWork", "العمر عند العمل")}
            {txt("insuranceDate", "تاريخ التأمين", { type: "date" })}
            {txt("insuranceNumber", "الرقم التأميني", { dir: "ltr" })}
            {txt("drivingLicense", "رخصة قيادة")}
            {txt("militaryStatus", "موقف التجنيد")}
            {txt("insuranceStatus", "الموقف التأميني")}
            {txt("bloodType", "فصيلة الدم")}
            {txt("education", "المؤهل الدراسي")}
            {txt("guardianName", "اسم الوصي")}
            {txt("guardianIdProof", "إثبات شخصية الوصي", { dir: "ltr" })}
            {txt("guardianPhone", "رقم تليفون الوصي")}
          </div>
      </FormCard>

      {isAdmin && !isNew && editId ? (
        <FormCard title="جهاز أندرويد المعتمد" className="border-primary/20">
          <p className="text-xs text-muted-foreground leading-relaxed">
            كل موظف يدخل من جهاز واحد. إعادة التعيين تلغي الجلسات وتسمح بتسجيل جهاز جديد.
          </p>
          {deviceInfo ? (
            <div className="text-sm space-y-1 font-mono" dir="ltr">
              <div>{deviceInfo.device_model || "—"}</div>
              <div>Android {deviceInfo.android_version || "—"}</div>
              <div>last IP {deviceInfo.last_ip || "—"}</div>
              <div>login {deviceInfo.last_login_at || "—"}</div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">لا يوجد جهاز مربوط حالياً.</p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={deviceBusy || !deviceInfo}
            onClick={async () => {
              if (!editId) return;
              setDeviceBusy(true);
              try {
                await adminResetEmployeeDevice(editId);
                setDeviceInfo(null);
                toast.success("تم إلغاء ربط الجهاز");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "تعذر إعادة التعيين");
              } finally {
                setDeviceBusy(false);
              }
            }}
          >
            إعادة تعيين الجهاز
          </Button>
        </FormCard>
      ) : null}

      <FormCard title="حساب الدخول — بوابة الموظف" className="border-primary/20">
          <p className="text-xs text-muted-foreground leading-relaxed">
            إذا عيّنت بريداً وكلمة مرور، يدخل الموظف من شاشة النظام ويرى حضوره وإجازاته وراتبه ومهامه فقط.
            {isAdmin ? (
              <>
                {" "}
                صلاحيات الوحدات الإدارية تُحدد من{" "}
                <Link className="text-primary underline" to="/admin/accounts">
                  حسابات وصلاحيات الموظفين
                </Link>
                .
              </>
            ) : (
              " صلاحيات الوحدات الإدارية يحددها المدير العام من صفحة الحسابات."
            )}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="text-xs">بريد الدخول</Label>
              <Input
                type="text"
                inputMode="email"
                dir="ltr"
                className="font-mono"
                autoComplete="username"
                value={form.loginEmail}
                onChange={(e) => setForm({ ...form, loginEmail: e.target.value })}
                placeholder="emp.name@company.com أو EMP-011"
              />
            </div>
            <div>
              <Label className="text-xs">كلمة المرور</Label>
              <Input
                type="password"
                dir="ltr"
                placeholder={isNew ? "" : "اتركها فارغة للإبقاء"}
                value={form.loginPassword}
                onChange={(e) => setForm({ ...form, loginPassword: e.target.value })}
              />
            </div>
          </div>
      </FormCard>

      <FormCard title="بيانات الأسرة">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>الحالة الاجتماعية</Label>
              <Select
                value={form.maritalStatus || "unset"}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    maritalStatus: v === "unset" ? "" : (v as "married" | "single"),
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unset">— غير محدد —</SelectItem>
                  <SelectItem value="married">متزوج</SelectItem>
                  <SelectItem value="single">غير متزوج</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>المعالون</Label>
              <Select
                value={form.hasDependents || "unset"}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    hasDependents: v === "unset" ? "" : (v as "yes" | "no"),
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unset">— غير محدد —</SelectItem>
                  <SelectItem value="yes">يعول</SelectItem>
                  <SelectItem value="no">لا يعول</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {txt("spouseName", "اسم الزوج أو الزوجة")}
            {txt("childrenCount", "عدد الأبناء", { type: "number" })}
            {txt("childrenNames", "أسماء الأبناء")}
            {txt("emergencyName", "اسم شخص للطوارئ")}
            {txt("emergencyPhone", "رقم شخص للطوارئ")}
          </div>
          <div>
            <Label className="text-xs">ملاحظات أسرية</Label>
            <Textarea
              rows={2}
              value={form.familyNotes}
              onChange={(e) => setForm({ ...form, familyNotes: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-base">أفراد الأسرة</Label>
              <Button type="button" variant="outline" size="sm" onClick={addFamilyRow}>
                <Plus className="h-4 w-4 ml-1" />
                إضافة فرد
              </Button>
            </div>
            {form.familyMembers.length === 0 ? (
              <p className="text-sm text-muted-foreground">لا توجد أفراد مسجّلون — اضغط «إضافة فرد» إن لزم</p>
            ) : (
              <div className="space-y-3">
                {form.familyMembers.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg border bg-muted/20 p-3 space-y-2 grid gap-2 sm:grid-cols-2"
                  >
                    <div className="sm:col-span-2 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-destructive h-8 w-8"
                        onClick={() => removeFamily(m.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div>
                      <Label className="text-xs">الاسم</Label>
                      <Input
                        value={m.name}
                        onChange={(e) => updateFamily(m.id, { name: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">صلة القرابة</Label>
                      <Input
                        value={m.relation}
                        onChange={(e) => updateFamily(m.id, { relation: e.target.value })}
                        placeholder="مثال: زوجة، ابن"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">الهاتف (اختياري)</Label>
                      <Input
                        value={m.phone ?? ""}
                        onChange={(e) => updateFamily(m.id, { phone: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">سنة الميلاد (اختياري)</Label>
                      <Input
                        value={m.birthYear ?? ""}
                        onChange={(e) => updateFamily(m.id, { birthYear: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-xs">ملاحظات</Label>
                      <Textarea
                        rows={2}
                        value={m.notes ?? ""}
                        onChange={(e) => updateFamily(m.id, { notes: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
      </FormCard>

      <FormCard title="5 خانات فارغة (حقول مخصصة)">
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={addCustomField}>
              <Plus className="h-4 w-4 ml-1" />
              إضافة خانة
            </Button>
          </div>
          <div className="space-y-2">
            {form.customFields.map((c, idx) => (
              <div key={c.id} className="grid gap-2 sm:grid-cols-[1fr,1fr,auto] items-end">
                <div>
                  <Label className="text-xs">خانة {idx + 1} — الاسم</Label>
                  <Input value={c.label} onChange={(e) => updateCustomField(c.id, { label: e.target.value })} placeholder="اسم الحقل" />
                </div>
                <div>
                  <Label className="text-xs">القيمة</Label>
                  <Input value={c.value} onChange={(e) => updateCustomField(c.id, { value: e.target.value })} />
                </div>
                <Button type="button" variant="ghost" size="icon" className="text-destructive h-9 w-9" onClick={() => removeCustomField(c.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
      </FormCard>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => void handleSave()} disabled={saving} loading={saving}>
          {saving ? "جاري الحفظ…" : isNew ? "حفظ وإضافة" : "حفظ التعديلات"}
        </Button>
        <Button variant="outline" asChild>
          <Link to="/hr/employees">إلغاء</Link>
        </Button>
      </div>
    </div>
  );
}
