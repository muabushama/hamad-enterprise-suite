import { readDemoSession } from "@/lib/demoAuth";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export const OPS_AUDIT_KEY = "erp_ops_audit_v1";
export const ERP_OPS_AUDIT_EVENT = "erp-ops-audit-updated";
const MAX_ROWS = 800;
const GENERIC_ACTORS = new Set(["", "system", "user", "admin", "hr", "مستخدم"]);

export type OpsAuditRow = {
  id: string;
  module: string;
  action: string;
  recordId: string;
  by: string;
  at: string;
  summary: string;
  before?: unknown;
  after?: unknown;
};

export function resolveOpsActor(explicit?: string): string {
  const trimmed = String(explicit || "").trim();
  if (trimmed && !GENERIC_ACTORS.has(trimmed.toLowerCase()) && !GENERIC_ACTORS.has(trimmed)) {
    return trimmed;
  }
  try {
    const session = readDemoSession();
    if (session?.mode === "employee" && session.employeeName?.trim()) return session.employeeName.trim();
    if (session?.mode === "hr" && session.hrStaffName?.trim()) return session.hrStaffName.trim();
    if (session?.mode === "admin") return "مدير النظام";
    const fromEmail = session?.email?.split("@")[0]?.trim();
    if (fromEmail) return fromEmail;
  } catch {
    /* sessionStorage may be unavailable in some tests */
  }
  return trimmed || "مستخدم";
}

export function loadOpsAudit(): OpsAuditRow[] {
  try {
    const raw = readBusinessRaw(OPS_AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OpsAuditRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function emitAuditChanged() {
  try {
    window.dispatchEvent(new Event(ERP_OPS_AUDIT_EVENT));
  } catch {
    /* ignore */
  }
}

function saveOpsAudit(rows: OpsAuditRow[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(OPS_AUDIT_KEY, JSON.stringify(rows.slice(0, MAX_ROWS)));
  emitAuditChanged();
}

export function logOps(input: {
  module: string;
  action: string;
  recordId: string;
  by?: string;
  summary: string;
  before?: unknown;
  after?: unknown;
}): OpsAuditRow {
  const row: OpsAuditRow = {
    id: `OA-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    module: input.module,
    action: input.action,
    recordId: String(input.recordId || ""),
    by: resolveOpsActor(input.by),
    at: new Date().toISOString(),
    summary: input.summary,
    before: input.before,
    after: input.after,
  };
  saveOpsAudit([row, ...loadOpsAudit()]);
  return row;
}
