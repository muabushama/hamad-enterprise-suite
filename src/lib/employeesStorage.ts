import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_employees_v1";

export type FamilyMember = {
  id: string;
  name: string;
  relation: string;
  phone?: string;
  birthYear?: string;
  notes?: string;
};

/** بيانات أولية متزامنة مع صفحة الموظفين */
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

export function loadEmployees(fallback: StoredEmployee[]): StoredEmployee[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const parsed = JSON.parse(raw) as StoredEmployee[];
    if (!Array.isArray(parsed)) return isSeedDataDisabled() ? [] : fallback;
    return parsed.map(normalizeSalaryField);
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveEmployees(data: StoredEmployee[]): boolean {
  if (data.length > 0) markSystemDataActive();
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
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

export function nextEmployeeId(list: StoredEmployee[]): string {
  let max = 0;
  for (const e of list) {
    const m = /^EMP-(\d+)$/i.exec(e.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `EMP-${String(max + 1).padStart(3, "0")}`;
}
