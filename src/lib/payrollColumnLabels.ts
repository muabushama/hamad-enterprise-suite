import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_payroll_column_labels_v1";

export const DEFAULT_SALARY_COLUMN_LABELS: Record<string, string> = {
  code: "الكود",
  name: "الاسم",
  jobTitle: "الوظيفة",
  insuredSalary: "الراتب الأساسي التأميني",
  baseSalary: "الراتب الأساسي للعامل (صافي)",
  allowance1: "بدلات",
  incentiveFixed: "حافز عمل",
  bonuses: "مكافأة شهرية",
  grants: "مكافأة إتمام أعمال",
  overtimePay: "حافز أجر يومي زائد",
  totalExtra: "إجمالي الإضافي",
  totalSalaryAllowances: "الراتب المستحق",
  workRelated: "إضافي باسم العامل",
  withdrawals: "مسحوبات",
  debtRepayment: "سداد مديونية",
  companyInsurance: "تأمينات",
  martyrsWage: "أسر الشهداء",
  penaltyDays: "عدد الجزاءات",
  absenceDelayDays: "عدد أيام الغياب والتأخيرات",
  totalPenaltyAbsence: "إجمالي قيمة الجزاء والغياب",
  branchPenalty1: "جزاء آخر 1",
  branchPenalty2: "جزاء آخر 2",
  totalDeductedPlusExtra: "إجمالي المستقطع + الإضافي",
  net: "الصافي المنصرف",
  monthlyPersonalExemption: "الإعفاء الشخصي الشهري",
  insuranceAmount: "مبلغ التأمين",
  monthlyTaxableBase: "وعاء الفترة",
  annualTaxableBase: "وعاء سنوي",
  annualTax: "ضريبة السنة",
  monthlyIncomeTax: "ضريبة الفترة",
  paidTax: "الضريبة المسددة",
  taxDifference: "الفروق",
};

export const SALARY_COLUMN_HINTS: Record<string, string> = {
  insuredSalary: "يُعدَّل عند تغير الحد الأدنى التأميني",
  baseSalary: "الراتب الصافي في اليد — التأمين والضريبة يُحسبان عكسياً للعرض",
  allowance1: "حسب القيمة المراد الوصول لها للمرتب",
  incentiveFixed: "حسب القيمة المراد الوصول لها للمرتب",
  bonuses: "حسب القيمة المراد الوصول لها للمرتب",
  grants: "حسب القيمة المراد الوصول لها للمرتب",
  overtimePay: "تُضاف كقيمة وليس عدد ساعات",
  totalExtra: "F+G+H+I+J",
  totalSalaryAllowances: "E+K — الراتب المستحق (الضريبة لا تُخصم هنا)",
  workRelated: "بالقيمة — يُزاد للصافي (يُطرح في المستقطع)",
  withdrawals: "المسحوبات الشهرية إن وجدت",
  debtRepayment: "قسط سداد سلفة/مديونية",
  companyInsurance: "لا تُخصم من راتب الموظف",
  martyrsWage: "إجمالي المستحق × 5 / 10000",
  penaltyDays: "أيام جزاء على أساس 26 يوم",
  absenceDelayDays: "أيام غياب وتأخير — الشهر 26 يوماً",
  totalPenaltyAbsence: "(L/26)×R + (L/26)×S",
  totalDeductedPlusExtra: "N+O+T+U+V−M",
  net: "L−W القيمة المنصرفة من الخزينة",
  insuranceAmount: "إن فُرغ = التأميني × 11%",
  paidTax: "ضريبة مسددة سابقاً عن الفترة (إن وُجدت)",
  taxDifference: "ضريبة الفترة − الضريبة المسددة",
};

export const SALARY_EDITABLE_FIELDS = [
  "code",
  "name",
  "jobTitle",
  "insuredSalary",
  "baseSalary",
  "allowance1",
  "incentiveFixed",
  "bonuses",
  "grants",
  "overtimePay",
  "workRelated",
  "withdrawals",
  "debtRepayment",
  "companyInsurance",
  "penaltyDays",
  "absenceDelayDays",
  "branchPenalty1",
  "branchPenalty2",
  "insuranceAmount",
  "paidTax",
] as const;

export const SALARY_COMPUTED_FIELDS = [
  "totalExtra",
  "totalSalaryAllowances",
  "martyrsWage",
  "totalPenaltyAbsence",
  "totalDeductedPlusExtra",
  "net",
  "monthlyPersonalExemption",
  "monthlyTaxableBase",
  "annualTaxableBase",
  "annualTax",
  "monthlyIncomeTax",
  "taxDifference",
] as const;

export function loadSalaryColumnLabels(): Record<string, string> {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return { ...DEFAULT_SALARY_COLUMN_LABELS };
    const p = JSON.parse(raw) as Record<string, string>;
    return { ...DEFAULT_SALARY_COLUMN_LABELS, ...(p && typeof p === "object" ? p : {}) };
  } catch {
    return { ...DEFAULT_SALARY_COLUMN_LABELS };
  }
}

export function saveSalaryColumnLabel(key: string, label: string) {
  const next = { ...loadSalaryColumnLabels(), [key]: label.trim() || DEFAULT_SALARY_COLUMN_LABELS[key] || label };
  markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(next));
  return next;
}

export function salaryColumnLabel(key: string, labels?: Record<string, string>): string {
  const map = labels || loadSalaryColumnLabels();
  return map[key] || DEFAULT_SALARY_COLUMN_LABELS[key] || key;
}
