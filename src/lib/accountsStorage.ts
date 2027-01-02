import type { Account } from "@/lib/accounts";
import { chartOfAccountsSeed, sectionStatement } from "@/lib/chartOfAccounts";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_accounts_v3";
const VERSION_KEY = "erp_accounts_schema";
const SCHEMA = "numeric-v7";
const LEGACY_DEFAULT_OPENINGS: Record<string, number> = {
  "112": 28586839.87,
  "21": 28586839.87,
  "1461": 2000000,
  "23": 2000000,
};

/** استكمال الحقول الجديدة على حسابات محفوظة بنسخة أقدم */
function migrateAccount(a: Account): Account {
  const legacyOpening = LEGACY_DEFAULT_OPENINGS[a.code];
  return {
    ...a,
    statement: a.statement ?? sectionStatement[a.mainSection] ?? "financial_position",
    isLocked: a.isLocked ?? false,
    isHidden: a.isHidden ?? false,
    openingBalance: legacyOpening !== undefined && Math.abs((a.openingBalance || 0) - legacyOpening) < 0.001
      ? 0
      : a.openingBalance ?? 0,
  };
}

function mergeWithCurrentChart(saved: Account[]): Account[] {
  const migrated = saved.map(migrateAccount);
  const byCode = new Map(migrated.map((a) => [a.code, a]));
  for (const seed of chartOfAccountsSeed) {
    const existing = byCode.get(seed.code);
    if (!existing) {
      byCode.set(seed.code, seed);
      continue;
    }
    if (seed.systemRole && existing.systemRole !== seed.systemRole) {
      byCode.set(seed.code, {
        ...existing,
        systemRole: seed.systemRole,
        isSystemAccount: true,
      });
    }
  }
  return Array.from(byCode.values()).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

/** تحميل الشجرة الثابتة مع دمج أي حسابات نظام جديدة دون مسح تعديلات المستخدم */
export function loadAccounts(): Account[] {
  const schema = localStorage.getItem(VERSION_KEY);
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      saveAccounts(chartOfAccountsSeed);
      return chartOfAccountsSeed;
    }
    const parsed = JSON.parse(raw) as Account[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      saveAccounts(chartOfAccountsSeed);
      return chartOfAccountsSeed;
    }
    if (parsed.some((a) => a.code.includes("."))) {
      saveAccounts(chartOfAccountsSeed);
      return chartOfAccountsSeed;
    }
    const merged = mergeWithCurrentChart(parsed);
    if (schema !== SCHEMA || merged.length !== parsed.length || JSON.stringify(merged) !== JSON.stringify(parsed)) {
      saveAccounts(merged);
    }
    return merged;
  } catch {
    saveAccounts(chartOfAccountsSeed);
    return chartOfAccountsSeed;
  }
}

export function saveAccounts(accounts: Account[]) {
  void writeBusinessRaw(KEY, JSON.stringify(accounts));
  localStorage.setItem(VERSION_KEY, SCHEMA);
}

export function resetAccountsToSeed(): Account[] {
  saveAccounts(chartOfAccountsSeed);
  return chartOfAccountsSeed;
}
