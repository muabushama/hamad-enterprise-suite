import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
const KEY = "erp_accounting_audit_v1";

export type AccountingAuditRow = {
  id: string;
  entity: "journal_entry" | "account";
  entityId: string;
  action: "create" | "update" | "delete" | "review" | "approve" | "post" | "close_period";
  by: string;
  at: string;
  before?: unknown;
  after?: unknown;
};

export function loadAccountingAudit(): AccountingAuditRow[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AccountingAuditRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addAccountingAudit(row: Omit<AccountingAuditRow, "id" | "at">) {
  const current = loadAccountingAudit();
  const newRow: AccountingAuditRow = {
    ...row,
    id: `AA-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
  };
  void writeBusinessRaw(KEY, JSON.stringify([newRow, ...current]));
  return newRow;
}

