export type PayrollRowSource = "system" | "google_sheet" | "xlsx";

export type PayrollVersionedRow = {
  id?: string;
  code?: string;
  employeeId?: string;
  payrollRowId?: string;
  rowVersion?: number;
  updatedAtMs?: number;
  updatedBy?: string;
  source?: PayrollRowSource;
};

const VERSION_KEYS = new Set(["rowVersion", "updatedAtMs", "updatedBy", "source"]);

export function payrollRowVersion(row?: PayrollVersionedRow | null): number {
  const value = Number(row?.rowVersion || 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function payrollRowUpdatedAt(row?: PayrollVersionedRow | null): number {
  const value = Number(row?.updatedAtMs || 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function isIncomingPayrollRowStale(
  current?: PayrollVersionedRow | null,
  incoming?: PayrollVersionedRow | null,
): boolean {
  if (!current || !incoming) return false;
  const incomingVersion = payrollRowVersion(incoming);
  const currentVersion = payrollRowVersion(current);
  if (incomingVersion && currentVersion && incomingVersion < currentVersion) return true;
  if (incomingVersion && currentVersion && incomingVersion > currentVersion) return false;
  const incomingAt = payrollRowUpdatedAt(incoming);
  const currentAt = payrollRowUpdatedAt(current);
  return Boolean(incomingAt && currentAt && incomingAt < currentAt);
}

export function bumpPayrollRowVersion<T extends PayrollVersionedRow>(
  row: T,
  source: PayrollRowSource,
  by?: string,
): T {
  const now = Date.now();
  return {
    ...row,
    rowVersion: payrollRowVersion(row) + 1,
    updatedAtMs: now,
    updatedBy: by || row.updatedBy,
    source,
  };
}

export function payrollRowContentKey(row: Record<string, unknown>): string {
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (VERSION_KEYS.has(key)) continue;
    rest[key] = value;
  }
  return JSON.stringify(rest);
}

export function samePayrollVersionIdentity(a: PayrollVersionedRow, b: PayrollVersionedRow): boolean {
  if (a.id && b.id && a.id === b.id) return true;
  if (a.employeeId && b.employeeId && a.employeeId === b.employeeId) return true;
  if (a.payrollRowId && b.payrollRowId && a.payrollRowId === b.payrollRowId) return true;
  const left = String(a.code || "").trim();
  const right = String(b.code || "").trim();
  return Boolean(left && right && left === right);
}

export function stampChangedPayrollRows<T extends PayrollVersionedRow & Record<string, unknown>>(
  previous: T[],
  next: T[],
  source: PayrollRowSource,
  by?: string,
): T[] {
  return next.map((row) => {
    const prev = previous.find((item) => samePayrollVersionIdentity(item, row));
    if (prev && payrollRowContentKey(prev) === payrollRowContentKey(row)) {
      return {
        ...row,
        rowVersion: prev.rowVersion,
        updatedAtMs: prev.updatedAtMs,
        updatedBy: prev.updatedBy,
        source: prev.source,
      };
    }
    return bumpPayrollRowVersion({ ...row, rowVersion: payrollRowVersion(prev || row) }, source, by);
  });
}

export function stampRowsAuthoritative<T extends PayrollVersionedRow>(
  previous: T[],
  incoming: T[],
  source: PayrollRowSource,
  by?: string,
): T[] {
  const now = Date.now();
  return incoming.map((row) => {
    const prev = previous.find((item) => samePayrollVersionIdentity(item, row));
    return {
      ...row,
      rowVersion: Math.max(payrollRowVersion(prev), payrollRowVersion(row)) + 1,
      updatedAtMs: now,
      updatedBy: by || row.updatedBy,
      source,
    };
  });
}
