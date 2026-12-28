/** One-time client migration: bypass poisoned LWW cursor for HR reads. */
export const HR_DIRECT_FLAG_KEY = "erp_hr_direct_read_v20261006";

/** Server KV keys that HR pages fetch directly (never via last_seen). */
export const HR_DIRECT_KEYS = [
  "erp_employees_v1",
  "erp_attendance_v2",
  "erp_attendance_presence_v1",
  "erp_hr_work_locations_v1",
  "erp_hr_shifts_v1",
  "erp_google_payroll_v1",
  "erp_google_payroll_live_v1",
  "erp_google_payroll_snapshots_v1",
  "erp_payroll_v1",
  "erp_payroll_runs_v1",
  "erp_payroll_live_employees_v1",
  "erp_hr_purged_employee_ids_v1",
] as const;

export const HR_DIRECT_KEY_SET = new Set<string>(HR_DIRECT_KEYS);

export function isHrDirectReadKey(key: string): boolean {
  return HR_DIRECT_KEY_SET.has(key);
}
