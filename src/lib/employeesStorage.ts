import { markSystemDataActive, hrResetAtMs } from "@/lib/systemDataBackup";
import { parseTombstoneMap, unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import { loadPurgedEmployeeIds, normalizePurgedId } from "@/lib/hrPurgedEmployees";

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
  /** أماكن العمل المعتمدة للموظف (كل مكان بلوكيشن/بصمة مستقل) */
  workLocationIds?: string[];
  primaryWorkLocationId?: string;
  defaultAttendanceLocationId?: string;
  /** مخزن العمل الافتراضي (معرّف WH-xxx) */
  assignedWarehouseId?: string;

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
    const nativeSet = Storage.prototype.setItem;
    const nativeRemove = Storage.prototype.removeItem;
    if (next.length === 0) nativeRemove.call(localStorage, KEY);
    else nativeSet.call(localStorage, KEY, JSON.stringify(next.map(normalizeSalaryField)));
    if (typeof window !== "undefined") window.dispatchEvent(new Event(ERP_EMPLOYEES_CHANGED_EVENT));
    return true;
  } catch {
    return false;
  }
}

/** التخزين الفاضي = قائمة فاضية. الـ fallback التجريبي متعطل عشان ما يبوّظش البيانات أثناء التحميل */
export function loadEmployees(_fallback: StoredEmployee[] = []): StoredEmployee[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredEmployee[];
    if (!Array.isArray(parsed)) return [];
    return withoutPurgedEmployees(parsed).map(normalizeSalaryField);
  } catch {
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
  if (data.length > 0) markSystemDataActive();
  try {
    unmarkTombstoneIds(
      KEY,
      data.flatMap((emp) => [emp.id, emp.salaryCode || ""]),
    );
    localStorage.setItem(KEY, JSON.stringify(data));
    if (typeof window !== "undefined") window.dispatchEvent(new Event(ERP_EMPLOYEES_CHANGED_EVENT));
    return true;
  } catch {
    return false;
  }
}

/** أماكن العمل المعتمدة — يدمج القائمة الجديدة مع الحقول القديمة */
export function employeeWorkLocationIds(
  emp: Pick<StoredEmployee, "workLocationIds" | "primaryWorkLocationId" | "defaultAttendanceLocationId"> | undefined,
): string[] {
  if (!emp) return [];
  const ids = [
    ...(emp.workLocationIds ?? []),
    emp.primaryWorkLocationId,
    emp.defaultAttendanceLocationId,
  ].filter((id): id is string => !!id && id.trim().length > 0);
  return [...new Set(ids)];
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
