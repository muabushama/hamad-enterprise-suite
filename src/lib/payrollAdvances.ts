import { markSystemDataActive } from "@/lib/systemDataBackup";
import {
  loadEmployeeDebts,
  saveEmployeeDebts,
  type EmployeeDebt,
} from "@/lib/payrollIslamStorage";
import { fmtMoney, n } from "@/lib/islamPayrollEngine";

const KEY = "erp_payroll_advance_requests_v1";

export type AdvanceRequestStatus = "pending" | "approved" | "rejected";

export type AdvanceRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: string;
  requestDate: string;
  reason: string;
  status: AdvanceRequestStatus;
  monthlyInstallment: string;
  startDate: string;
  endDate: string;
  decidedBy?: string;
  decidedAt?: string;
  debtId?: string;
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

export function loadAdvanceRequests(): AdvanceRequest[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as AdvanceRequest[];
    return Array.isArray(p) ? p : [];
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
  monthlyInstallment?: string;
}): AdvanceRequest {
  const amount = String(n(input.amount) || 0);
  const installment = String(n(input.monthlyInstallment) || (n(amount) > 0 ? amount : 0));
  const start = todayIso();
  const months = installment && n(installment) > 0 ? Math.max(1, Math.ceil(n(amount) / n(installment))) : 1;
  const row: AdvanceRequest = {
    id: `ADV-${Date.now().toString(36)}`,
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    amount,
    requestDate: start,
    reason: (input.reason || "").trim(),
    status: "pending",
    monthlyInstallment: installment,
    startDate: start,
    endDate: addMonths(start, months),
  };
  saveAdvanceRequests([row, ...loadAdvanceRequests()]);
  return row;
}

export function decideAdvanceRequest(
  id: string,
  status: "approved" | "rejected",
  by: string,
  patch?: Partial<Pick<AdvanceRequest, "monthlyInstallment" | "startDate" | "endDate">>,
): AdvanceRequest | null {
  const rows = loadAdvanceRequests();
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const current = rows[idx];
  if (current.status !== "pending") return current;
  const next: AdvanceRequest = {
    ...current,
    ...patch,
    status,
    decidedBy: by,
    decidedAt: new Date().toISOString(),
  };
  if (status === "approved") {
    const debt: EmployeeDebt = {
      id: `DB-${next.id}`,
      employeeId: next.employeeId,
      employeeName: next.employeeName,
      total: next.amount,
      paid: "0",
      monthlyInstallment: next.monthlyInstallment || next.amount,
      remaining: fmtMoney(n(next.amount)),
      startDate: next.startDate || todayIso(),
      endDate: next.endDate || "",
      notes: next.reason ? `سلفة: ${next.reason}` : "سلفة معتمدة من طلب الموظف",
    };
    saveEmployeeDebts([debt, ...loadEmployeeDebts()]);
    next.debtId = debt.id;
  }
  rows[idx] = next;
  saveAdvanceRequests(rows);
  return next;
}

export function advanceStatusLabel(status: AdvanceRequestStatus) {
  if (status === "approved") return "معتمدة";
  if (status === "rejected") return "مرفوضة";
  return "قيد المراجعة";
}
