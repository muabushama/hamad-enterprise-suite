import { DEFAULT_EMPLOYEES, loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import {
  computeIslamSalary,
  fmtMoney,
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
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { applyPayrollValueOverrides } from "@/lib/payrollSheetLayout";

const KEY = "erp_payroll_v1";
const SHEET_REMOVED_KEY = "erp_payroll_sheet_removed_v1";

type RemovedMap = Record<string, string[]>;

function readRemovedMap(): RemovedMap {
  try {
    const raw = localStorage.getItem(SHEET_REMOVED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as RemovedMap;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: RemovedMap = {};
    for (const [key, ids] of Object.entries(parsed)) {
      if (Array.isArray(ids)) out[key] = ids.map(String).filter(Boolean);
    }
    return out;
  } catch {
    return {};
  }
}

function writeRemovedMap(map: RemovedMap) {
  markSystemDataActive();
  localStorage.setItem(SHEET_REMOVED_KEY, JSON.stringify(map));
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

export function restorePayrollSheetRows(periodKey: string) {
  const map = readRemovedMap();
  if (!map[periodKey]) return;
  delete map[periodKey];
  writeRemovedMap(map);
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
  return fmtMoney(value);
}

function n(s?: string) {
  return parseNum(s);
}

function rowFromEmployee(e: StoredEmployee, template?: PayrollStoredRow): PayrollStoredRow {
  const base = parseNum(e.salary);
  const t = template;
  return {
    id: e.id,
    name: e.name,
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
    code: t?.code ?? e.id.replace(/\D/g, "") ?? e.id,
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
    const recomputed = recomputeNet(r);
    const earnings = payrollEarnings(recomputed);
    const deductions = payrollDeductions(recomputed);
    grossTotal += earnings;
    netTotal += earnings - deductions;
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
    const recomputed = recomputeNet(r);
    tax += n(recomputed.monthlyIncomeTax);
    employeeSi += n(recomputed.insuranceAmount || recomputed.employeeSiShare || recomputed.socialInsurance);
    companySi += n(recomputed.companyInsurance);
    martyrs += n(recomputed.martyrsWage);
  }
  return {
    ...totals,
    tax: Math.round(tax),
    employeeSi: Math.round(employeeSi),
    companySi: Math.round(companySi),
    martyrs: Math.round(martyrs),
  };
}

const seed: PayrollStoredRow[] = [
  {
    id: "EMP-001",
    name: "أحمد محمد علي",
    baseSalary: "3,000",
    incentives: "2,000",
    deductions: "0",
    extraIncentive: "0",
    extraDeduction: "0",
    holidayPay: "0",
    tax: "0",
    insurance: "0",
    net: "7,000",
    incentiveFixed: "2,000",
    incentiveVariable: "1,000",
    mealAllowance: "1,000",
    workPercent: "100",
    socialInsurance: "0",
    medicalInsurance: "0",
    penalties: "200",
    latenessDeduction: "150",
    absenceDeduction: "200",
    incomeTax: "0",
  },
];

export function loadPayroll(periodKey?: string): PayrollStoredRow[] {
  const key = periodKey || currentPeriodKey();
  try {
    const run = loadPayrollRun(key);
    if (run && isPayrollLocked(run.status) && run.rows.length > 0) {
      const realLocked = run.rows.filter((r) => !isPayrollDemoId(r.id));
      const demo = getDemoPayrollRows(key).map((r) => recomputeNet({ ...r, isDemo: true, periodKey: key }, key));
      return [...realLocked, ...demo];
    }
    let stored: PayrollStoredRow[] = run?.rows || [];
    if (key === currentPeriodKey()) {
      const raw = localStorage.getItem(KEY);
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
      } else if (stored.length === 0 && !isSeedDataDisabled()) {
        stored = seed;
      }
    }
    const employees = loadEmployees(DEFAULT_EMPLOYEES);
    const byId = new Map(stored.map((r) => [r.id, r]));
    const empIds = new Set(employees.map((e) => e.id));
    const removed = new Set(loadPayrollSheetRemoved(key));
    const real = employees
      .filter((e) => !removed.has(e.id))
      .map((e) => {
        const prev = byId.get(e.id);
        return recomputeNet(rowFromEmployee(e, prev), key);
      });
    const imported = stored
      .filter((r) => !empIds.has(r.id) && !removed.has(r.id) && !isPayrollDemoId(r.id) && !r.isDemo)
      .map((r) => recomputeNet({ ...r, periodKey: key }, key));
    const demo = getDemoPayrollRows(key).map((r) => recomputeNet({ ...r, isDemo: true, periodKey: key }, key));
    return withDebtInstallments([...real, ...imported, ...demo], key);
  } catch {
    const demo = getDemoPayrollRows(key).map((r) => recomputeNet({ ...r, isDemo: true, periodKey: key }, key));
    const base = isSeedDataDisabled() ? [] : seed.map((r) => recomputeNet(r, key));
    return withDebtInstallments([...base, ...demo], key);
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

export function savePayroll(rows: PayrollStoredRow[], periodKey?: string) {
  const key = periodKey || rows[0]?.periodKey || currentPeriodKey();
  const demoRows = rows.filter((r) => isPayrollDemoId(r.id) || r.isDemo);
  const realRows = rows.filter((r) => !isPayrollDemoId(r.id) && !r.isDemo);
  if (demoRows.length > 0) {
    setDemoPayrollRows(key, demoRows.map((r) => recomputeNet({ ...r, isDemo: true, periodKey: key }, key)));
  }
  const existing = loadPayrollRun(key);
  const locked = existing ? isPayrollLocked(existing.status) : false;
  const withDebts = locked ? realRows : withDebtInstallments(realRows, key);
  const nextRows = locked ? withDebts : withDebts.map((r) => recomputeNet({ ...r, periodKey: key }, key));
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
    localStorage.setItem(KEY, JSON.stringify(nextRows));
  }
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
export function applyDebtInstallmentsToPayroll(periodKey: string): PayrollStoredRow[] {
  const run = loadPayrollRun(periodKey);
  if (run && isPayrollLocked(run.status)) return loadPayroll(periodKey);
  const rows = withDebtInstallments(loadPayroll(periodKey), periodKey);
  savePayroll(rows, periodKey);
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
  const byId = new Map(rows.map((r) => [r.id, r]));
  const next = employees.filter((e) => !e.isDemo).map((e) => {
    const prev = byId.get(e.id);
    const base = parseNum(e.salary);
    return recomputeNet(
      rowFromEmployee(e, {
        ...prev,
        baseSalary: fmt(base),
        otherNotes: `إيداع راتب تلقائي — ${month}`,
      } as PayrollStoredRow)
    );
  });

  const extra = rows.filter(
    (r) => !employees.some((e) => e.id === r.id) && !isPayrollDemoId(r.id) && !r.isDemo,
  );
  savePayroll([...next, ...extra]);
  localStorage.setItem(flagKey, "1");
  return true;
}
