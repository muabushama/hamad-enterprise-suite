const KEY = "erp_session_identity";

export function writeSessionIdentity(employeeId: string | null | undefined) {
  try {
    if (!employeeId) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, employeeId);
  } catch {
    /* ignore */
  }
}

export function readSessionIdentity(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function portalTasksForSession<T extends { assigneeId: string; assigneeIds?: string[] }>(
  rows: T[],
  sessionEmployeeId: string | null | undefined,
): T[] {
  if (!sessionEmployeeId) return [];
  return rows.filter((row) =>
    row.assigneeIds?.length ? row.assigneeIds.includes(sessionEmployeeId) : row.assigneeId === sessionEmployeeId,
  );
}
