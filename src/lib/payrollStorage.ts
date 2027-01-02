import { DEFAULT_EMPLOYEES, loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import {
  computeIslamSalary,
  fmtSheetNumber,
  overtimeFromHours,
  islamAnnualTax,
  n as parseNum,
  periodKeyOf,
} from "@/lib/islamPayrollEngine";
import {
  customAmountsForEmployee,
  debtInstallmentForPeriod,
  isPayrollLocked,
  loadPayrollRun,
  savePayrollRun,
  settingsForPeriod,
  type PayrollRun,
} from "@/lib/payrollIslamStorage";
import { attendanceSummaryForPeriod } from "@/lib/payrollAttendance";
import { getDemoPayrollRows, isPayrollDemoId, setDemoPayrollRows } from "@/lib/payrollDemoData";
import { summarizeByEmployee } from "@/lib/performanceAdjustmentsStorage";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import { applyPayrollValueOverrides } from "@/lib/payrollSheetLayout";
import { PAYROLL_SHEET_REMOVED_SYNC_KEY } from "@/lib/cloudSyncMerge";
import { payrollCodesMatch, payrollRowMatchesEmployee } from "@/lib/payrollRowMatch";
import { stampChangedPayrollRows } from "@/lib/payrollRowVersion";
import { publishPayrollLiveSnapshots } from "@/lib/payrollLiveSnapshot";
import { isQuotaExceededError, reclaimLocalStorageSpace, warnQuotaOnce } from "@/lib/localStorageQuota";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_payroll_v1";
const SHEET_REMOVED_KEY = PAYROLL_SHEET_REMOVED_SYNC_KEY;

type RemovedMap = Record<string, string[]>;

function readRemovedMap(): RemovedMap {
  try {
    const raw = readBusinessRaw(SHEET_REMOVED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: RemovedMap = {};
    for (const [key, ids] of Object.entries(parsed)) {
      if (key === "updatedAtMs") continue;
      if (Array.isArray(ids)) out[key] = ids.map(String).filter(Boolean);
    }
    return out;
  } catch {
    return {};
  }
}

function writeRemovedMap(map: RemovedMap) {
  markSystemDataActive();
  void writeBusinessRaw(SHEET_REMOVED_KEY, JSON.stringify({ updatedAtMs: Date.now(), ...map }));
}

let payrollRestoreGuardUntil = 0;
let payrollLocalEditUntil = 0;

export function markPayrollRestoreGuard(ms = 4000) {
  payrollRestoreGuardUntil = Date.now() + ms;
}

export function isPayrollRestoreGuarded() {
  return Date.now() < payrollRestoreGuardUntil;
}

export function markPayrollLocalEdit(ms = 1500) {
  payrollLocalEditUntil = Date.now() + ms;
}

export function isPayrollLocalEditFresh() {
  return Date.now() < payrollLocalEditUntil;
}

/** صفوف اتشالت من شيت الفترة — تمنع رجوعها من ملف الموظفين */
export function loadPayrollSheetRemoved(periodKey: string): string[] {
  return readRemovedMap()[periodKey] || [];
}

export function markPayrollRowsRemoved(periodKey: string, ids: string[]) {
  if (!periodKey || !ids.length) return;
  const map = readRemovedMap();
  map[periodKey] = [...new Set([...(map[periodKey] || []), ...ids.filter(Boolean)])];
  writeRemovedMap(map);
}

export function unmarkPayrollRowsRemoved(periodKey: string, ids: string[]) {
  if (!periodKey || !ids.length) return;
  const map = readRemovedMap();
  const drop = new Set(ids.filter(Boolean));
  const next = (map[periodKey] || []).filter((id) => !drop.has(id));
  if (next.length) map[periodKey] = next;
  else delete map[periodKey];
  writeRemovedMap(map);
}

/** يشيل شواهد الحذف المطابقة بالكود — إدخال الموظف أو رفع Excel صراحةً يرجع الصف */
export function unmarkPayrollIdentity(periodKey: string, ...idents: Array<string | undefined | null>) {
  if (!periodKey) return;
  const incoming = idents.map((id) => String(id || "").trim()).filter(Boolean);
  if (!incoming.length) return;
  const map = readRemovedMap();
  const current = map[periodKey] || [];
  if (!current.length) return;
  const next = current.filter((rid) => !incoming.some((id) => rid === id || payrollCodesMatch(rid, id)));
  if (next.length === current.length) return;
  if (next.length) map[periodKey] = next;
  else delete map[periodKey];
  writeRemovedMap(map);
}

/** يفضّي شواهد الفترة كلها — إنشاء شيت Google جديد من ملف الموظفين */
export function clearPayrollSheetRemoved(periodKey: string) {
  if (!periodKey) return;
  const map = readRemovedMap();
  if (!(periodKey in map)) return;
  delete map[periodKey];
  writeRemovedMap(map);
}

/** الصف اتمسح من شيت الفترة — بالكود أو الـ id — فما يرجعش مع المزامنة */
export function isPayrollIdentityRemoved(periodKey: string, ...idents: Array<string | undefined | null>): boolean {
  const removed = loadPayrollSheetRemoved(periodKey);
  if (!removed.length) return false;
  return idents.some((id) => {
    if (!id) return false;
    if (removed.includes(id)) return true;
    return removed.some((rid) => payrollCodesMatch(rid, id));
  });
}

/** يفضّي شيت الفترة بالكامل — استعدادًا لرفع شيت بديل */
export function clearPayrollSheet(periodKey?: string): number {
  const key = periodKey || currentPeriodKey();
  const existing = loadPayroll(key);
  const ids = existing.filter((r) => !isPayrollDemoId(r.id) && !r.isDemo).map((r) => r.id);
  markPayrollRowsRemoved(key, ids);
  savePayroll([], key);
  return ids.length;
}

/** تفاصيل استحقاقات واستقطاعات الراتب */
export type PayrollStoredRow = {
  id: string;
  name: string;
  /** توافق قديم */
  baseSalary: string;
  incentives: string;
  deductions: string;
  extraIncentive: string;
  extraDeduction: string;
  holidayPay?: string;
  tax: string;
  insurance: string;
  net: string;
  otherNotes?: string;

  // استحقاقات مفصّلة
  incentiveFixed?: string;       // حافز
  incentiveVariable?: string;    // حافز متغير حسب نسبة العمل
  mealAllowance?: string;        // بدل وجبات
  bonuses?: string;              // مكافآت
  grants?: string;               // منح
  natureAllowance?: string;      // بدل طبيعة عمل
  overtimePay?: string;          // ساعات إضافية
  semiAnnualIncentive?: string;  // حافز نص سنوي
  recreationIncentive?: string;  // حافز ترفيهي
  seasonalIncentive?: string;    // حافز موسمي
  workPercent?: string;          // نسبة العمل % للحافز المتغير
  /** نسبة الكفاءة % لحساب الحافز النص سنوي */
  efficiencyPercent?: string;

  // استقطاعات مفصّلة
  socialInsurance?: string;      // تأمينات اجتماعية
  medicalInsurance?: string;     // تأمينات طبية
  penalties?: string;            // جزاءات
  latenessDeduction?: string;    // تأخيرات
  absenceDeduction?: string;     // غياب
  advances?: string;             // سلف + عهد
  incomeTax?: string;            // ضريبة دخل

  /** الوظيفة */
  jobTitle?: string;
  /** الراتب الأساسي التأميني */
  insuredSalary?: string;
  allowance1?: string;
  allowance2?: string;
  allowance3?: string;
  allowance4?: string;
  /** الإضافي بالساعات */
  overtimeHours?: string;
  /** خاص بالعمل */
  workRelated?: string;
  /** سحبيات */
  withdrawals?: string;
  /** سداد مديونية */
  debtRepayment?: string;
  /** تأمينات الشركة — لا تُخصم من راتب الموظف */
  companyInsurance?: string;
  /** انتظام الجوالات (أيام/قيمة إدخال) */
  mobileAttendance?: string;
  /** عدد أيام الغياب والتأخيرات */
  absenceDelayDays?: string;
  /** عدد أيام الجزاءات (عمود R) */
  penaltyDays?: string;
  /** الكود الظاهر في الكشف */
  code?: string;
  /** مبلغ التأمين يدوياً (Z) — إن فُرغ يُحسب 11% من التأميني */
  insuranceAmount?: string;
  /** جزاء آخر باسم الفرع */
  branchPenalty1?: string;
  branchPenalty2?: string;
  /** الإعفاء الشخصي الشهري — يُحسب إن فُرغ */
  monthlyPersonalExemption?: string;
  periodKey?: string;
  actualWorkDays?: string;
  /** صف تجريبي — مخزَّن خارج بيانات النظام */
  isDemo?: boolean;
  /** أعمدة مخصصة من شبكة المرتبات */
  extra?: Record<string, string>;

  // حقول محسوبة تُحفظ للعرض
  totalExtra?: string;
  totalSalaryAllowances?: string;
  martyrsWage?: string;
  totalPenaltyAbsence?: string;
  employeeSiShare?: string;
  monthlyTaxableBase?: string;
  annualTaxableBase?: string;
  annualTax?: string;
  monthlyIncomeTax?: string;
  /** الضريبة المسددة سابقاً عن الفترة */
  paidTax?: string;
  /** الفروق = ضريبة الفترة − الضريبة المسددة */
  taxDifference?: string;
  totalDeductedPlusExtra?: string;
  rowVersion?: number;
  updatedAtMs?: number;
  updatedBy?: string;
  source?: "system" | "google_sheet" | "xlsx";
};

/** الإعفاء الشخصي السنوي — نموذج اسلام = 20000 */
export const ANNUAL_PERSONAL_EXEMPTION = 20_000;
export const MONTHLY_PERSONAL_EXEMPTION = ANNUAL_PERSONAL_EXEMPTION / 12;
export const EMPLOYEE_SI_RATE = 0.11;
/** أسر الشهداء = الإجمالي × 5 / 10000 */
export const MARTYRS_WAGE_RATE = 5 / 10_000;
export const WORK_DAYS_PER_MONTH = 26;
export const WORK_HOURS_PER_DAY = 11;
export const OT_MONTH_DAYS = 30;
export const OT_SHIFT_HOURS = 11;
export const OT_AFTER_HOUR = 12;

function fmt(value: number) {
  return fmtSheetNumber(value);
}

function n(s?: string) {
  return parseNum(s);
}

function rowFromEmployee(e: StoredEmployee, template?: PayrollStoredRow): PayrollStoredRow {
  const base = parseNum(e.salary);
  const t = template;
  return {
    id: e.id,
    name: (t?.name && String(t.name).trim()) || e.name,
    baseSalary: t?.baseSalary ?? fmt(base),
    incentives: t?.incentives ?? "0",
    deductions: t?.deductions ?? "0",
    extraIncentive: t?.extraIncentive ?? "0",
    extraDeduction: t?.extraDeduction ?? "0",
    holidayPay: t?.holidayPay ?? "0",
    tax: "0",
    insurance: t?.insurance ?? t?.socialInsurance ?? "0",
    net: t?.net ?? fmt(base),
    otherNotes: t?.otherNotes ?? "",
    incentiveFixed: t?.incentiveFixed ?? t?.incentives ?? "0",
    incentiveVariable: t?.incentiveVariable ?? "0",
    mealAllowance: t?.mealAllowance ?? "0",
    bonuses: t?.bonuses ?? "0",
    grants: t?.grants ?? "0",
    natureAllowance: t?.natureAllowance ?? "0",
    overtimePay: t?.overtimePay ?? "0",
    semiAnnualIncentive: t?.semiAnnualIncentive ?? "0",
    recreationIncentive: t?.recreationIncentive ?? "0",
    seasonalIncentive: t?.seasonalIncentive ?? "0",
    workPercent: t?.workPercent ?? "100",
    efficiencyPercent: t?.efficiencyPercent ?? "100",
    socialInsurance: t?.socialInsurance ?? t?.insurance ?? "0",
    medicalInsurance: t?.medicalInsurance ?? "0",
    penalties: t?.penalties ?? "0",
    latenessDeduction: t?.latenessDeduction ?? "0",
    absenceDeduction: t?.absenceDeduction ?? "0",
    advances: t?.advances ?? "0",
    incomeTax: "0",
    jobTitle: t?.jobTitle ?? e.position ?? "",
    code: (t?.code && String(t.code).trim()) || e.salaryCode || e.id.replace(/\D/g, "") || e.id,
    insuredSalary: t?.insuredSalary ?? fmt(loadLiveInsuredMin()),
    penaltyDays: t?.penaltyDays ?? "0",
    insuranceAmount: t?.insuranceAmount ?? "",
    allowance1: t?.allowance1 ?? "0",
    allowance2: t?.allowance2 ?? "0",
    allowance3: t?.allowance3 ?? "0",
    allowance4: t?.allowance4 ?? "0",
    overtimeHours: t?.overtimeHours ?? "0",
    workRelated: t?.workRelated ?? "0",
    withdrawals: t?.withdrawals ?? "0",
    debtRepayment: t?.debtRepayment ?? "0",
    companyInsurance: t?.companyInsurance ?? "0",
    mobileAttendance: t?.mobileAttendance ?? "0",
    absenceDelayDays: t?.absenceDelayDays ?? "0",
    branchPenalty1: t?.branchPenalty1 ?? "0",
    branchPenalty2: t?.branchPenalty2 ?? "0",
    monthlyPersonalExemption: t?.monthlyPersonalExemption ?? "",
    extra: t?.extra ? { ...t.extra } : undefined,
  };
}

/** ضريبة كسب العمل السنوية — شرائح خلية AC في نموذج اسلام */
export function calcEgyptAnnualIncomeTax(annualTaxable: number): number {
  return islamAnnualTax(annualTaxable);
}

export function payrollAllowancesTotal(r: PayrollStoredRow): number {
  return n(r.allowance1) + n(r.allowance2) + n(r.allowance3) + n(r.allowance4);
}

function loadLiveInsuredMin(): number {
  return settingsForPeriod(currentPeriodKey()).insuredMin;
}

export function currentPeriodKey(): string {
  const d = new Date();
  return periodKeyOf(d.getFullYear(), d.getMonth());
}

export function payrollOvertimeAmount(r: PayrollStoredRow): number {
  if (n(r.overtimePay) > 0) return n(r.overtimePay);
  const hours = n(r.overtimeHours);
  if (hours <= 0) return 0;
  const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === r.id);
  const days = emp?.overtimeMonthDays && emp.overtimeMonthDays > 0 ? emp.overtimeMonthDays : OT_MONTH_DAYS;
  const hoursPerDay =
    emp?.overtimeShiftHours && emp.overtimeShiftHours > 0 ? emp.overtimeShiftHours : OT_SHIFT_HOURS;
  return overtimeFromHours(n(r.baseSalary), hours, days, hoursPerDay);
}

/** حافز نص سنوي = الأساسي × (الكفاءة%) × 0.5 */
export function calcSemiAnnualFromSalaryEfficiency(
  baseSalary: string | number,
  efficiencyPercent: string | number
): number {
  const base = typeof baseSalary === "number" ? baseSalary : n(String(baseSalary));
  const eff = Math.min(100, Math.max(0, typeof efficiencyPercent === "number" ? efficiencyPercent : n(String(efficiencyPercent)))) / 100;
  return Math.round(base * eff * 0.5);
}

export function islamFromPayrollRow(r: PayrollStoredRow, periodKey?: string) {
  const key = periodKey || r.periodKey || currentPeriodKey();
  const settings = settingsForPeriod(key);
  const custom = customAmountsForEmployee(r.id);
  const att = attendanceSummaryForPeriod(r.id, key);
  const pct = Math.min(100, Math.max(0, n(r.workPercent ?? "100"))) / 100;
  const variable = n(r.incentiveVariable) * pct;
  const allowances =
    payrollAllowancesTotal(r) + n(r.mealAllowance) + n(r.natureAllowance);
  const workIncentive =
    n(r.incentiveFixed) +
    variable +
    n(r.recreationIncentive) +
    n(r.seasonalIncentive) +
    n(r.semiAnnualIncentive) +
    n(r.holidayPay) +
    n(r.extraIncentive);
  const extraDailyBonus = payrollOvertimeAmount(r);
  const exemptionMonthly = n(r.monthlyPersonalExemption);
  const insuredRaw = r.insuredSalary;
  const insuredSalary =
    insuredRaw === undefined || insuredRaw === null || String(insuredRaw).trim() === ""
      ? settings.insuredMin
      : n(insuredRaw);
  return computeIslamSalary(
    {
      code: r.code,
      name: r.name,
      jobTitle: r.jobTitle,
      insuredSalary,
      workerSalary: n(r.baseSalary),
      allowances,
      workIncentive,
      monthlyReward: n(r.bonuses),
      completionReward: n(r.grants),
      extraDailyBonus,
      namedExtra: n(r.workRelated),
      withdrawals: n(r.withdrawals) + n(r.advances),
      debtRepayment: n(r.debtRepayment),
      companyInsurance: n(r.companyInsurance),
      penaltyDays: n(r.penaltyDays),
      absenceDelayDays: n(r.absenceDelayDays),
      otherPenalty1: n(r.branchPenalty1) + n(r.penalties),
      otherPenalty2: n(r.branchPenalty2) + n(r.latenessDeduction) + n(r.absenceDeduction),
      insuranceAmount: insuredSalary <= 0 ? 0 : n(r.insuranceAmount),
      customAdditions: custom.additions,
      customDeductions: custom.deductions,
      taxExemptAdditions: custom.taxExempt,
      insuranceBaseExtra: custom.insuranceExtra,
      settings: {
        ...settings,
        personalExemptionAnnual:
          exemptionMonthly > 0 ? exemptionMonthly * 12 : settings.personalExemptionAnnual,
      },
    },
    n(r.actualWorkDays) || att.actualWorkDays,
  );
}

export function payrollEarnings(r: PayrollStoredRow): number {
  return islamFromPayrollRow(r).grossDue;
}

export function payrollAutoAbsencePenalty(r: PayrollStoredRow): number {
  return islamFromPayrollRow(r).penaltyAbsenceValue;
}

export function payrollDeductions(r: PayrollStoredRow): number {
  return islamFromPayrollRow(r).totalDeducted;
}

export function recomputeNet(r: PayrollStoredRow, periodKey?: string): PayrollStoredRow {
  const key = periodKey || r.periodKey || currentPeriodKey();
  const pct = Math.min(100, Math.max(0, n(r.workPercent ?? "100"))) / 100;
  const variable = n(r.incentiveVariable) * pct;
  const c = islamFromPayrollRow({ ...r, periodKey: key }, key);

  return applyPayrollValueOverrides({
    ...r,
    periodKey: key,
    code: r.code || r.id.replace(/\D/g, "") || r.id,
    incentives: fmt(n(r.incentiveFixed) + variable),
    insurance: fmt(c.companyInsurance),
    tax: fmt(c.monthlyTax),
    incomeTax: fmt(c.monthlyTax),
    employeeSiShare: fmt(c.insuranceAmount),
    monthlyIncomeTax: fmt(c.monthlyTax),
    paidTax: r.paidTax ?? "0",
    taxDifference: fmt(c.monthlyTax - n(r.paidTax)),
    annualTax: fmt(c.annualTax),
    monthlyTaxableBase: fmt(c.monthlyTaxable),
    annualTaxableBase: fmt(c.annualTaxable),
    martyrsWage: fmt(c.martyrsWage),
    totalExtra: fmt(c.totalExtra),
    totalSalaryAllowances: fmt(c.grossDue),
    totalPenaltyAbsence: fmt(c.penaltyAbsenceValue),
    totalDeductedPlusExtra: fmt(c.totalDeducted),
    monthlyPersonalExemption: r.monthlyPersonalExemption || fmt(c.monthlyExemption),
    socialInsurance: r.socialInsurance ?? fmt(c.insuranceAmount),
    companyInsurance: n(r.companyInsurance) > 0 ? r.companyInsurance : fmt(c.companyInsurance),
    net: fmt(c.netPaid),
  });
}

/** إجمالي الاستحقاقات والصافي لكل صفوف الرواتب */
export function payrollPeriodTotals(rows: PayrollStoredRow[]): { grossTotal: number; netTotal: number } {
  let grossTotal = 0;
  let netTotal = 0;
  for (const r of rows) {
    const earnings = n(r.totalSalaryAllowances) || payrollEarnings(r);
    const net = n(r.net);
    grossTotal += earnings;
    netTotal += Number.isFinite(net) ? net : earnings - payrollDeductions(r);
  }
  return { grossTotal: Math.round(grossTotal), netTotal: Math.round(netTotal) };
}

export type PayrollJournalBreakdown = {
  grossTotal: number;
  netTotal: number;
  tax: number;
  employeeSi: number;
  companySi: number;
  martyrs: number;
};

export function payrollPeriodJournalBreakdown(rows: PayrollStoredRow[]): PayrollJournalBreakdown {
  const totals = payrollPeriodTotals(rows);
  let tax = 0;
  let employeeSi = 0;
  let companySi = 0;
  let martyrs = 0;
  for (const r of rows) {
    tax += n(r.monthlyIncomeTax);
    employeeSi += n(r.insuranceAmount || r.employeeSiShare || r.socialInsurance);
    companySi += n(r.companyInsurance);
    martyrs += n(r.martyrsWage);
  }
  return {
    ...totals,
    tax: Math.round(tax),
    employeeSi: Math.round(employeeSi),
    companySi: Math.round(companySi),
    martyrs: Math.round(martyrs),
  };
}

/** صف الشيت بالكود يغني عن صف حساب الموظف — حتى لا يظهر الموظف مرتين */
export function dedupePayrollRowsByEmployee(rows: PayrollStoredRow[]): PayrollStoredRow[] {
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const drop = new Set<string>();
  for (const emp of employees) {
    const hasSheetTwin = rows.some((r) => r.id !== emp.id && !r.isDemo && payrollRowMatchesEmployee(r, emp));
    if (hasSheetTwin && rows.some((r) => r.id === emp.id)) drop.add(emp.id);
  }
  return rows.filter((r) => !drop.has(r.id));
}

/** صف الشيت المطابق لموظف بالكود يندمج في صف حساب الموظف حتى لا يبقى صفّان */
export function collapsePayrollRowsToEmployees(rows: PayrollStoredRow[]): PayrollStoredRow[] {
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const takenImported = new Set<string>();
  const out: PayrollStoredRow[] = [];
  for (const row of rows) {
    const emp = employees.find((e) => payrollRowMatchesEmployee(row, e));
    if (!emp) {
      out.push(row);
      continue;
    }
    if (row.id === emp.id) {
      if (takenImported.has(emp.id)) continue;
      out.push(row);
      continue;
    }
    const absorbed = { ...row, id: emp.id };
    const existing = out.findIndex((r) => r.id === emp.id);
    if (existing >= 0) out[existing] = absorbed;
    else out.push(absorbed);
    takenImported.add(emp.id);
  }
  return out;
}

export function loadPayroll(periodKey?: string): PayrollStoredRow[] {
  const key = periodKey || currentPeriodKey();
  try {
    const run = loadPayrollRun(key);
    if (run && isPayrollLocked(run.status) && run.rows.length > 0) {
      const realLocked = run.rows.filter(
        (r) => !isPayrollDemoId(r.id) && !r.isDemo && !isPayrollIdentityRemoved(key, r.id, r.code),
      );
      const demo = getDemoPayrollRows(key).map((r) => recomputeNet({ ...r, isDemo: true, periodKey: key }, key));
      return [...realLocked, ...demo];
    }
    let stored: PayrollStoredRow[] = run?.rows || [];
    if (key === currentPeriodKey()) {
      const raw = readBusinessRaw(KEY);
      if (raw) {
        try {
          const p = JSON.parse(raw) as PayrollStoredRow[];
          if (Array.isArray(p) && p.length) {
            if (stored.length === 0) stored = p;
            else {
              const byId = new Map(stored.map((r) => [r.id, r]));
              for (const row of p) {
                if (row?.id && !byId.has(row.id)) stored.push(row);
              }
            }
          }
        } catch {
          /* ignore */
        }
      }
    }
    const sheetRows = stored
      .filter((r) => !isPayrollIdentityRemoved(key, r.id, r.code) && !isPayrollDemoId(r.id) && !r.isDemo)
      .map((r) => recomputeNet({ ...r, periodKey: key }, key));
    const demo = getDemoPayrollRows(key).map((r) => recomputeNet({ ...r, isDemo: true, periodKey: key }, key));
    return withDebtInstallments(dedupePayrollRowsByEmployee([...sheetRows, ...demo]), key);
  } catch {
    const demo = getDemoPayrollRows(key).map((r) => recomputeNet({ ...r, isDemo: true, periodKey: key }, key));
    return withDebtInstallments(demo, key);
  }
}

/** يثبت قسط السلفة على صفوف الكشف من جداول السداد المعتمدة */
export function withDebtInstallments(rows: PayrollStoredRow[], periodKey: string): PayrollStoredRow[] {
  const run = loadPayrollRun(periodKey);
  if (run && isPayrollLocked(run.status)) return rows;
  let changed = false;
  const next = rows.map((r) => {
    if (isPayrollDemoId(r.id) || r.isDemo) return r;
    const debt = debtInstallmentForPeriod(r.id, periodKey, r.name);
    if (Math.abs(n(r.debtRepayment) - debt) < 0.005) return r;
    changed = true;
    return recomputeNet({ ...r, debtRepayment: fmt(debt) }, periodKey);
  });
  return changed ? next : rows;
}

const lastPayrollFingerprint = new Map<string, string>();

export function resetPayrollWriteCache() {
  lastPayrollFingerprint.clear();
}

export function savePayroll(
  rows: PayrollStoredRow[],
  periodKey?: string,
  options?: { recompute?: boolean; stamp?: boolean; source?: "system" | "google_sheet" | "xlsx"; actor?: string },
) {
  const key = periodKey || rows[0]?.periodKey || currentPeriodKey();
  const demoRows = rows.filter((r) => isPayrollDemoId(r.id) || r.isDemo);
  const realRows = dedupePayrollRowsByEmployee(rows.filter((r) => !isPayrollDemoId(r.id) && !r.isDemo));
  if (demoRows.length > 0) {
    setDemoPayrollRows(key, demoRows.map((r) => recomputeNet({ ...r, isDemo: true, periodKey: key }, key)));
  }
  const existing = loadPayrollRun(key);
  const locked = existing ? isPayrollLocked(existing.status) : false;
  const withDebts = locked ? realRows : withDebtInstallments(realRows, key);
  const computedRows =
    locked || options?.recompute !== true
      ? withDebts
      : withDebts.map((r) => recomputeNet({ ...r, periodKey: key }, key));
  const nextRows =
    options?.stamp === false
      ? computedRows
      : stampChangedPayrollRows(existing?.rows || [], computedRows, options?.source || "system", options?.actor);
  const fingerprint = JSON.stringify(nextRows);
  if (lastPayrollFingerprint.get(key) === fingerprint && JSON.stringify(existing?.rows || []) === fingerprint) {
    return;
  }
  lastPayrollFingerprint.set(key, fingerprint);
  markPayrollLocalEdit();
  const run: PayrollRun = {
    periodKey: key,
    status: existing?.status || "draft",
    settingsSnapshot: existing?.settingsSnapshot,
    rows: nextRows,
    audit: existing?.audit || [],
    journalRef: existing?.journalRef,
    paidAt: existing?.paidAt,
  };
  savePayrollRun(run);
  if (key === currentPeriodKey()) {
    if (nextRows.length > 0) markSystemDataActive();
    try {
      void writeBusinessRaw(KEY, JSON.stringify(nextRows));
    } catch (error) {
      if (!isQuotaExceededError(error)) throw error;
      warnQuotaOnce(KEY, error);
      reclaimLocalStorageSpace();
      try {
        void writeBusinessRaw(KEY, JSON.stringify(nextRows));
      } catch (retry) {
        warnQuotaOnce(KEY, retry);
      }
    }
  }
  publishPayrollLiveSnapshots(nextRows, key);
  notifyPayrollSheetChanged();
}

export const ERP_PAYROLL_CHANGED_EVENT = "erp-payroll-changed";
const PAYROLL_LIVE_CHANNEL = "erp-payroll-live";
let payrollLive: BroadcastChannel | null = null;

function payrollLiveChannel() {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!payrollLive) payrollLive = new BroadcastChannel(PAYROLL_LIVE_CHANNEL);
  return payrollLive;
}

/** صفوف الكشف المحفوظة بدون إعادة توليد من ملف الموظفين */
export function loadStoredPayrollRows(periodKey?: string): PayrollStoredRow[] {
  const key = periodKey || currentPeriodKey();
  const run = loadPayrollRun(key);
  if (run?.rows?.length) return run.rows;
  if (key === currentPeriodKey()) {
    try {
      const raw = readBusinessRaw(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PayrollStoredRow[];
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {
      /* ignore */
    }
  }
  return [];
}

let notifyPayrollTimer: ReturnType<typeof setTimeout> | null = null;

export function notifyPayrollSheetChanged() {
  if (typeof window === "undefined") return;
  if (notifyPayrollTimer) return;
  notifyPayrollTimer = setTimeout(() => {
    notifyPayrollTimer = null;
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(ERP_PAYROLL_CHANGED_EVENT));
    try {
      payrollLiveChannel()?.postMessage({ type: "payroll", at: Date.now() });
    } catch {
      /* ignore */
    }
  }, 80);
}

export function subscribePayrollLive(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const channel = payrollLiveChannel();
  const onMessage = () => onChange();
  channel?.addEventListener("message", onMessage);
  return () => {
    channel?.removeEventListener("message", onMessage);
  };
}

export function notifyPayrollAdvancesChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("erp-cloud-data-updated"));
  window.dispatchEvent(new Event("erp-payroll-advances-updated"));
}

export function syncPayrollFromHr(periodKey: string): PayrollStoredRow[] {
  const perf = new Map(summarizeByEmployee(periodKey).map((s) => [s.employeeId, s]));
  const rows = loadPayroll(periodKey).map((r) => {
    const att = attendanceSummaryForPeriod(r.id, periodKey);
    const debt = debtInstallmentForPeriod(r.id, periodKey, r.name);
    const p = perf.get(r.id);
    return recomputeNet(
      {
        ...r,
        absenceDelayDays: n(r.absenceDelayDays) > 0 ? r.absenceDelayDays : fmt(att.absenceDelayDays),
        actualWorkDays: String(att.actualWorkDays),
        overtimeHours: n(r.overtimeHours) > 0 ? r.overtimeHours : fmt(att.overtimeHours),
        latenessDeduction: n(r.latenessDeduction) > 0 ? r.latenessDeduction : fmt(att.timeExcessValue),
        debtRepayment: fmt(debt),
        bonuses: p ? fmt(p.bonuses) : r.bonuses,
        grants: p ? fmt(p.grants) : r.grants,
        incentiveFixed: p ? fmt(p.incentives) : r.incentiveFixed,
        penalties: p ? fmt(p.penalties) : r.penalties,
      },
      periodKey,
    );
  });
  savePayroll(rows, periodKey);
  return rows;
}

/** يحدّث قسط السلفة/المديونية على كشف الفترة من جداول السداد المعتمدة */
export function applyDebtInstallmentsToPayroll(periodKey: string, persist = false): PayrollStoredRow[] {
  const run = loadPayrollRun(periodKey);
  if (run && isPayrollLocked(run.status)) return loadPayroll(periodKey);
  const rows = withDebtInstallments(loadPayroll(periodKey), periodKey);
  if (persist) savePayroll(rows, periodKey);
  return rows;
}

/** يوم 1 من كل شهر: تحديث الراتب الأساسي من بيانات الموظف تلقائياً */
export function ensureMonthlyPayrollAutoDeposit() {
  const now = new Date();
  if (now.getDate() !== 1) return false;

  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const flagKey = `erp_payroll_auto_${month}`;
  if (localStorage.getItem(flagKey) === "1") return false;

  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const rows = loadPayroll();
  const next = rows.map((r) => {
    if (isPayrollDemoId(r.id) || r.isDemo) return r;
    const emp = employees.find((e) => e.id === r.id || payrollRowMatchesEmployee(r, e));
    if (!emp || emp.isDemo) return r;
    const base = parseNum(emp.salary);
    return recomputeNet(
      rowFromEmployee(emp, {
        ...r,
        baseSalary: fmt(base),
        otherNotes: `إيداع راتب تلقائي — ${month}`,
      } as PayrollStoredRow),
    );
  });
  savePayroll(next);
  localStorage.setItem(flagKey, "1");
  return true;
}
