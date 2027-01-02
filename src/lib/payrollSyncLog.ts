import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
export const PAYROLL_SYNC_LOG_KEY = "erp_payroll_sync_log_v1";
export const ERP_PAYROLL_SYNC_LOG_EVENT = "erp-payroll-sync-log";
const MAX_ENTRIES = 40;

export type PayrollSyncLogEntry = {
  at: string;
  periodKey: string;
  employeeId?: string;
  source: "system" | "google_sheet" | "xlsx";
  action: "pull" | "push" | "reject" | "xlsx_import";
  oldVersion?: number;
  newVersion?: number;
  rejected?: boolean;
  detail?: string;
};

export function loadPayrollSyncLog(): PayrollSyncLogEntry[] {
  try {
    const raw = readBusinessRaw(PAYROLL_SYNC_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PayrollSyncLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function latestPayrollSyncLog(periodKey?: string): PayrollSyncLogEntry | undefined {
  const rows = loadPayrollSyncLog();
  if (!periodKey) return rows[0];
  return rows.find((row) => row.periodKey === periodKey);
}

export function appendPayrollSyncLog(entry: PayrollSyncLogEntry) {
  if (typeof localStorage === "undefined") return;
  const next = [entry, ...loadPayrollSyncLog()].slice(0, MAX_ENTRIES);
  try {
    void writeBusinessRaw(PAYROLL_SYNC_LOG_KEY, JSON.stringify(next));
  } catch {
    try {
      void writeBusinessRaw(PAYROLL_SYNC_LOG_KEY, JSON.stringify(next.slice(0, 40)));
    } catch {
      /* ignore */
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ERP_PAYROLL_SYNC_LOG_EVENT));
  }
}
