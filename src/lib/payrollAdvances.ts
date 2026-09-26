import { markSystemDataActive } from "@/lib/systemDataBackup";
import {
  employeeSalaryAmount,
  loadEmployeeDebts,
  saveEmployeeDebts,
  type EmployeeDebt,
} from "@/lib/payrollIslamStorage";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";

const KEY = "erp_payroll_advance_requests_v1";

export type AdvanceRequestStatus = "pending" | "approved" | "rejected";
export type AdvanceDeductMode = "amount" | "percent";

export type AdvanceRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: string;
  requestDate: string;
  reason: string;
  status: AdvanceRequestStatus;
  months: number;
  monthlyInstallment: string;
  startDate: string;
  endDate: string;
  deductFromSalary: boolean;
  deductMode: AdvanceDeductMode;
  percentOfSalary: string;
  salaryBase?: string;
  decidedBy?: string;
  decidedAt?: string;
  debtId?: string;
};

export type AdvanceApprovalPlan = {
  months: number;
  monthlyInstallment?: string;
  startDate: string;
  endDate?: string;
  deductFromSalary?: boolean;
  deductMode?: AdvanceDeductMode;
  percentOfSalary?: string;
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addMonths(iso: string, months: number) {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** آخر يوم في شهر السداد الأخير */
function endDateFromPlan(startIso: string, months: number) {
  const start = new Date(`${startIso}T12:00:00`);
  if (Number.isNaN(start.getTime()) || months < 1) return startIso;
  const end = new Date(start);
  end.setMonth(end.getMonth() + months);
  end.setDate(end.getDate() - 1);
  return end.toISOString().slice(0, 10);
}

export function monthsCovered(startIso: string, endIso: string): number {
  const start = new Date(`${startIso}T12:00:00`);
  const end = new Date(`${endIso}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 1;
  return Math.max(1, (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1);
}

export function suggestMonthlyInstallment(amount: number, months: number): string {
  const m = Math.max(1, Math.floor(months) || 1);
  const total = Math.max(0, amount);
  if (total <= 0) return "0";
  return String(Math.round((total / m) * 100) / 100);
}

export function installmentFromPercent(salary: number, percent: number): string {
  if (salary <= 0 || percent <= 0) return "0";
  return String(Math.round(((salary * percent) / 100) * 100) / 100);
}

function normalizeRequest(r: AdvanceRequest): AdvanceRequest {
  const monthly = r.monthlyInstallment || "0";
  return {
    ...r,
    months: Math.max(
      1,
      Number(r.months) || Math.max(1, Math.ceil(n(r.amount) / Math.max(n(monthly), 1))),
    ),
    monthlyInstallment: monthly,
    startDate: r.startDate || r.requestDate || "",
    endDate: r.endDate || "",
    deductFromSalary: r.deductFromSalary !== false,
    deductMode: r.deductMode === "percent" ? "percent" : "amount",
    percentOfSalary: r.percentOfSalary || "",
  };
}

export function resolveAdvancePlan(
  amount: number,
  salary: number,
  plan: Partial<AdvanceApprovalPlan>,
  fallback?: Partial<AdvanceRequest>,
): Required<Pick<AdvanceApprovalPlan, "months" | "startDate">> & {
  monthlyInstallment: string;
  endDate: string;
  deductFromSalary: boolean;
  deductMode: AdvanceDeductMode;
  percentOfSalary: string;
  salaryBase: string;
} {
  const deductFromSalary = plan.deductFromSalary ?? fallback?.deductFromSalary ?? true;
  const deductMode = plan.deductMode === "percent" || fallback?.deductMode === "percent" ? "percent" : "amount";
  const startDate = (plan.startDate || fallback?.startDate || todayIso()).slice(0, 10);
  const percentOfSalary = String(plan.percentOfSalary ?? fallback?.percentOfSalary ?? "");
  let months = Math.max(1, Math.floor(Number(plan.months) || Number(fallback?.months) || 1));
  const explicitEnd = (plan.endDate || "").slice(0, 10);
  const endDate = explicitEnd && explicitEnd >= startDate ? explicitEnd : endDateFromPlan(startDate, months);
  if (explicitEnd && explicitEnd >= startDate) months = monthsCovered(startDate, explicitEnd);

  let monthlyInstallment = "0";
  if (deductMode === "percent") {
    monthlyInstallment = installmentFromPercent(salary, n(percentOfSalary));
  } else {
    const monthlyRaw = plan.monthlyInstallment != null ? n(plan.monthlyInstallment) : n(fallback?.monthlyInstallment);
    monthlyInstallment = monthlyRaw > 0 ? String(monthlyRaw) : suggestMonthlyInstallment(amount, months);
  }

  return {
    months,
    monthlyInstallment,
    startDate,
    endDate,
    deductFromSalary: deductFromSalary !== false,
    deductMode,
    percentOfSalary,
    salaryBase: String(salary || 0),
  };
}

function debtFromPlan(current: AdvanceRequest, resolved: ReturnType<typeof resolveAdvancePlan>): EmployeeDebt {
  return {
    id: current.debtId || `DB-${current.id}`,
    employeeId: current.employeeId,
    employeeName: current.employeeName,
    total: current.amount,
    paid: loadEmployeeDebts().find((d) => d.id === (current.debtId || `DB-${current.id}`))?.paid || "0",
    monthlyInstallment: resolved.monthlyInstallment,
    remaining: fmtMoney(Math.max(0, n(current.amount) - n(loadEmployeeDebts().find((d) => d.id === (current.debtId || `DB-${current.id}`))?.paid))),
    startDate: resolved.startDate,
    endDate: resolved.endDate,
    notes: current.reason ? `سلفة: ${current.reason}` : "سلفة معتمدة من طلب الموظف",
    settledPeriods: loadEmployeeDebts().find((d) => d.id === (current.debtId || `DB-${current.id}`))?.settledPeriods || [],
    deductFromSalary: resolved.deductFromSalary,
    deductMode: resolved.deductMode,
    percentOfSalary: resolved.percentOfSalary,
    salaryBase: resolved.salaryBase,
  };
}

export function loadAdvanceRequests(): AdvanceRequest[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as AdvanceRequest[];
    if (!Array.isArray(p)) return [];
    return p.map(normalizeRequest);
  } catch {
    return [];
  }
}

export function saveAdvanceRequests(rows: AdvanceRequest[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
}

export function requestsForEmployee(employeeId: string): AdvanceRequest[] {
  return loadAdvanceRequests()
    .filter((r) => r.employeeId === employeeId)
    .sort((a, b) => String(b.requestDate).localeCompare(String(a.requestDate)));
}

export function pendingAdvanceRequests(): AdvanceRequest[] {
  return loadAdvanceRequests().filter((r) => r.status === "pending");
}

export function createAdvanceRequest(input: {
  employeeId: string;
  employeeName: string;
  amount: string;
  reason?: string;
}): AdvanceRequest {
  const amount = String(n(input.amount) || 0);
  const start = todayIso();
  const row: AdvanceRequest = {
    id: `ADV-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    amount,
    requestDate: start,
    reason: (input.reason || "").trim(),
    status: "pending",
    months: 1,
    monthlyInstallment: "0",
    startDate: "",
    endDate: "",
    deductFromSalary: true,
    deductMode: "amount",
    percentOfSalary: "",
  };
  saveAdvanceRequests([row, ...loadAdvanceRequests()]);
  return row;
}

function persistApproved(current: AdvanceRequest, by: string, plan?: Partial<AdvanceApprovalPlan>): AdvanceRequest {
  const salary = employeeSalaryAmount(current.employeeId, current.employeeName);
  const resolved = resolveAdvancePlan(n(current.amount), salary, plan || {}, current);
  const debt = debtFromPlan(current, resolved);
  saveEmployeeDebts([debt, ...loadEmployeeDebts().filter((d) => d.id !== debt.id)]);
  return {
    ...current,
    status: "approved",
    months: resolved.months,
    monthlyInstallment: resolved.monthlyInstallment,
    startDate: resolved.startDate,
    endDate: resolved.endDate,
    deductFromSalary: resolved.deductFromSalary,
    deductMode: resolved.deductMode,
    percentOfSalary: resolved.percentOfSalary,
    salaryBase: resolved.salaryBase,
    debtId: debt.id,
    decidedBy: by || current.decidedBy,
    decidedAt: current.decidedAt || new Date().toISOString(),
  };
}

export function decideAdvanceRequest(
  id: string,
  status: "approved" | "rejected",
  by: string,
  plan?: Partial<AdvanceApprovalPlan>,
): AdvanceRequest | null {
  const rows = loadAdvanceRequests();
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const current = rows[idx];
  if (current.status !== "pending") return current;

  if (status === "rejected") {
    const next: AdvanceRequest = {
      ...current,
      status: "rejected",
      decidedBy: by,
      decidedAt: new Date().toISOString(),
    };
    rows[idx] = next;
    saveAdvanceRequests(rows);
    return next;
  }

  const next = persistApproved(current, by, plan);
  rows[idx] = next;
  saveAdvanceRequests(rows);
  return next;
}

/** تعديل جدول سداد سلفة معتمدة — لكل موظف مستقل */
export function updateAdvancePlan(id: string, by: string, plan: Partial<AdvanceApprovalPlan>): AdvanceRequest | null {
  const rows = loadAdvanceRequests();
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const current = rows[idx];
  if (current.status !== "approved") return current;
  const next = persistApproved(current, by, plan);
  rows[idx] = next;
  saveAdvanceRequests(rows);
  return next;
}

export function advanceStatusLabel(status: AdvanceRequestStatus) {
  if (status === "approved") return "معتمدة";
  if (status === "rejected") return "مرفوضة";
  return "قيد المراجعة";
}

export function advancePlanSummary(r: Pick<AdvanceRequest, "deductFromSalary" | "deductMode" | "monthlyInstallment" | "percentOfSalary" | "months" | "startDate" | "endDate">) {
  if (!r.deductFromSalary) return `بدون خصم من المرتب · جدولة ${r.months} شهر (${r.startDate || "—"} → ${r.endDate || "—"})`;
  const cut =
    r.deductMode === "percent"
      ? `${r.percentOfSalary || "0"}٪ من المرتب ≈ ${fmtMoney(n(r.monthlyInstallment))}`
      : fmtMoney(n(r.monthlyInstallment));
  return `خصم ${cut} شهرياً لمدة ${r.months} شهر من ${r.startDate || "—"} إلى ${r.endDate || "—"}`;
}

export { addMonths, endDateFromPlan, todayIso };
