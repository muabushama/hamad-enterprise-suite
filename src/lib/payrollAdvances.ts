import { markSystemDataActive } from "@/lib/systemDataBackup";
import {
  employeeSalaryAmount,
  loadEmployeeDebts,
  saveEmployeeDebts,
  type EmployeeDebt,
} from "@/lib/payrollIslamStorage";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";
import { logOps, resolveOpsActor } from "@/lib/opsAudit";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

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
    const raw = readBusinessRaw(KEY);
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
  void writeBusinessRaw(KEY, JSON.stringify(rows));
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
  months?: number;
  monthlyInstallment?: string;
  startDate?: string;
  endDate?: string;
  deductFromSalary?: boolean;
  deductMode?: AdvanceDeductMode;
  percentOfSalary?: string;
  by?: string;
}): AdvanceRequest {
  const amount = String(n(input.amount) || 0);
  const start = input.startDate || todayIso();
  const months = Math.max(1, Math.floor(Number(input.months) || 1));
  const row: AdvanceRequest = {
    id: `ADV-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    amount,
    requestDate: todayIso(),
    reason: (input.reason || "").trim(),
    status: "pending",
    months,
    monthlyInstallment: input.monthlyInstallment || "0",
    startDate: start,
    endDate: input.endDate || "",
    deductFromSalary: input.deductFromSalary !== false,
    deductMode: input.deductMode === "percent" ? "percent" : "amount",
    percentOfSalary: input.percentOfSalary || "",
  };
  saveAdvanceRequests([row, ...loadAdvanceRequests()]);
  const actor = resolveOpsActor(input.by || input.employeeName);
  logOps({
    module: "السلف",
    action: "إضافة",
    recordId: row.id,
    by: actor,
    summary: `طلب سلفة ${row.employeeName} ${fmtMoney(n(row.amount))}${row.reason ? ` — ${row.reason}` : ""}`,
    after: row,
  });
  return row;
}

export function employeeDebtSummary(employeeId: string) {
  const debts = loadEmployeeDebts().filter((d) => d.employeeId === employeeId);
  const total = debts.reduce((s, d) => s + n(d.total), 0);
  const paid = debts.reduce((s, d) => s + n(d.paid), 0);
  const remaining = debts.reduce((s, d) => s + Math.max(0, n(d.total) - n(d.paid)), 0);
  return { total, paid, remaining, deducted: paid, count: debts.length };
}

export type AdvanceArchiveGroup = {
  employeeId: string;
  employeeName: string;
  advances: AdvanceRequest[];
  total: number;
  paid: number;
  remaining: number;
  deducted: number;
  count: number;
};

export function groupedAdvanceArchive(kind: "collecting" | "collected"): AdvanceArchiveGroup[] {
  const rows = kind === "collecting" ? advancesUnderCollection() : advancesCollected();
  const byEmp = new Map<string, AdvanceRequest[]>();
  for (const row of rows) {
    const list = byEmp.get(row.employeeId) || [];
    list.push(row);
    byEmp.set(row.employeeId, list);
  }
  return [...byEmp.entries()].map(([employeeId, advances]) => ({
    employeeId,
    employeeName: advances[0]?.employeeName || "",
    advances,
    ...employeeDebtSummary(employeeId),
  }));
}

function debtRemaining(debtId?: string, employeeId?: string) {
  const debts = loadEmployeeDebts();
  const debt = debtId
    ? debts.find((d) => d.id === debtId)
    : debts.find((d) => d.employeeId === employeeId);
  if (!debt) return 0;
  return Math.max(0, n(debt.total) - n(debt.paid));
}

export function advancesUnderCollection(): AdvanceRequest[] {
  return loadAdvanceRequests().filter(
    (r) => r.status === "approved" && debtRemaining(r.debtId, r.employeeId) > 0,
  );
}

export function advancesCollected(): AdvanceRequest[] {
  return loadAdvanceRequests().filter(
    (r) => r.status === "approved" && debtRemaining(r.debtId, r.employeeId) <= 0,
  );
}

export function recordAdvanceCashPayment(id: string, amount: number, by: string): AdvanceRequest | null {
  const rows = loadAdvanceRequests();
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const current = rows[idx];
  if (current.status !== "approved") return current;
  const pay = Math.max(0, amount);
  if (pay <= 0) return current;
  const debts = loadEmployeeDebts();
  const debtId = current.debtId || `DB-${current.id}`;
  const previousPaid = debts.find((d) => d.id === debtId)?.paid || "0";
  const nextDebts = debts.map((d) => {
    if (d.id !== debtId && !(d.employeeId === current.employeeId && d.id === debtId)) return d;
    const paid = n(d.paid) + pay;
    return { ...d, paid: fmtMoney(paid), remaining: fmtMoney(Math.max(0, n(d.total) - paid)) };
  });
  if (!nextDebts.some((d) => d.id === debtId)) {
    nextDebts.unshift({
      id: debtId,
      employeeId: current.employeeId,
      employeeName: current.employeeName,
      total: current.amount,
      paid: fmtMoney(pay),
      monthlyInstallment: current.monthlyInstallment,
      remaining: fmtMoney(Math.max(0, n(current.amount) - pay)),
      startDate: current.startDate,
      endDate: current.endDate,
      notes: `تحصيل نقدي بواسطة ${by}`,
      settledPeriods: [],
      deductFromSalary: current.deductFromSalary,
      deductMode: current.deductMode,
      percentOfSalary: current.percentOfSalary,
      salaryBase: current.salaryBase,
    });
  }
  saveEmployeeDebts(nextDebts);
  const updated = nextDebts.find((d) => d.id === debtId);
  logOps({
    module: "السلف",
    action: "تحصيل",
    recordId: current.id,
    by: resolveOpsActor(by),
    summary: `تحصيل نقدي ${fmtMoney(pay)} من سلفة ${current.employeeName} — متبقي ${updated?.remaining || "0"}`,
    before: { paid: previousPaid },
    after: { paid: updated?.paid, remaining: updated?.remaining },
  });
  return current;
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

  const actor = resolveOpsActor(by);
  if (status === "rejected") {
    const next: AdvanceRequest = {
      ...current,
      status: "rejected",
      decidedBy: actor,
      decidedAt: new Date().toISOString(),
    };
    rows[idx] = next;
    saveAdvanceRequests(rows);
    logOps({
      module: "السلف",
      action: "رفض",
      recordId: current.id,
      by: actor,
      summary: `رفض سلفة ${current.employeeName} ${fmtMoney(n(current.amount))}`,
      before: current,
      after: next,
    });
    return next;
  }

  const next = persistApproved(current, actor, plan);
  rows[idx] = next;
  saveAdvanceRequests(rows);
  logOps({
    module: "السلف",
    action: "اعتماد",
    recordId: current.id,
    by: actor,
    summary: `اعتماد سلفة ${current.employeeName} ${fmtMoney(n(current.amount))} — ${advancePlanSummary(next)}`,
    before: current,
    after: next,
  });
  return next;
}

/** الأدمن يقدر يعدل بعد الاعتماد عبر allowApproved */
export function updateAdvancePlan(
  id: string,
  by: string,
  plan: Partial<AdvanceApprovalPlan>,
  opts?: { allowApproved?: boolean },
): AdvanceRequest | null {
  const rows = loadAdvanceRequests();
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const current = rows[idx];
  const actor = resolveOpsActor(by);
  if (current.status === "approved" && !opts?.allowApproved) {
    logOps({
      module: "السلف",
      action: "تعديل",
      recordId: current.id,
      by: actor,
      summary: `محاولة تعديل خطة سلفة معتمدة لـ ${current.employeeName} — الطلب مقفول`,
      before: current,
    });
    return current;
  }
  if (current.status !== "pending" && !(current.status === "approved" && opts?.allowApproved)) return current;
  const next =
    current.status === "approved"
      ? persistApproved(current, actor, plan)
      : (() => {
          const salary = employeeSalaryAmount(current.employeeId, current.employeeName);
          const resolved = resolveAdvancePlan(n(current.amount), salary, plan || {}, current);
          return {
            ...current,
            months: resolved.months,
            monthlyInstallment: resolved.monthlyInstallment,
            startDate: resolved.startDate,
            endDate: resolved.endDate,
            deductFromSalary: resolved.deductFromSalary,
            deductMode: resolved.deductMode,
            percentOfSalary: resolved.percentOfSalary,
            salaryBase: resolved.salaryBase,
            decidedBy: actor || current.decidedBy,
          };
        })();
  rows[idx] = next;
  saveAdvanceRequests(rows);
  logOps({
    module: "السلف",
    action: "تعديل",
    recordId: current.id,
    by: actor,
    summary: `تعديل خطة سلفة ${current.employeeName} — ${advancePlanSummary(next)}`,
    before: current,
    after: next,
  });
  return next;
}

export function deleteAdvanceRequest(id: string, by: string): boolean {
  const rows = loadAdvanceRequests();
  const current = rows.find((r) => r.id === id);
  if (!current) return false;
  saveAdvanceRequests(rows.filter((r) => r.id !== id));
  if (current.debtId) {
    saveEmployeeDebts(loadEmployeeDebts().filter((d) => d.id !== current.debtId));
  }
  logOps({
    module: "السلف",
    action: "حذف",
    recordId: current.id,
    by: resolveOpsActor(by),
    summary: `حذف سلفة ${current.employeeName} ${fmtMoney(n(current.amount))}`,
    before: current,
  });
  return true;
}

export function archiveAdvance(id: string, by: string, target: "collecting" | "collected"): AdvanceRequest | null {
  const rows = loadAdvanceRequests();
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const current = rows[idx];
  const actor = resolveOpsActor(by);
  const approved = current.status === "approved" ? current : persistApproved(current, actor);
  rows[idx] = approved;
  saveAdvanceRequests(rows);
  if (target === "collected") {
    const remain = debtRemaining(approved.debtId, approved.employeeId);
    if (remain > 0) recordAdvanceCashPayment(approved.id, remain, actor);
  }
  logOps({
    module: "السلف",
    action: "تعديل",
    recordId: approved.id,
    by: actor,
    summary: target === "collected" ? `نقل سلفة ${approved.employeeName} إلى أرشيف تم التحصيل` : `نقل سلفة ${approved.employeeName} إلى أرشيف تحت التحصيل`,
    after: approved,
  });
  return loadAdvanceRequests().find((r) => r.id === id) || approved;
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
