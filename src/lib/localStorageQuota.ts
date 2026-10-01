import { periodKeyOf } from "@/lib/islamPayrollEngine";

function currentPeriodKey() {
  const now = new Date();
  return periodKeyOf(now.getFullYear(), now.getMonth());
}

const DISPOSABLE_KEYS = [
  "erp_ai_learning_v1",
  "erp_payroll_demo_bundle_v1",
  "erp_low_stock_notified_v1",
  "erp_demo_session",
];

export function isQuotaExceededError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const name = String((error as { name?: string }).name || "");
  const code = Number((error as { code?: number }).code || 0);
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || code === 22 || code === 1014;
}

function previousPeriodKey(periodKey: string) {
  const [year, month] = periodKey.split("-").map(Number);
  if (!year || !month) return periodKey;
  const date = new Date(year, month - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function keepPeriodKeys(periodKey = currentPeriodKey()) {
  return new Set([periodKey, previousPeriodKey(periodKey)]);
}

function compactExtra(extra?: Record<string, string>) {
  if (!extra) return undefined;
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(extra)) {
    if (!value) continue;
    if (key.startsWith("__f_") || key.startsWith("__v_") || !key.startsWith("__")) next[key] = value;
  }
  return Object.keys(next).length ? next : undefined;
}

export function compactPayrollRunsValue(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as Record<string, { periodKey?: string; audit?: unknown[]; rows?: Array<{ extra?: Record<string, string> }>; settingsSnapshot?: unknown }>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return raw;
    const keys = Object.keys(parsed).sort().reverse();
    const keepFull = new Set(keys.slice(0, 6));
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (!keepFull.has(key) && keys.indexOf(key) >= 12) continue;
      const run = parsed[key];
      if (!run || typeof run !== "object") continue;
      const rows = Array.isArray(run.rows)
        ? run.rows.map((row) => (row && typeof row === "object" ? { ...row, extra: compactExtra(row.extra) } : row))
        : [];
      out[key] = {
        ...run,
        audit: Array.isArray(run.audit) ? run.audit.slice(0, 12) : [],
        settingsSnapshot: keepFull.has(key) ? run.settingsSnapshot : undefined,
        rows,
      };
    }
    return JSON.stringify(out);
  } catch {
    return raw;
  }
}

type GoogleRunLike = {
  rows?: Array<Record<string, unknown>>;
  lastSyncedRows?: Array<Record<string, unknown>>;
};

function compactGoogleRows(rows: unknown, keepFormulas: boolean) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (!row || typeof row !== "object") return row;
    const item = row as Record<string, unknown> & { extra?: Record<string, string> };
    const next: Record<string, unknown> = { ...item, extra: compactExtra(item.extra) };
    if (!keepFormulas) {
      delete next.formulas;
      delete next.computed;
    }
    return next;
  });
}

/** دفعات Google كانت بتكبر بلا حدود وتملأ التخزين، فالكتابة كلها بتتجاهل بصمت */
export function compactGooglePayrollRunsValue(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as Record<string, GoogleRunLike>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return raw;
    const keys = Object.keys(parsed).sort().reverse();
    const out: Record<string, unknown> = {};
    keys.forEach((key, index) => {
      if (index >= 12) return;
      const run = parsed[key];
      if (!run || typeof run !== "object") return;
      const fresh = index < 3;
      out[key] = {
        ...run,
        rows: compactGoogleRows(run.rows, fresh),
        lastSyncedRows: fresh ? compactGoogleRows(run.lastSyncedRows, true) : undefined,
      };
    });
    return JSON.stringify(out);
  } catch {
    return raw;
  }
}

export function compactLiveSnapshotsValue(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const keep = keepPeriodKeys();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && (parsed as { v?: number }).v === 2) {
      const items = Array.isArray((parsed as { items?: unknown[] }).items) ? (parsed as { items: Array<{ employeeId: string; periodKey: string; aliases?: string[]; row: unknown; updatedAtMs?: number }> }).items : [];
      const byKey = new Map<string, (typeof items)[number]>();
      for (const item of items) {
        if (!item?.employeeId || !keep.has(item.periodKey)) continue;
        byKey.set(`${item.periodKey}:${item.employeeId}`, item);
      }
      return JSON.stringify({ v: 2, items: [...byKey.values()] });
    }
    if (!Array.isArray(parsed)) return JSON.stringify({ v: 2, items: [] });
    const byKey = new Map<string, { employeeId: string; periodKey: string; aliases: string[]; updatedAtMs: number; row: unknown }>();
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const row = item as { employeeId?: string; id?: string; periodKey?: string; updatedAtMs?: number; row?: unknown };
      const employeeId = String(row.employeeId || row.id || "");
      const periodKey = String(row.periodKey || "");
      if (!employeeId || !periodKey || !keep.has(periodKey) || !row.row) continue;
      const key = `${periodKey}:${employeeId}`;
      const existing = byKey.get(key);
      const aliases = new Set(existing?.aliases || []);
      if (row.id) aliases.add(String(row.id));
      aliases.add(employeeId);
      byKey.set(key, {
        employeeId,
        periodKey,
        aliases: [...aliases],
        updatedAtMs: Number(row.updatedAtMs || Date.now()),
        row: row.row,
      });
    }
    return JSON.stringify({ v: 2, items: [...byKey.values()] });
  } catch {
    return raw;
  }
}

export function compactStorageValue(key: string, value: string): string {
  if (key === "erp_payroll_runs_v1") return compactPayrollRunsValue(value);
  if (key === "erp_payroll_live_employees_v1") return compactLiveSnapshotsValue(value);
  if (key === "erp_google_payroll_v1") return compactGooglePayrollRunsValue(value);
  if (key === "erp_google_payroll_audit_v1") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? JSON.stringify(parsed.slice(0, 40)) : value;
    } catch {
      return value;
    }
  }
  if (key === "erp_google_payroll_snapshots_v1") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? JSON.stringify(parsed.slice(0, 3)) : value;
    } catch {
      return value;
    }
  }
  if (key === "erp_google_payroll_live_v1") {
    try {
      const parsed = JSON.parse(value) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return value;
      const keep = keepPeriodKeys();
      const out: Record<string, unknown> = {};
      for (const [itemKey, item] of Object.entries(parsed)) {
        if (keep.has(itemKey.slice(0, 7))) out[itemKey] = item;
      }
      return JSON.stringify(out);
    } catch {
      return value;
    }
  }
  return value;
}

let reclaiming = false;

export function reclaimLocalStorageSpace(removeItem = (key: string) => localStorage.removeItem(key), setItem?: (key: string, value: string) => void) {
  if (reclaiming) return;
  reclaiming = true;
  try {
    reclaimLocalStorageSpaceInner(removeItem, setItem);
  } finally {
    reclaiming = false;
  }
}

function reclaimLocalStorageSpaceInner(removeItem: (key: string) => void, setItem?: (key: string, value: string) => void) {
  for (const key of DISPOSABLE_KEYS) {
    try {
      removeItem(key);
    } catch {
      /* ignore */
    }
  }
  const compactKeys = ["erp_payroll_runs_v1", "erp_payroll_live_employees_v1", "erp_google_payroll_v1", "erp_google_payroll_audit_v1", "erp_google_payroll_snapshots_v1", "erp_google_payroll_live_v1"];
  for (const key of compactKeys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const next = compactStorageValue(key, raw);
      if (next !== raw && setItem) setItem(key, next);
      else if (next !== raw) localStorage.setItem(key, next);
    } catch {
      try {
        if (key === "erp_payroll_live_employees_v1" || key === "erp_google_payroll_audit_v1" || key === "erp_google_payroll_snapshots_v1") {
          removeItem(key);
        }
      } catch {
        /* ignore */
      }
    }
  }
}

let quotaWarnAt = 0;

export function warnQuotaOnce(key: string, error: unknown) {
  if (Date.now() - quotaWarnAt < 4000) return;
  quotaWarnAt = Date.now();
  console.warn("[storage] quota exceeded", key, error);
}
