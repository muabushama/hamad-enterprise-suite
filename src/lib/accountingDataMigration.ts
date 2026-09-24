import { loadAccounts, resetAccountsToSeed } from "@/lib/accountsStorage";
import { loadAccountingGovernance, resetAccountingGovernanceToDefaults, saveAccountingGovernance } from "@/lib/accountingGovernance";
import { resetJournalEntriesToSeed } from "@/lib/journalEntries";
import { syncOperationMapFromChart } from "@/lib/accountingOperations";
import { isSystemDataWiped } from "@/lib/systemDataBackup";

/** إصدار مخطط الحسابات الرقمي (قائمتان: مركز مالي + دخل، بدون افتتاحيات افتراضية) */
export const ACCOUNTING_SCHEMA_VERSION = "numeric-v7";

const VERSION_KEY = "erp_accounting_schema_version";

const LEGACY_STORAGE_KEYS = [
  "erp_accounts_v1",
  "erp_accounts_v2",
  "erp_journal_entries_v1",
  "erp_journal_entries_v2",
  "erp_accounting_governance_v1",
];

/**
 * يُشغَّل عند بدء التطبيق: يفرض الشجرة الجديدة والقيود والحوكمة
 * ويمسح مفاتيح التخزين القديمة (أكواد بنقاط مثل 1.1.1).
 */
export function runAccountingDataMigration(): void {
  if (isSystemDataWiped()) return;
  const stored = localStorage.getItem(VERSION_KEY);
  if (stored === ACCOUNTING_SCHEMA_VERSION) return;
  if (stored === "numeric-v6") {
    loadAccounts();
    const current = loadAccountingGovernance();
    const map = { ...current.operationMap };
    if (!map.payrollLiability || map.payrollLiability === "322") map.payrollLiability = "3231";
    saveAccountingGovernance({
      ...current,
      operationMap: syncOperationMapFromChart(map),
    });
    localStorage.setItem(VERSION_KEY, ACCOUNTING_SCHEMA_VERSION);
    return;
  }
  LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  loadAccounts();
  const defaults = resetAccountingGovernanceToDefaults();
  saveAccountingGovernance({
    ...defaults,
    operationMap: syncOperationMapFromChart(defaults.operationMap),
  });
  localStorage.setItem(VERSION_KEY, ACCOUNTING_SCHEMA_VERSION);
}

/** إعادة ضبط كاملة للحسابات والقيود وربط العمليات */
export function resetAllAccountingData(): void {
  LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  resetAccountsToSeed();
  const defaults = resetAccountingGovernanceToDefaults();
  const synced = {
    ...defaults,
    operationMap: syncOperationMapFromChart(defaults.operationMap),
  };
  saveAccountingGovernance(synced);
  resetJournalEntriesToSeed();
}

export function getAccountingSchemaVersion(): string | null {
  return localStorage.getItem(VERSION_KEY);
}
