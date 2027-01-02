import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
const KEY = "erp_hr_policy_v1";

export type HolidayKind = "eid-fitr" | "eid-adha" | "seasonal" | "custom";

/** فترة إجازة / عطلة رسمية؛ العمل خلالها يُحسب براتب اليوم × المضاعف */
export type CompanyHolidayPeriod = {
  id: string;
  name: string;
  kind: HolidayKind;
  /** YYYY-MM-DD */
  startDate: string;
  endDate: string;
  /** إذا وُجد عمل في يوم ضمن الفترة يُحسب كـ (يوم عادي × هذا الرقم)، مثلاً 2 = يوم بيومين */
  salaryMultiplierIfWorked: number;
  /** لو false = راحة مدفوعة مثل الجمعة ولا تُخصم غياباً */
  isWorkDay?: boolean;
  /** عطلة مسبّبة: أسماء/أكواد عاملين مرتبطين بالعطلة */
  employeeIds?: string[];
  employeeNames?: string[];
};

export type HrPolicy = {
  /** مضاعف افتراضي لحساب بدل الأعياد في الرواتب (يُزامن مع فترات الأعياد عند الحفظ) */
  holidaySalaryMultiplier: number;
  leaveRequiresHrApproval: boolean;
  maxPendingLeaveRequests: number;
  /** سقف ساعات الأذون في الأسبوع (سبت→جمعة) */
  weeklyPermissionHours: number;
  companyHolidays: CompanyHolidayPeriod[];
};

const DEFAULT_HOLIDAYS: CompanyHolidayPeriod[] = [
  {
    id: "h-eid-fitr",
    name: "عيد الفطر المبارك",
    kind: "eid-fitr",
    startDate: "2026-03-30",
    endDate: "2026-04-02",
    salaryMultiplierIfWorked: 2,
    isWorkDay: false,
  },
  {
    id: "h-eid-adha",
    name: "عيد الأضحى المبارك",
    kind: "eid-adha",
    startDate: "2026-06-05",
    endDate: "2026-06-09",
    salaryMultiplierIfWorked: 2,
    isWorkDay: false,
  },
  {
    id: "h-seasonal",
    name: "إجازة موسمية (مثال)",
    kind: "seasonal",
    startDate: "2026-08-01",
    endDate: "2026-08-07",
    salaryMultiplierIfWorked: 2,
    isWorkDay: false,
  },
];

const DEFAULT_POLICY: HrPolicy = {
  holidaySalaryMultiplier: 2,
  leaveRequiresHrApproval: true,
  maxPendingLeaveRequests: 50,
  weeklyPermissionHours: 6,
  companyHolidays: DEFAULT_HOLIDAYS,
};

function clampHoliday(h: Partial<CompanyHolidayPeriod>): CompanyHolidayPeriod {
  const mult = Math.max(1, Number(h.salaryMultiplierIfWorked) || 2);
  return {
    id: String(h.id || `h-${Date.now().toString(36)}`),
    name: String(h.name || "عطلة").trim() || "عطلة",
    kind: (["eid-fitr", "eid-adha", "seasonal", "custom"].includes(String(h.kind))
      ? h.kind
      : "custom") as HolidayKind,
    startDate: String(h.startDate || "").slice(0, 10),
    endDate: String(h.endDate || "").slice(0, 10),
    salaryMultiplierIfWorked: mult,
    isWorkDay: h.isWorkDay === true,
    employeeIds: Array.isArray(h.employeeIds) ? h.employeeIds : undefined,
    employeeNames: Array.isArray(h.employeeNames) ? h.employeeNames : undefined,
  };
}

function syncMultiplierFromHolidays(holidays: CompanyHolidayPeriod[], current: number): number {
  const fromPeriods = holidays.map((x) => x.salaryMultiplierIfWorked);
  const maxP = fromPeriods.length ? Math.max(...fromPeriods) : 2;
  return Math.max(1, Math.max(current, maxP));
}

export function normalizeHrPolicy(raw: Partial<HrPolicy>): HrPolicy {
  let holidays: CompanyHolidayPeriod[];
  if (!Array.isArray(raw.companyHolidays)) {
    holidays = [...DEFAULT_HOLIDAYS];
  } else if (raw.companyHolidays.length === 0) {
    holidays = [];
  } else {
    holidays = raw.companyHolidays.map((h) => clampHoliday(h));
  }
  const baseMult = Math.max(1, Number(raw.holidaySalaryMultiplier) || 2);
  return {
    holidaySalaryMultiplier: syncMultiplierFromHolidays(holidays, baseMult),
    leaveRequiresHrApproval: raw.leaveRequiresHrApproval !== false,
    maxPendingLeaveRequests: Math.max(1, Number(raw.maxPendingLeaveRequests) || 50),
    weeklyPermissionHours: Math.max(0, Number(raw.weeklyPermissionHours) || 6),
    companyHolidays: holidays,
  };
}

export function loadHrPolicy(): HrPolicy {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return { ...DEFAULT_POLICY };
    const p = JSON.parse(raw) as Partial<HrPolicy>;
    return normalizeHrPolicy(p);
  } catch {
    return { ...DEFAULT_POLICY };
  }
}

export function saveHrPolicy(p: HrPolicy) {
  const n = normalizeHrPolicy(p);
  void writeBusinessRaw(KEY, JSON.stringify(n));
}

export function nextHolidayPeriodId(existing: CompanyHolidayPeriod[]): string {
  let max = 0;
  for (const h of existing) {
    const m = /^h-(\d+)$/i.exec(h.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `h-${String(max + 1).padStart(3, "0")}`;
}
