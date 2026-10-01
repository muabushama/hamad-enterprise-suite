/** معادلات «كشف مرتبات نموذج اسلام» — المنطق هنا، والقيم القانونية من الإعدادات */

export const ISLAM_PERSONAL_EXEMPTION_ANNUAL = 20_000;
export const ISLAM_WORK_DAYS = 26;
export const ISLAM_EMPLOYEE_SI_RATE = 0.11;
export const ISLAM_COMPANY_SI_RATE = 0;
export const ISLAM_MARTYRS_PER_10000 = 5;
export const ISLAM_DEFAULT_INSURED = 2700;
export const ISLAM_ANNUAL_SPLIT_MONTHS = 6;
export const ISLAM_ANNUAL_RETENTION = 0.85;

export type TaxBracket = {
  id: string;
  /** يطبَّق إذا كان الوعاء السنوي أكبر من هذه القيمة (مطابق IF في الإكسيل) */
  from: number;
  to?: number;
  rate: number;
  /** قيمة ثابتة تُضاف */
  base: number;
  /** الأساس الذي يُطرح من الوعاء قبل الضرب في النسبة */
  excessFrom: number;
};

/** شرائح خلية AC في نموذج اسلام — تُنسخ إلى الإعدادات ويمكن تعديلها */
export const DEFAULT_TAX_BRACKETS: TaxBracket[] = [
  { id: "t10", from: 1_200_000, rate: 0.275, base: 300_000, excessFrom: 1_200_000 },
  { id: "t9", from: 900_000, to: 1_200_000, rate: 0.25, base: 90_000, excessFrom: 400_000 },
  { id: "t8", from: 800_000, to: 900_000, rate: 0.25, base: 85_000, excessFrom: 400_000 },
  { id: "t7", from: 700_000, to: 800_000, rate: 0.25, base: 81_500, excessFrom: 400_000 },
  { id: "t6", from: 600_000, to: 700_000, rate: 0.25, base: 78_750, excessFrom: 400_000 },
  { id: "t5", from: 400_000, to: 600_000, rate: 0.25, base: 74_750, excessFrom: 400_000 },
  { id: "t4", from: 200_000, to: 400_000, rate: 0.225, base: 29_750, excessFrom: 200_000 },
  { id: "t3", from: 70_000, to: 200_000, rate: 0.2, base: 3_750, excessFrom: 70_000 },
  { id: "t2", from: 55_000, to: 70_000, rate: 0.15, base: 1_500, excessFrom: 55_000 },
  { id: "t1", from: 40_000, to: 55_000, rate: 0.1, base: 0, excessFrom: 40_000 },
];

export type WorkDaysMode = "fixed26" | "fixed30" | "custom" | "actual";

export type PayrollCalcSettings = {
  insuredMin: number;
  personalExemptionAnnual: number;
  workDays: number;
  workDaysMode: WorkDaysMode;
  martyrsPer10000: number;
  employeeSiRate: number;
  companySiRate: number;
  taxBrackets: TaxBracket[];
  annualSplitMonths: number;
  annualRetention: number;
  applyPerformanceToAnnual: boolean;
  delayHoursPerDay: number;
  /** الراتب المدخل صافٍ في اليد — يُحسب التأمين والضريبة عكسياً للعرض */
  netSalaryInput: boolean;
};

export const DEFAULT_PAYROLL_CALC_SETTINGS: PayrollCalcSettings = {
  insuredMin: ISLAM_DEFAULT_INSURED,
  personalExemptionAnnual: ISLAM_PERSONAL_EXEMPTION_ANNUAL,
  workDays: ISLAM_WORK_DAYS,
  workDaysMode: "fixed26",
  martyrsPer10000: ISLAM_MARTYRS_PER_10000,
  employeeSiRate: ISLAM_EMPLOYEE_SI_RATE,
  companySiRate: ISLAM_COMPANY_SI_RATE,
  taxBrackets: DEFAULT_TAX_BRACKETS,
  annualSplitMonths: ISLAM_ANNUAL_SPLIT_MONTHS,
  annualRetention: ISLAM_ANNUAL_RETENTION,
  applyPerformanceToAnnual: false,
  delayHoursPerDay: 11,
  netSalaryInput: false,
};

export function n(s?: string | number | null): number {
  if (typeof s === "number") return Number.isFinite(s) ? s : 0;
  const raw = String(s ?? "0")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٬,]/g, "")
    .replace(/[٫]/g, ".")
    .replace(/[^\d.-]/g, "");
  return Number(raw) || 0;
}

export function fmtMoney(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "0";
  return v.toLocaleString("ar-EG", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

/** رقم خام للشيت/التخزين — من غير فاصل آلاف ولا NaN عشان معادلات إكسل تفضل تشتغل */
export function fmtSheetNumber(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "0";
  const rounded = Number(v.toFixed(digits));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** رقم خام صالح لـ JSON/Google Sheets — يرفض الأكواد زي 015 و EMP-1 */
export function parsePayrollJsonNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const t = String(raw ?? "").trim();
  if (!t || t.startsWith("=")) return null;
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function clampNonNegative(v: number): number {
  return Number.isFinite(v) ? Math.max(0, v) : 0;
}

export type IslamSalaryInput = {
  code?: string;
  name: string;
  jobTitle?: string;
  insuredSalary: number;
  workerSalary: number;
  allowances: number;
  workIncentive: number;
  monthlyReward: number;
  completionReward: number;
  extraDailyBonus: number;
  namedExtra: number;
  withdrawals: number;
  debtRepayment: number;
  companyInsurance: number;
  penaltyDays: number;
  absenceDelayDays: number;
  otherPenalty1: number;
  otherPenalty2: number;
  insuranceAmount?: number;
  /** إضافات مخصصة تدخل الأجر (تُضاف إلى F) */
  customAdditions?: number;
  /** استقطاعات مخصصة (تُضاف إلى W) */
  customDeductions?: number;
  /** جزء من الإضافات لا يدخل وعاء الضريبة */
  taxExemptAdditions?: number;
  /** يُضاف إلى وعاء التأمينات */
  insuranceBaseExtra?: number;
  settings?: Partial<PayrollCalcSettings>;
};

export type IslamSalaryComputed = IslamSalaryInput & {
  totalExtra: number;
  grossDue: number;
  martyrsWage: number;
  penaltyAbsenceValue: number;
  totalDeducted: number;
  netPaid: number;
  monthlyExemption: number;
  insuranceAmount: number;
  monthlyTaxable: number;
  annualTaxable: number;
  annualTax: number;
  monthlyTax: number;
  dailyWage: number;
  companyInsurance: number;
  workDaysUsed: number;
};

export function islamAnnualTax(annualTaxable: number, brackets: TaxBracket[] = DEFAULT_TAX_BRACKETS): number {
  const ab = annualTaxable;
  const sorted = [...brackets].sort((a, b) => b.from - a.from);
  for (const b of sorted) {
    if (ab > b.from) {
      return b.base + (ab - b.excessFrom) * b.rate;
    }
  }
  return 0;
}

/** معادلة عكسية: الصافي في اليد → حصة التأمين وضريبة كسب العمل للعرض المنفصل */
export function reverseStatutoryFromNet(
  netPay: number,
  insuredSalary: number,
  settings: PayrollCalcSettings,
): { impliedGross: number; insuranceAmount: number; monthlyTax: number } {
  const net = clampNonNegative(netPay);
  const siBase = clampNonNegative(insuredSalary);
  const insuranceAmount = siBase <= 0 ? 0 : Math.round(siBase * settings.employeeSiRate * 100) / 100;
  const monthlyExemption = settings.personalExemptionAnnual / 12;
  let impliedGross = net + insuranceAmount;
  for (let i = 0; i < 12; i++) {
    const monthlyTaxable = impliedGross - monthlyExemption - insuranceAmount;
    const monthlyTax = islamAnnualTax(monthlyTaxable * 12, settings.taxBrackets) / 12;
    const next = net + insuranceAmount + monthlyTax;
    if (Math.abs(next - impliedGross) < 0.01) {
      return { impliedGross: next, insuranceAmount, monthlyTax };
    }
    impliedGross = next;
  }
  const monthlyTaxable = impliedGross - monthlyExemption - insuranceAmount;
  const monthlyTax = islamAnnualTax(monthlyTaxable * 12, settings.taxBrackets) / 12;
  return { impliedGross, insuranceAmount, monthlyTax };
}

export function resolveWorkDays(settings?: Partial<PayrollCalcSettings>, actualDays?: number): number {
  const mode = settings?.workDaysMode || "fixed26";
  if (mode === "fixed30") return 30;
  if (mode === "actual") return Math.max(1, actualDays || settings?.workDays || ISLAM_WORK_DAYS);
  if (mode === "custom") return Math.max(1, settings?.workDays || ISLAM_WORK_DAYS);
  return Math.max(1, settings?.workDays || ISLAM_WORK_DAYS);
}

export function computeIslamSalary(input: IslamSalaryInput, actualWorkDays?: number): IslamSalaryComputed {
  const merged: PayrollCalcSettings = { ...DEFAULT_PAYROLL_CALC_SETTINGS, ...input.settings };
  if (input.settings?.taxBrackets?.length) merged.taxBrackets = input.settings.taxBrackets;
  const workDays = resolveWorkDays(merged, actualWorkDays);
  const customAdd = clampNonNegative(input.customAdditions || 0);
  const customDed = clampNonNegative(input.customDeductions || 0);
  const taxExempt = clampNonNegative(input.taxExemptAdditions || 0);
  const siExtra = clampNonNegative(input.insuranceBaseExtra || 0);

  const totalExtra =
    clampNonNegative(input.allowances) +
    clampNonNegative(input.workIncentive) +
    clampNonNegative(input.monthlyReward) +
    clampNonNegative(input.completionReward) +
    clampNonNegative(input.extraDailyBonus) +
    customAdd;
  const grossDue = clampNonNegative(input.workerSalary) + totalExtra;
  const dailyWage = workDays > 0 ? grossDue / workDays : 0;
  const penaltyAbsenceValue =
    dailyWage * clampNonNegative(input.penaltyDays) + dailyWage * clampNonNegative(input.absenceDelayDays);
  const totalDeducted =
    clampNonNegative(input.withdrawals) +
    clampNonNegative(input.debtRepayment) +
    penaltyAbsenceValue +
    clampNonNegative(input.otherPenalty1) +
    clampNonNegative(input.otherPenalty2) +
    customDed -
    clampNonNegative(input.namedExtra);
  const netPaid = grossDue - totalDeducted;
  const monthlyExemption = merged.personalExemptionAnnual / 12;
  const siBase = clampNonNegative(input.insuredSalary) + siExtra;
  let insuranceAmount = 0;
  if (siBase <= 0) {
    insuranceAmount = 0;
  } else if (input.insuranceAmount && input.insuranceAmount > 0) {
    insuranceAmount = input.insuranceAmount;
  } else {
    insuranceAmount = Math.round(siBase * merged.employeeSiRate * 100) / 100;
  }
  const companyInsurance =
    siBase <= 0
      ? 0
      : input.companyInsurance && input.companyInsurance > 0
        ? input.companyInsurance
        : Math.round(siBase * merged.companySiRate * 100) / 100;
  const martyrsWage = (grossDue * merged.martyrsPer10000) / 10_000;
  let monthlyTaxable = grossDue - monthlyExemption - insuranceAmount - taxExempt;
  let annualTaxable = monthlyTaxable * 12;
  let annualTax = islamAnnualTax(annualTaxable, merged.taxBrackets);
  let monthlyTax = annualTax / 12;
  if (merged.netSalaryInput) {
    const rev = reverseStatutoryFromNet(clampNonNegative(input.workerSalary), siBase, merged);
    if (!(input.insuranceAmount && input.insuranceAmount > 0) || siBase <= 0) {
      insuranceAmount = rev.insuranceAmount;
    }
    monthlyTax = rev.monthlyTax;
    annualTax = monthlyTax * 12;
    monthlyTaxable = rev.impliedGross - monthlyExemption - insuranceAmount - taxExempt;
    annualTaxable = monthlyTaxable * 12;
  }
  return {
    ...input,
    totalExtra,
    grossDue,
    martyrsWage,
    penaltyAbsenceValue,
    totalDeducted,
    netPaid,
    monthlyExemption,
    insuranceAmount,
    monthlyTaxable,
    annualTaxable,
    annualTax,
    monthlyTax,
    dailyWage,
    companyInsurance,
    workDaysUsed: workDays,
  };
}

export function computeIslamCommission(commission: number, adminDeduction: number) {
  return {
    commission: clampNonNegative(commission),
    adminDeduction: clampNonNegative(adminDeduction),
    net: clampNonNegative(commission) - clampNonNegative(adminDeduction),
  };
}

export function computeIslamAnnualBonus(
  bonusAmount: number,
  opts?: { splitMonths?: number; retention?: number; performanceRate?: number; applyPerformance?: boolean },
) {
  const split = Math.max(1, opts?.splitMonths ?? ISLAM_ANNUAL_SPLIT_MONTHS);
  const retention = opts?.retention ?? ISLAM_ANNUAL_RETENTION;
  const rate = Math.max(0, (opts?.performanceRate ?? 100) / 100);
  const effective = clampNonNegative(bonusAmount) * (opts?.applyPerformance ? rate : 1);
  const monthlyShare = effective / split;
  const twelveMonthPayout = monthlyShare * retention;
  return { bonusAmount: effective, monthlyShare, twelveMonthPayout };
}

export const OT_MONTH_DAYS = 30;
export const OT_SHIFT_HOURS = 11;

export function overtimeFromHours(
  monthlyGross: number,
  hours: number,
  workDays = OT_MONTH_DAYS,
  hoursPerDay = OT_SHIFT_HOURS,
) {
  const daily = workDays > 0 ? monthlyGross / workDays : 0;
  const hourly = hoursPerDay > 0 ? daily / hoursPerDay : 0;
  return clampNonNegative(hours) * hourly;
}

export function periodKeyOf(year: number, monthIndex0: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, "0")}`;
}

export function parsePeriodKey(key: string): { year: number; monthIndex0: number } {
  const [y, m] = key.split("-").map(Number);
  return { year: y || new Date().getFullYear(), monthIndex0: Math.max(0, (m || 1) - 1) };
}
