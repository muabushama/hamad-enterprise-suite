import { fmtMoney, n } from "@/lib/islamPayrollEngine";
import { DEFAULT_EMPLOYEES, loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { loadAdvanceRequests } from "@/lib/payrollAdvances";
import { loadEmployeeDebts, resolveDebtInstallment, type EmployeeDebt } from "@/lib/payrollIslamStorage";
import { currentPeriodKey } from "@/lib/payrollStorage";
import { loadGooglePayrollLive, loadGooglePayrollRun, type GooglePayrollRow } from "@/lib/googlePayrollStorage";

/** اليومي = الراتب الأساسي ÷ 30 مهما كان عدد أيام الشهر */
export const SALARY_DAYS_PER_MONTH = 30;

export type SalaryLedgerKind = "advance" | "absence" | "lateness" | "workErrors" | "tasks" | "taskBonus";

export type SalaryLedgerLine = {
  id: string;
  kind: SalaryLedgerKind;
  amount: number;
  text: string;
  date?: string;
};

export type SalaryLedgerDay = {
  date: string;
  base: number;
  advance: number;
  total: number;
};

export type SalaryLedger = {
  employeeId: string;
  periodKey: string;
  hasSheetRow: boolean;
  baseSalary: number;
  dailyBase: number;
  /** معامل حساب الإضافي (AE) — المرتب الشهري زي ما الشيت حسبه */
  sheetMonthly: number;
  today?: SalaryLedgerDay;
  days: SalaryLedgerDay[];
  advanceDeductions: SalaryLedgerLine[];
  kpiDeductions: SalaryLedgerLine[];
  taskBonuses: SalaryLedgerLine[];
  totalAdvances: number;
  totalKpiDeductions: number;
  totalBonuses: number;
  /** صافي KPI بالإشارة: المكافآت − الخصومات (ده اللي بيتكتب في عمود KPI في الشيت) */
  kpiNet: number;
  finalMonthly: number;
};

function round2(value: number) {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function egp(value: number) {
  return `${fmtMoney(round2(value))} ج.م`;
}

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function periodBounds(periodKey: string) {
  const [y, m] = periodKey.split("-").map(Number);
  const lastDay = y && m ? new Date(y, m, 0).getDate() : 30;
  return { start: `${periodKey}-01`, end: `${periodKey}-${String(lastDay).padStart(2, "0")}` };
}

export function sheetRowForEmployee(employeeId: string, periodKey: string): GooglePayrollRow | undefined {
  const run = loadGooglePayrollRun(periodKey);
  return run?.rows.find((row) => row.employeeId === employeeId || row.id === employeeId) || loadGooglePayrollLive(employeeId, periodKey);
}

function sheetNumber(row: GooglePayrollRow | undefined, key: string): number {
  if (!row) return 0;
  const computed = row.computed?.[key];
  if (computed != null && String(computed).trim() !== "") return n(computed);
  return n((row as Record<string, unknown>)[key] as string);
}

function withNote(text: string, note?: string) {
  return note ? `${text} — ${note}` : text;
}

function debtActiveInPeriod(debt: EmployeeDebt, periodKey: string) {
  const { start, end } = periodBounds(periodKey);
  if (debt.startDate && debt.startDate > end) return false;
  if (debt.endDate && debt.endDate < start) return false;
  return n(debt.remaining) > 0 || (debt.settledPeriods || []).includes(periodKey);
}

/** قسط الفترة — لو الفترة اتسوّت قبل كده بنعرض القسط المخطط بدل المتبقي */
function debtInstallment(debt: EmployeeDebt, periodKey: string, base: number) {
  if (debt.deductFromSalary === false) return 0;
  if (!(debt.settledPeriods || []).includes(periodKey)) return resolveDebtInstallment(debt, base);
  const planned = debt.deductMode === "percent" && n(debt.percentOfSalary) > 0 ? (base * n(debt.percentOfSalary)) / 100 : n(debt.monthlyInstallment);
  return Math.min(planned, n(debt.total));
}

function advanceDay(request: { decidedAt?: string; startDate?: string; requestDate?: string }) {
  return String(request.decidedAt || request.startDate || request.requestDate || "").slice(0, 10);
}

export function buildSalaryLedger(
  employeeId: string,
  periodKey: string = currentPeriodKey(),
  options?: { employee?: StoredEmployee; row?: GooglePayrollRow | null },
): SalaryLedger {
  const employee = options?.employee || loadEmployees(DEFAULT_EMPLOYEES).find((emp) => emp.id === employeeId);
  const row = options?.row === null ? undefined : options?.row || sheetRowForEmployee(employeeId, periodKey);
  const baseSalary = sheetNumber(row, "baseSalary") || n(employee?.salary);
  const dailyBase = round2(baseSalary / SALARY_DAYS_PER_MONTH);
  const sheetMonthly = row ? sheetNumber(row, "net") : baseSalary;
  const { start, end } = periodBounds(periodKey);

  const advancesByDay = new Map<string, number>();
  for (const request of loadAdvanceRequests()) {
    if (request.employeeId !== employeeId || request.status !== "approved") continue;
    const day = advanceDay(request);
    if (!day || day < start || day > end) continue;
    advancesByDay.set(day, (advancesByDay.get(day) || 0) + n(request.amount));
  }
  const dayOf = (date: string): SalaryLedgerDay => {
    const advance = round2(advancesByDay.get(date) || 0);
    return { date, base: dailyBase, advance, total: round2(dailyBase + advance) };
  };
  const today = todayIso();
  const lastDay = today < start ? "" : today < end ? today : end;
  const days: SalaryLedgerDay[] = [];
  for (let day = 1; lastDay && `${periodKey}-${String(day).padStart(2, "0")}` <= lastDay; day += 1) {
    days.push(dayOf(`${periodKey}-${String(day).padStart(2, "0")}`));
  }

  const advanceDeductions: SalaryLedgerLine[] = loadEmployeeDebts()
    .filter((debt) => debt.employeeId === employeeId && debtActiveInPeriod(debt, periodKey))
    .map((debt) => ({ debt, amount: round2(debtInstallment(debt, periodKey, baseSalary)) }))
    .filter(({ amount }) => amount > 0)
    .map(({ debt, amount }) => ({
      id: `adv:${debt.id}`,
      kind: "advance" as const,
      amount,
      date: debt.startDate,
      text: withNote(`تم خصم ${egp(amount)} من المرتب الشهري قسط سلفة (إجمالي ${egp(n(debt.total))})`, debt.notes),
    }));

  const kpiDeductions: SalaryLedgerLine[] = [];
  const taskBonuses: SalaryLedgerLine[] = [];

  const sum = (lines: SalaryLedgerLine[]) => round2(lines.reduce((total, line) => total + line.amount, 0));
  const totalAdvances = sum(advanceDeductions);
  const totalKpiDeductions = 0;
  const totalBonuses = 0;
  const kpiNet = 0;
  return {
    employeeId,
    periodKey,
    hasSheetRow: Boolean(row),
    baseSalary,
    dailyBase,
    sheetMonthly,
    today: today >= start && today <= end ? dayOf(today) : undefined,
    days,
    advanceDeductions,
    kpiDeductions,
    taskBonuses,
    totalAdvances,
    totalKpiDeductions,
    totalBonuses,
    kpiNet,
    finalMonthly: round2(sheetMonthly - totalAdvances + kpiNet),
  };
}

/** قيم عواميد السيستم في الشيت لكل موظف في الفترة */
export function systemColumnValues(periodKey: string, rows: GooglePayrollRow[]) {
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  return rows
    .filter((row) => row.employeeId)
    .map((row) => {
      const employee = employees.find((emp) => emp.id === row.employeeId);
      const ledger = buildSalaryLedger(row.employeeId, periodKey, { employee, row });
      return { employeeId: row.employeeId, sys_advances: ledger.totalAdvances, sys_kpi: ledger.kpiNet };
    });
}

export function dailySalaryOf(salary: string | number | undefined) {
  return round2(n(salary) / SALARY_DAYS_PER_MONTH);
}
