import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
const KEY = "erp_performance_adjustments_v1";

export type PerformanceAdjustment = {
  id: string;
  employeeId: string;
  employeeName: string;
  type: "incentive" | "penalty" | "bonus" | "grant";
  mode: "daily" | "total";
  amount: number;
  date: string;
  month: string;
  note: string;
  createdAt: string;
};

function newId() {
  return `pa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadPerformanceAdjustments(): PerformanceAdjustment[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PerformanceAdjustment[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePerformanceAdjustments(rows: PerformanceAdjustment[]) {
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function addPerformanceAdjustment(
  input: Omit<PerformanceAdjustment, "id" | "createdAt">
) {
  const rows = loadPerformanceAdjustments();
  const next: PerformanceAdjustment = {
    ...input,
    id: newId(),
    createdAt: new Date().toISOString(),
  };
  savePerformanceAdjustments([next, ...rows]);
  return next;
}

export function deletePerformanceAdjustment(id: string) {
  savePerformanceAdjustments(loadPerformanceAdjustments().filter((r) => r.id !== id));
}

export function monthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export type EmployeePerformanceSummary = {
  employeeId: string;
  employeeName: string;
  incentives: number;
  bonuses: number;
  grants: number;
  penalties: number;
  net: number;
};

export function summarizeByEmployee(month: string): EmployeePerformanceSummary[] {
  const map = new Map<string, EmployeePerformanceSummary>();
  for (const row of loadPerformanceAdjustments()) {
    if (row.month !== month) continue;
    const cur = map.get(row.employeeId) ?? {
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      incentives: 0,
      bonuses: 0,
      grants: 0,
      penalties: 0,
      net: 0,
    };
    if (row.type === "penalty") cur.penalties += row.amount;
    else if (row.type === "bonus") cur.bonuses += row.amount;
    else if (row.type === "grant") cur.grants += row.amount;
    else cur.incentives += row.amount;
    cur.net = cur.incentives + cur.bonuses + cur.grants - cur.penalties;
    map.set(row.employeeId, cur);
  }
  return [...map.values()].sort((a, b) => a.employeeName.localeCompare(b.employeeName, "ar"));
}

