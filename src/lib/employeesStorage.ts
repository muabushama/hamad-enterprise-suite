import { markSystemDataActive, hrResetAtMs } from "@/lib/systemDataBackup";
import { parseTombstoneMap, unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import { peekCommitted } from "@/lib/erpCommittedCache";
import { loadPurgedEmployeeIds, normalizePurgedId } from "@/lib/hrPurgedEmployees";
import type { WorkLocation } from "@/lib/workLocationsStorage";

const KEY = "erp_employees_v1";
export const ERP_EMPLOYEES_CHANGED_EVENT = "erp-employees-changed";

export type FamilyMember = {
  id: string;
  name: string;
  relation: string;
  phone?: string;
  birthYear?: string;
  notes?: string;
};

/** fixtures للاختبارات فقط — ممنوع حقنهم في التخزين الفاضي */
export const DEFAULT_EMPLOYEES: StoredEmployee[] = [
  {
    id: "EMP-001",
    name: "أحمد محمد علي",
    department: "المبيعات",
    position: "مندوب مبيعات",
    phone: "01012345678",
    salary: "8,000",
    joinDate: "2024-01-15",
    contractEndDate: "2026-06-15",
    status: "active",
    annualLeaveDays: 15,
    loginEmail: "ahmed.sales@hamad.local",
    loginPassword: "1234",
  },
  {
    id: "EMP-002",
    name: "محمود حسن إبراهيم",
    department: "المخازن",
    position: "مسؤول مخزن",
    phone: "01112345678",
    salary: "7,500",
    joinDate: "2023-06-01",
    status: "active",
    annualLeaveDays: 15,
    loginEmail: "mahmoud.store@hamad.local",
    loginPassword: "1234",
  },
  { id: "EMP-003", name: "خالد أحمد محمد", department: "المشتريات", position: "مسؤول مشتريات", phone: "01212345678", salary: "9,000", joinDate: "2023-03-15", status: "active", annualLeaveDays: 15 },
  { id: "EMP-004", name: "سارة محمد علي", department: "المحاسبة", position: "محاسبة", phone: "01512345678", salary: "8,500", joinDate: "2024-02-01", status: "active", annualLeaveDays: 15 },
  { id: "EMP-005", name: "عمر حسين", department: "المخازن", position: "عامل مخزن", phone: "01012345999", salary: "5,000", joinDate: "2025-01-01", status: "active", annualLeaveDays: 15 },
];

export type CustomField = { id: string; label: string; value: string };

export type StoredEmployee = {
  id: string;
  name: string;
  /** مسار عرضي للقسم (متوافق مع البيانات القديمة) */
  department: string;
  /** معرّف عقدة من هيكل الأقسام عند الاختيار من القائمة */
  departmentId?: string;
  position: string;
  phone: string;
  salary: string;
  joinDate: string;
  /** تاريخ انتهاء العقد — لإشعارات التجديد */
  contractEndDate?: string;
  status: string;
  loginEmail?: string;
  /** @deprecated نص صريح — يُرحَّل إلى loginPasswordHash تلقائياً */
  loginPassword?: string;
  loginPasswordHash?: string;
  annualLeaveDays?: number;
  /** أيام الشهر لحساب الإضافي — افتراضي 30 */
  overtimeMonthDays?: number;
  /** ساعات الوردية لحساب الإضافي — افتراضي 11 */
  overtimeShiftHours?: number;
  /** يبدأ الإضافي بعد هذه الساعة من الحضور — افتراضي 12 */
  overtimeAfterHour?: number;
  maritalStatus?: "married" | "single";
  /** يعول / لا يعول */
  hasDependents?: boolean;
  familyMembers?: FamilyMember[];
  shiftId?: string;
  /** فرع النشاط المرتبط بالموظف (مكتب + مخازن الفرع) */
  activityBranchId?: string;
  /** أماكن العمل المعتمدة للموظف (كل مكان بلوكيشن/بصمة مستقل) */
  workLocationIds?: string[];
  primaryWorkLocationId?: string;
  defaultAttendanceLocationId?: string;
  /** مخزن العمل الافتراضي (معرّف WH-xxx) */
  assignedWarehouseId?: string;
  /** حضور ميداني: لا يُنهى الجلسة تلقائياً عند مغادرة نطاق GPS */
  floatingAttendance?: boolean;

  // ─── بيانات الدخول والتواصل والبنك (صورة الموظف) ───
  title?: string;            // اللقب: سيد / سيدة
  shortName?: string;        // الاسم المختصر
  phone2?: string;
  phone3?: string;
  /** بريد تواصل 1 (منفصل عن بريد الدخول) */
  email1?: string;
  email2?: string;
  facebook?: string;
  whatsapp?: string;
  wechat?: string;
  viber?: string;
  imo?: string;
  telegram?: string;
  twitter?: string;
  instagram?: string;
  youtube?: string;
  bankAccountHolder?: string; // اسم صاحب الحساب
  salaryCode?: string;        // كود الراتب
  iban?: string;              // رقم الآي بان
  bankAccountNumber?: string; // رقم الحساب
  bankName?: string;
  bankSwift?: string;         // الرمز التعريفي للبنك
  bankBranch?: string;        // الفرع

  // ─── بيانات عامة ───
  birthDate?: string;
  gender?: "male" | "female";
  governorate?: string;      // المحافظة
  district?: string;         // المركز
  address?: string;
  ageAtWork?: string;        // العمر عند العمل
  insuranceDate?: string;    // تاريخ التأمين
  insuranceNumber?: string;  // الرقم التأميني
  drivingLicense?: string;   // رخصة قيادة
  militaryStatus?: string;   // موقف التجنيد
  insuranceStatus?: string;  // الموقف التأميني
  taxStatus?: string;        // الموقف الضريبي
  bloodType?: string;        // فصيلة الدم
  education?: string;        // المؤهل الدراسي
  guardianName?: string;     // اسم الوصي
  guardianIdProof?: string;  // إثبات شخصية الوصي
  guardianPhone?: string;    // رقم تليفون الوصي

  // ─── بيانات أساسية ───
  nationalId?: string;       // الرقم القومي

  // ─── بيانات الأسرة ───
  spouseName?: string;       // اسم الزوج/الزوجة
  childrenCount?: string;    // عدد الأبناء
  childrenNames?: string;    // أسماء الأبناء
  familyNationalIds?: string;
  familyNotes?: string;      // ملاحظات أسرية
  emergencyName?: string;    // اسم شخص للطوارئ
  emergencyPhone?: string;   // رقم شخص للطوارئ

  /** موظف تجريبي لكشف المرتبات — لا يُحفظ مع بيانات النظام */
  isDemo?: boolean;
  /** ختم محلي — يمنع شواهد الحذف القديمة من مسح الموظف بعد رجوعه من الشيت */
  updatedAtMs?: number;
  notes?: string;

  /** حقول مخصصة فارغة (5 خانات فارغة) */
  customFields?: CustomField[];
};

/**
 * يحوّل الراتب المخزَّن بصيغة عرض ("٨٬٠٠٠") إلى رقم خام.
 *
 * التطبيع عند القراءة وليس عند الحفظ فقط، لأن المزامنة السحابية قد تُعيد نسخة
 * قديمة بصيغة ar-EG من جهاز آخر.
 */
function normalizeSalaryField(row: StoredEmployee): StoredEmployee {
  const raw = String(row.salary ?? "");
  if (!raw || !/[^\d.]/.test(raw)) return row;
  const value = Number(
    raw
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
      .replace(/[٬,]/g, "")
      .replace(/[٫]/g, ".")
      .replace(/[^\d.-]/g, "")
  );
  if (!Number.isFinite(value) || value <= 0) return row;
  return { ...row, salary: String(value) };
}

export function isExactDefaultSeedEmployee(
  emp: Pick<StoredEmployee, "id" | "name" | "phone"> & { loginEmail?: string },
): boolean {
  return DEFAULT_EMPLOYEES.some(
    (seed) =>
      seed.id === emp.id &&
      seed.name === emp.name &&
      seed.phone === emp.phone &&
      String(seed.loginEmail || "") === String(emp.loginEmail || ""),
  );
}

export function stripDefaultSeedEmployees(list: StoredEmployee[]): StoredEmployee[] {
  return list.filter((emp) => !isExactDefaultSeedEmployee(emp));
}

/** يشيل صفوف السييد من قيمة KV قبل الكتابة من السحابة */
export function sanitizeEmployeesStorageValue(value: string): string {
  try {
    const parsed = JSON.parse(value) as StoredEmployee[];
    if (!Array.isArray(parsed)) return value;
    const next = withoutPurgedEmployees(stripDefaultSeedEmployees(parsed));
    return next.length === parsed.length ? value : JSON.stringify(next);
  } catch {
    return value;
  }
}

/** يمسح السييد المحفوظ محليًا من غير طابور رفع للسحابة */
export function purgeDefaultSeedEmployeesFromStorage(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as StoredEmployee[];
    if (!Array.isArray(parsed)) return false;
    const next = stripDefaultSeedEmployees(parsed);
    if (next.length === parsed.length) return false;
    const json = JSON.stringify(next.map(normalizeSalaryField));
    employeesCacheRaw = undefined;
    if (next.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, json);
    if (typeof window !== "undefined") window.dispatchEvent(new Event(ERP_EMPLOYEES_CHANGED_EVENT));
    return true;
  } catch {
    return false;
  }
}

let employeesCacheRaw: string | null | undefined;
let employeesCache: StoredEmployee[] = [];

export function resetEmployeesCache() {
  employeesCacheRaw = undefined;
  employeesCache = [];
}

/** التخزين الفاضي = قائمة فاضية. الـ fallback التجريبي متعطل عشان ما يبوّظش البيانات أثناء التحميل */
export function loadEmployees(_fallback: StoredEmployee[] = []): StoredEmployee[] {
  try {
    const raw = peekCommitted(KEY) ?? (typeof localStorage === "undefined" ? null : localStorage.getItem(KEY));
    if (raw === employeesCacheRaw) return employeesCache;
    employeesCacheRaw = raw;
    if (!raw) {
      employeesCache = [];
      return employeesCache;
    }
    const parsed = JSON.parse(raw) as StoredEmployee[];
    if (!Array.isArray(parsed)) {
      employeesCache = [];
      return employeesCache;
    }
    employeesCache = withoutPurgedEmployees(parsed).map(normalizeSalaryField);
    return employeesCache;
  } catch {
    employeesCacheRaw = undefined;
    employeesCache = [];
    return [];
  }
}

/** الموظف المحذوف نهائي (صف أحمر) ما يرجعش من السحابة ولا من نسخة قديمة */
function withoutPurgedEmployees(list: StoredEmployee[]): StoredEmployee[] {
  const purged = loadPurgedEmployeeIds();
  if (!purged.size) return list;
  return list.filter((emp) => !purged.has(normalizePurgedId(emp?.id)));
}

export function saveEmployees(data: StoredEmployee[]): boolean {
  employeesCacheRaw = undefined;
  if (data.length > 0) markSystemDataActive();
  try {
    const ts = Date.now();
    const stamped = data.map((emp) => ({ ...emp, updatedAtMs: emp.updatedAtMs && emp.updatedAtMs > ts ? emp.updatedAtMs : ts }));
    unmarkTombstoneIds(
      KEY,
      stamped.flatMap((emp) => [emp.id, emp.salaryCode || ""]),
    );
    localStorage.setItem(KEY, JSON.stringify(stamped));
    if (typeof window !== "undefined") window.dispatchEvent(new Event(ERP_EMPLOYEES_CHANGED_EVENT));
    return true;
  } catch {
    return false;
  }
}

function asLocationIdList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => asLocationIdList(item));
  }
  const text = String(value ?? "").trim();
  if (!text) return [];
  return text.split(/[|,]/).map((part) => part.trim()).filter(Boolean);
}

/** أماكن العمل المعتمدة — يدمج القائمة الجديدة مع الحقول القديمة */
export function employeeWorkLocationIds(
  emp:
    | (Pick<StoredEmployee, "workLocationIds" | "primaryWorkLocationId" | "defaultAttendanceLocationId"> &
        Record<string, unknown>)
    | undefined,
): string[] {
  if (!emp) return [];
  const extra = emp as Record<string, unknown>;
  const explicit = asLocationIdList(emp.workLocationIds);
  if (explicit.length) return [...new Set(explicit.map((id) => String(id).trim()))];
  const ids = [
    ...asLocationIdList(extra.workLocationId),
    ...asLocationIdList(extra.locationId),
    emp.primaryWorkLocationId,
    emp.defaultAttendanceLocationId,
  ].filter((id): id is string => !!id && String(id).trim().length > 0);
  return [...new Set(ids.map((id) => String(id).trim()))];
}

function findWorkLocation(locations: WorkLocation[], key: string): WorkLocation | undefined {
  const needle = key.trim().toLowerCase();
  if (!needle) return undefined;
  return (
    locations.find((loc) => loc.id.trim().toLowerCase() === needle) ||
    locations.find((loc) => loc.name.trim().toLowerCase() === needle)
  );
}

/** أماكن البصمة الخاصة بالموظف فقط — من غير الرجوع لأول موقع في الشركة */
export function resolveEmployeePunchLocations(
  emp: Pick<StoredEmployee, "workLocationIds" | "primaryWorkLocationId" | "defaultAttendanceLocationId"> | undefined,
  locations: WorkLocation[],
  existingLocId?: string,
): WorkLocation[] {
  const assigned = employeeWorkLocationIds(emp);
  const pref = assigned.includes(String(emp?.defaultAttendanceLocationId || ""))
    ? emp?.defaultAttendanceLocationId
    : assigned[0];
  const ordered = [
    ...(pref ? [pref] : []),
    ...assigned,
    ...(existingLocId && assigned.includes(existingLocId) ? [existingLocId] : []),
  ];
  const seen = new Set<string>();
  const out: WorkLocation[] = [];
  for (const id of ordered) {
    const key = String(id || "").trim();
    if (!key) continue;
    const hit = findWorkLocation(locations, key);
    if (!hit || seen.has(hit.id)) continue;
    seen.add(hit.id);
    out.push(hit);
  }
  return out;
}

export function persistEmployeeWorkLocations(
  employeeId: string,
  workLocationIds: string[],
  defaultAttendanceLocationId?: string,
): StoredEmployee | null {
  const ids = [...new Set(workLocationIds.map((id) => String(id || "").trim()).filter(Boolean))];
  const list = loadEmployees([]);
  const current = list.find((emp) => emp.id === employeeId);
  if (!current) return null;
  const defaultId = ids.includes(String(defaultAttendanceLocationId || ""))
    ? String(defaultAttendanceLocationId)
    : ids[0] || "";
  const next: StoredEmployee = {
    ...current,
    workLocationIds: ids,
    primaryWorkLocationId: ids[0] || undefined,
    defaultAttendanceLocationId: defaultId || undefined,
    updatedAtMs: Date.now(),
  };
  delete (next as Record<string, unknown>).workLocationId;
  delete (next as Record<string, unknown>).locationId;
  if (!saveEmployees(list.map((emp) => (emp.id === employeeId ? next : emp)))) return null;
  return next;
}

/** كود الموظف اللي السيستم بيولّده — ده الظاهر في قسم الموظفين */
export function employeeSystemCode(emp: { id?: string } | null | undefined): string {
  return String(emp?.id || "").trim();
}

export function nextEmployeeId(list: StoredEmployee[]): string {
  let max = 0;
  // الأكواد المحذوفة نهائي ما تتاخدش تاني حتى لو كانت أكبر رقم
  for (const id of [...list.map((e) => e.id), ...loadPurgedEmployeeIds()]) {
    const m = /^EMP-(\d+)$/i.exec(String(id || ""));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  const dead =
    typeof localStorage === "undefined"
      ? {}
      : parseTombstoneMap(localStorage.getItem("erp_sync_tombstones_v1"))[KEY] || {};
  const resetAt = hrResetAtMs();
  let next = max + 1;
  for (;;) {
    const id = `EMP-${String(next).padStart(3, "0")}`;
    const deadAt = Number(dead[id] || 0);
    if (!deadAt || (resetAt > 0 && deadAt < resetAt)) return id;
    next += 1;
    if (next > max + 10_000) return id;
  }
}
