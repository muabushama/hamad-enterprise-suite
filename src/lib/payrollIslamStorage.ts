import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import {
  DEFAULT_PAYROLL_CALC_SETTINGS,
  DEFAULT_TAX_BRACKETS,
  computeIslamAnnualBonus,
  computeIslamCommission,
  fmtMoney,
  n,
  periodKeyOf,
  type PayrollCalcSettings,
  type TaxBracket,
  type WorkDaysMode,
} from "@/lib/islamPayrollEngine";
import { compactPayrollRunsValue } from "@/lib/localStorageQuota";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import type { PayrollStoredRow } from "@/lib/payrollStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
import {
  getDemoAnnual,
  getDemoCommissions,
  getDemoCustomItems,
  getDemoDebts,
  isPayrollDemoId,
  loadPayrollDemoBundle,
  setDemoAnnual,
  setDemoCommissions,
  setDemoDebts,
} from "@/lib/payrollDemoData";

const SETTINGS_KEY = "erp_payroll_islam_settings_v1";
const COMMISSION_KEY = "erp_payroll_commission_v2";
const ANNUAL_KEY = "erp_payroll_annual_incentives_v2";
const ANNUAL_POOL_KEY = "erp_payroll_annual_pool_v1";
const RUNS_KEY = "erp_payroll_runs_v1";
const CUSTOM_ITEMS_KEY = "erp_payroll_custom_items_v1";
const DEBTS_KEY = "erp_payroll_debts_v1";
const LEGACY_PAYROLL_KEY = "erp_payroll_v1";
const LEGACY_COMMISSION_KEY = "erp_payroll_commission_v1";
const LEGACY_ANNUAL_KEY = "erp_payroll_annual_incentives_v1";

export type IslamPayrollSettings = PayrollCalcSettings;

function normalizeSettings(p: Partial<IslamPayrollSettings> | null | undefined): IslamPayrollSettings {
  const d = DEFAULT_PAYROLL_CALC_SETTINGS;
  const brackets: TaxBracket[] =
    Array.isArray(p?.taxBrackets) && p!.taxBrackets!.length > 0 ? p!.taxBrackets! : DEFAULT_TAX_BRACKETS;
  const mode = (p?.workDaysMode || d.workDaysMode) as WorkDaysMode;
  let workDays = n(p?.workDays) || d.workDays;
  if (mode === "fixed26") workDays = 26;
  if (mode === "fixed30") workDays = 30;
  return {
    insuredMin: n(p?.insuredMin) || d.insuredMin,
    personalExemptionAnnual: n(p?.personalExemptionAnnual) || d.personalExemptionAnnual,
    workDays,
    workDaysMode: mode,
    martyrsPer10000: n(p?.martyrsPer10000) || d.martyrsPer10000,
    employeeSiRate: n(p?.employeeSiRate) || d.employeeSiRate,
    companySiRate: n(p?.companySiRate),
    taxBrackets: brackets,
    annualSplitMonths: n(p?.annualSplitMonths) || d.annualSplitMonths,
    annualRetention: n(p?.annualRetention) || d.annualRetention,
    applyPerformanceToAnnual: Boolean(p?.applyPerformanceToAnnual),
    delayHoursPerDay: n(p?.delayHoursPerDay) || d.delayHoursPerDay,
    netSalaryInput: p?.netSalaryInput !== false,
  };
}

export function loadPayrollIslamSettings(): IslamPayrollSettings {
  try {
    const raw = readBusinessRaw(SETTINGS_KEY);
    if (!raw) return { ...dClone(), netSalaryInput: true };
    return normalizeSettings(JSON.parse(raw) as Partial<IslamPayrollSettings>);
  } catch {
    return { ...dClone(), netSalaryInput: true };
  }
}

function dClone(): IslamPayrollSettings {
  return {
    ...DEFAULT_PAYROLL_CALC_SETTINGS,
    taxBrackets: DEFAULT_TAX_BRACKETS.map((b) => ({ ...b })),
  };
}

export function savePayrollIslamSettings(s: IslamPayrollSettings) {
  markSystemDataActive();
  void writeBusinessRaw(SETTINGS_KEY, JSON.stringify(normalizeSettings(s)));
}

export type PayrollRunStatus = "draft" | "review" | "approved" | "paid" | "cancelled";

export const PAYROLL_STATUS_LABEL: Record<PayrollRunStatus, string> = {
  draft: "مسودة",
  review: "قيد المراجعة",
  approved: "معتمد",
  paid: "مصروف",
  cancelled: "ملغى",
};

export type PayrollAuditRow = {
  at: string;
  by: string;
  action: string;
  detail?: string;
};

export type PayrollRun = {
  periodKey: string;
  status: PayrollRunStatus;
  settingsSnapshot?: IslamPayrollSettings;
  rows: PayrollStoredRow[];
  audit: PayrollAuditRow[];
  journalRef?: string;
  paidAt?: string;
};

function loadAllRuns(): Record<string, PayrollRun> {
  try {
    const raw = readBusinessRaw(RUNS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Record<string, PayrollRun>;
      if (p && typeof p === "object") return p;
    }
  } catch {
    /* ignore */
  }
  const migrated = migrateLegacyPayroll();
  if (migrated) return migrated;
  return {};
}

function saveAllRuns(runs: Record<string, PayrollRun>) {
  markSystemDataActive();
  void writeBusinessRaw(RUNS_KEY, compactPayrollRunsValue(JSON.stringify(runs)));
}

function migrateLegacyPayroll(): Record<string, PayrollRun> | null {
  try {
    const raw = readBusinessRaw(LEGACY_PAYROLL_KEY);
    if (!raw) return null;
    const rows = JSON.parse(raw) as PayrollStoredRow[];
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const now = new Date();
    const periodKey = periodKeyOf(now.getFullYear(), now.getMonth());
    const run: PayrollRun = {
      periodKey,
      status: "draft",
      rows,
      audit: [{ at: new Date().toISOString(), by: "system", action: "migrate", detail: "نقل الكشف القديم إلى الفترة الحالية" }],
    };
    const map = { [periodKey]: run };
    void writeBusinessRaw(RUNS_KEY, JSON.stringify(map));
    return map;
  } catch {
    return null;
  }
}

export function listPayrollPeriods(): string[] {
  const demoKeys = Object.keys(loadPayrollDemoBundle()?.payrollByPeriod || {});
  return [...new Set([...Object.keys(loadAllRuns()), ...demoKeys])].sort().reverse();
}

export function loadPayrollRun(periodKey: string): PayrollRun | null {
  return loadAllRuns()[periodKey] || null;
}

export function savePayrollRun(run: PayrollRun) {
  const all = loadAllRuns();
  all[run.periodKey] = run;
  saveAllRuns(all);
}

export function transitionPayrollRun(
  periodKey: string,
  next: PayrollRunStatus,
  by: string,
  detail?: string,
): PayrollRun {
  const existing = loadPayrollRun(periodKey) || {
    periodKey,
    status: "draft" as PayrollRunStatus,
    rows: [],
    audit: [],
  };
  if (existing.status === "paid" && next === "paid") {
    throw new Error("تم صرف مرتبات هذا الشهر مسبقاً");
  }
  if (existing.status === "cancelled" && next !== "draft") {
    throw new Error("الكشف ملغى — أعد فتحه كمسودة أولاً");
  }
  const allowed: Record<PayrollRunStatus, PayrollRunStatus[]> = {
    draft: ["review", "cancelled"],
    review: ["approved", "draft", "cancelled"],
    approved: ["paid", "review"],
    // إعادة فتح المصروف للأدمن فقط — القيود المحاسبية تبقى كما هي
    paid: ["review"],
    cancelled: ["draft"],
  };
  if (!allowed[existing.status].includes(next)) {
    throw new Error(`لا يمكن التحويل من ${PAYROLL_STATUS_LABEL[existing.status]} إلى ${PAYROLL_STATUS_LABEL[next]}`);
  }
  const run: PayrollRun = {
    ...existing,
    status: next,
    settingsSnapshot: next === "approved" ? loadPayrollIslamSettings() : existing.settingsSnapshot,
    paidAt: next === "paid" ? new Date().toISOString() : existing.paidAt,
    audit: [
      { at: new Date().toISOString(), by, action: next, detail },
      ...(existing.audit || []),
    ],
  };
  savePayrollRun(run);
  return run;
}

export function isPayrollLocked(status: PayrollRunStatus): boolean {
  return status === "approved" || status === "paid";
}

export function settingsForPeriod(periodKey: string): IslamPayrollSettings {
  const run = loadPayrollRun(periodKey);
  if (run?.settingsSnapshot && isPayrollLocked(run.status)) return normalizeSettings(run.settingsSnapshot);
  return loadPayrollIslamSettings();
}

export type CommissionStoredRow = {
  id: string;
  code: string;
  name: string;
  jobTitle: string;
  commission: string;
  adminDeduction: string;
  deductionReason: string;
  net: string;
  periodKey?: string;
};

function recomputeCommission(r: CommissionStoredRow): CommissionStoredRow {
  const c = computeIslamCommission(n(r.commission), n(r.adminDeduction));
  return { ...r, net: fmtMoney(c.net) };
}

type CommissionBag = Record<string, CommissionStoredRow[]>;

function loadCommissionBag(): CommissionBag {
  try {
    const raw = readBusinessRaw(COMMISSION_KEY);
    if (raw) {
      const p = JSON.parse(raw) as CommissionBag | CommissionStoredRow[];
      if (Array.isArray(p)) return { default: p };
      if (p && typeof p === "object") return p;
    }
    const legacy = readBusinessRaw(LEGACY_COMMISSION_KEY);
    if (legacy) {
      const p = JSON.parse(legacy) as CommissionStoredRow[];
      if (Array.isArray(p)) return { default: p };
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function loadCommissions(periodKey?: string): CommissionStoredRow[] {
  const bag = loadCommissionBag();
  const key = periodKey || "default";
  const stored = bag[key] || bag.default || [];
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const byId = new Map(stored.map((r) => [r.id, r]));
  return [
    ...employees.map((e) =>
      recomputeCommission({
        id: e.id,
        code: byId.get(e.id)?.code || e.id.replace(/\D/g, "") || e.id,
        name: e.name,
        jobTitle: byId.get(e.id)?.jobTitle || e.position || "",
        commission: byId.get(e.id)?.commission || "0",
        adminDeduction: byId.get(e.id)?.adminDeduction || "0",
        deductionReason: byId.get(e.id)?.deductionReason || "",
        net: "0",
        periodKey: key,
      }),
    ),
    ...getDemoCommissions(key).map(recomputeCommission),
  ];
}

export function saveCommissions(rows: CommissionStoredRow[], periodKey?: string) {
  const bag = loadCommissionBag();
  const key = periodKey || rows[0]?.periodKey || "default";
  const demo = rows.filter((r) => isPayrollDemoId(r.id));
  if (demo.length > 0) setDemoCommissions(key, demo);
  bag[key] = rows.filter((r) => !isPayrollDemoId(r.id)).map(recomputeCommission);
  if (bag[key].length > 0) markSystemDataActive();
  void writeBusinessRaw(COMMISSION_KEY, JSON.stringify(bag));
}

export type AnnualIncentiveRow = {
  id: string;
  code: string;
  name: string;
  jobTitle: string;
  performanceRate: string;
  bonusAmount: string;
  monthlyShare: string;
  twelveMonthPayout: string;
  year?: number;
};

function annualOpts() {
  const s = loadPayrollIslamSettings();
  return {
    splitMonths: s.annualSplitMonths,
    retention: s.annualRetention,
    applyPerformance: s.applyPerformanceToAnnual,
  };
}

function recomputeAnnual(r: AnnualIncentiveRow): AnnualIncentiveRow {
  const c = computeIslamAnnualBonus(n(r.bonusAmount), {
    ...annualOpts(),
    performanceRate: n(r.performanceRate) || 100,
  });
  return {
    ...r,
    monthlyShare: fmtMoney(c.monthlyShare),
    twelveMonthPayout: fmtMoney(c.twelveMonthPayout),
  };
}

type AnnualBag = Record<string, AnnualIncentiveRow[]>;

function loadAnnualBag(): AnnualBag {
  try {
    const raw = readBusinessRaw(ANNUAL_KEY);
    if (raw) {
      const p = JSON.parse(raw) as AnnualBag | AnnualIncentiveRow[];
      if (Array.isArray(p)) return { default: p };
      if (p && typeof p === "object") return p;
    }
    const legacy = readBusinessRaw(LEGACY_ANNUAL_KEY);
    if (legacy) {
      const p = JSON.parse(legacy) as AnnualIncentiveRow[];
      if (Array.isArray(p)) return { default: p };
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function loadAnnualIncentives(year?: number): AnnualIncentiveRow[] {
  const bag = loadAnnualBag();
  const key = year ? String(year) : "default";
  const stored = bag[key] || bag.default || [];
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const byId = new Map(stored.map((r) => [r.id, r]));
  return [
    ...employees.map((e) =>
      recomputeAnnual({
        id: e.id,
        code: byId.get(e.id)?.code || e.id.replace(/\D/g, "") || e.id,
        name: e.name,
        jobTitle: byId.get(e.id)?.jobTitle || e.position || "",
        performanceRate: byId.get(e.id)?.performanceRate || "100",
        bonusAmount: byId.get(e.id)?.bonusAmount || "0",
        monthlyShare: "0",
        twelveMonthPayout: "0",
        year,
      }),
    ),
    ...getDemoAnnual(key).map(recomputeAnnual),
  ];
}

export function saveAnnualIncentives(rows: AnnualIncentiveRow[], year?: number) {
  const bag = loadAnnualBag();
  const key = year ? String(year) : String(rows[0]?.year || "default");
  const demo = rows.filter((r) => isPayrollDemoId(r.id));
  if (demo.length > 0) setDemoAnnual(key, demo);
  bag[key] = rows.filter((r) => !isPayrollDemoId(r.id)).map(recomputeAnnual);
  if (bag[key].length > 0) markSystemDataActive();
  void writeBusinessRaw(ANNUAL_KEY, JSON.stringify(bag));
}

export type AnnualBonusPool = {
  performanceBase: string;
  bonusAmount: string;
  monthlyShare: string;
  twelveMonthPayout: string;
};

export function loadAnnualPool(): AnnualBonusPool {
  try {
    const raw = readBusinessRaw(ANNUAL_POOL_KEY);
    if (raw) {
      const p = JSON.parse(raw) as AnnualBonusPool;
      const c = computeIslamAnnualBonus(n(p.bonusAmount), annualOpts());
      return {
        performanceBase: p.performanceBase || "10000",
        bonusAmount: p.bonusAmount || "0",
        monthlyShare: fmtMoney(c.monthlyShare),
        twelveMonthPayout: fmtMoney(c.twelveMonthPayout),
      };
    }
  } catch {
    /* ignore */
  }
  const c = computeIslamAnnualBonus(5000, annualOpts());
  return {
    performanceBase: "10000",
    bonusAmount: "5000",
    monthlyShare: fmtMoney(c.monthlyShare),
    twelveMonthPayout: fmtMoney(c.twelveMonthPayout),
  };
}

export function saveAnnualPool(pool: AnnualBonusPool) {
  markSystemDataActive();
  const c = computeIslamAnnualBonus(n(pool.bonusAmount), annualOpts());
  void writeBusinessRaw(
    ANNUAL_POOL_KEY,
    JSON.stringify({
      ...pool,
      monthlyShare: fmtMoney(c.monthlyShare),
      twelveMonthPayout: fmtMoney(c.twelveMonthPayout),
    }),
  );
}

export type CustomPayrollItem = {
  id: string;
  name: string;
  kind: "addition" | "deduction";
  entersInsurance: boolean;
  entersTax: boolean;
  monthly: boolean;
  amountMode: "fixed" | "variable";
  defaultAmount: string;
  applyTo: "all" | "selected";
  employeeIds: string[];
  active: boolean;
};

export function loadCustomPayrollItems(): CustomPayrollItem[] {
  try {
    const raw = readBusinessRaw(CUSTOM_ITEMS_KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as CustomPayrollItem[];
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

export function saveCustomPayrollItems(items: CustomPayrollItem[]) {
  markSystemDataActive();
  void writeBusinessRaw(CUSTOM_ITEMS_KEY, JSON.stringify(items));
}

export function customAmountsForEmployee(employeeId: string): {
  additions: number;
  deductions: number;
  taxExempt: number;
  insuranceExtra: number;
} {
  const items = [...loadCustomPayrollItems(), ...getDemoCustomItems()].filter((i) => i.active);
  let additions = 0;
  let deductions = 0;
  let taxExempt = 0;
  let insuranceExtra = 0;
  for (const item of items) {
    const applies = item.applyTo === "all" || item.employeeIds.includes(employeeId);
    if (!applies) continue;
    const amt = n(item.defaultAmount);
    if (item.kind === "addition") {
      additions += amt;
      if (!item.entersTax) taxExempt += amt;
      if (item.entersInsurance) insuranceExtra += amt;
    } else {
      deductions += amt;
    }
  }
  return { additions, deductions, taxExempt, insuranceExtra };
}

export type EmployeeDebt = {
  id: string;
  employeeId: string;
  employeeName: string;
  total: string;
  paid: string;
  monthlyInstallment: string;
  remaining: string;
  startDate: string;
  endDate: string;
  notes?: string;
  /** فترات المرتب اللي اتثبت فيها القسط (معتمد/مدفوع) */
  settledPeriods?: string[];
  deductFromSalary?: boolean;
  deductMode?: "amount" | "percent";
  percentOfSalary?: string;
  salaryBase?: string;
};

export function loadEmployeeDebts(): EmployeeDebt[] {
  try {
    const raw = readBusinessRaw(DEBTS_KEY);
    let stored: EmployeeDebt[] = [];
    if (raw) {
      const p = JSON.parse(raw) as EmployeeDebt[];
      if (Array.isArray(p)) stored = p.map(recomputeDebt);
    }
    return [...stored, ...getDemoDebts().map(recomputeDebt)];
  } catch {
    return getDemoDebts().map(recomputeDebt);
  }
}

function recomputeDebt(d: EmployeeDebt): EmployeeDebt {
  const remaining = Math.max(0, n(d.total) - n(d.paid));
  return {
    ...d,
    remaining: fmtMoney(remaining),
    settledPeriods: Array.isArray(d.settledPeriods) ? d.settledPeriods : [],
  };
}

export function saveEmployeeDebts(rows: EmployeeDebt[]) {
  const demo = rows.filter((r) => isPayrollDemoId(r.employeeId));
  if (demo.length > 0) setDemoDebts(demo);
  const real = rows.filter((r) => !isPayrollDemoId(r.employeeId)).map(recomputeDebt);
  markSystemDataActive();
  void writeBusinessRaw(DEBTS_KEY, JSON.stringify(real));
}

function debtMatchesEmployee(d: EmployeeDebt, employeeId: string, employeeName?: string) {
  if (d.employeeId && d.employeeId === employeeId) return true;
  if (employeeName && d.employeeName && d.employeeName.trim() === employeeName.trim()) return true;
  return false;
}

export function employeeSalaryAmount(employeeId: string, employeeName?: string): number {
  const list = loadEmployees(DEFAULT_EMPLOYEES);
  const emp =
    list.find((e) => e.id === employeeId) ||
    (employeeName ? list.find((e) => e.name.trim() === employeeName.trim()) : undefined);
  return n(emp?.salary);
}

export function resolveDebtInstallment(d: EmployeeDebt, salary?: number): number {
  if (d.deductFromSalary === false) return 0;
  const remaining = Math.max(0, n(d.remaining));
  if (remaining <= 0) return 0;
  if (d.deductMode === "percent" && n(d.percentOfSalary) > 0) {
    const base = salary && salary > 0 ? salary : n(d.salaryBase) || employeeSalaryAmount(d.employeeId, d.employeeName);
    return Math.min(Math.round(((base * n(d.percentOfSalary)) / 100) * 100) / 100, remaining);
  }
  return Math.min(n(d.monthlyInstallment), remaining);
}

export function debtInstallmentForPeriod(employeeId: string, periodKey: string, employeeName?: string): number {
  const [y, m] = periodKey.split("-").map(Number);
  if (!y || !m) return 0;
  const periodStart = `${periodKey}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const periodEnd = `${periodKey}-${String(lastDay).padStart(2, "0")}`;
  const salary = employeeSalaryAmount(employeeId, employeeName);
  return loadEmployeeDebts()
    .filter((d) => debtMatchesEmployee(d, employeeId, employeeName) && n(d.remaining) > 0)
    .filter((d) => !(d.settledPeriods || []).includes(periodKey))
    .filter((d) => (!d.startDate || d.startDate <= periodEnd) && (!d.endDate || d.endDate >= periodStart))
    .reduce((s, d) => s + resolveDebtInstallment(d, salary), 0);
}

export function applyDebtPayment(employeeId: string, amount: number) {
  if (amount <= 0) return;
  let left = amount;
  const next = loadEmployeeDebts().map((d) => {
    if (d.employeeId !== employeeId || left <= 0) return d;
    const pay = Math.min(left, n(d.remaining));
    left -= pay;
    return recomputeDebt({ ...d, paid: fmtMoney(n(d.paid) + pay) });
  });
  saveEmployeeDebts(next);
}

/** يثبت قسط الفترة على المديونية وينقص المتبقي بعد اعتماد/صرف الكشف */
export function settleDebtPeriod(employeeId: string, periodKey: string, amount: number, employeeName?: string) {
  if (amount <= 0 || !periodKey) return;
  let left = amount;
  const next = loadEmployeeDebts().map((d) => {
    if (!debtMatchesEmployee(d, employeeId, employeeName) || left <= 0) return d;
    if ((d.settledPeriods || []).includes(periodKey)) return d;
    const pay = Math.min(left, resolveDebtInstallment(d, employeeSalaryAmount(employeeId, employeeName)), n(d.remaining));
    if (pay <= 0) return d;
    left -= pay;
    return recomputeDebt({
      ...d,
      paid: fmtMoney(n(d.paid) + pay),
      settledPeriods: [...(d.settledPeriods || []), periodKey],
    });
  });
  saveEmployeeDebts(next);
}

export { recomputeCommission, recomputeAnnual, recomputeDebt };
