/**
 * Browser persistence policy for ERP keys.
 * Business datasets live in the in-memory committed cache.
 * localStorage keeps auth, preferences, drafts and pending mutations only.
 */

import { ERP_SYNC_TOMBSTONE_KEY } from "@/lib/cloudSyncMerge";
import {
  DOCUMENT_SINGLETON_KEYS,
  KV_TABLE,
  PERIOD_BAG_KEYS,
  SINGLETON_KEYS,
} from "@/lib/db/mappers";
import { AUTHORITY_EPOCH_KEY } from "@/lib/erpCommittedCache";
import { HR_DIRECT_FLAG_KEY } from "@/lib/hrDirectKeys";
import { KV_REVISION_KEY } from "@/lib/kvCas";

export { ERP_SYNC_TOMBSTONE_KEY };
export const ERP_STOCK_HOLDS_KEY = "erp_sales_stock_holds_v1";

const BROWSER_PERSIST_KEYS = new Set([
  "erp_access_jwt",
  "erp_refresh_token",
  "erp_demo_session",
  "erp_cloud_sync_meta_v1",
  "erp_cloud_sync_last_seen_v1",
  "erp_cloud_sync_last_at_v1",
  "erp_cloud_sync_outbox_v1",
  KV_REVISION_KEY,
  AUTHORITY_EPOCH_KEY,
  "erp_cloudflare_migrated_v1",
  "erp_system_data_wiped",
  "erp_demo_data_cleared",
  "erp_demo_data_enabled",
  "erp_client_ready_v2",
  "erp_low_stock_notified_v1",
  "erp_ai_learning_v1",
  "erp_hr_reset_v20261001",
  "erp_hr_reset_v20261002",
  "erp_hr_reset_push_v20261002",
  "erp_hr_reset_at_ms",
  "erp_google_payroll_reset_v20261003",
  "erp_google_payroll_reset_push_v20261003",
  "erp_google_payroll_cleared_v1",
  "erp_google_payroll_wiped_sheets_v1",
  "erp_products_reset_v20261007",
  "erp_products_reset_push_v20261007",
  "erp_login_remember_v1",
  "erp_login_remember_id_v2",
  "erp_login_remember_session_v2",
  "erp_login_remember_purged_v1",
  HR_DIRECT_FLAG_KEY,
  ERP_SYNC_TOMBSTONE_KEY,
  ERP_STOCK_HOLDS_KEY,
  "erp_accounts_schema",
  "erp_accounting_schema_version",
  "erp_serials_seed_purged_v1",
  "erp_stale_bundle_reload",
  "erp_origin_countries_v1_migrated",
]);

const PERSIST_RE =
  /(_draft|_prefs?|_preference|_view_v\d+|_layout_v\d+|density|theme|_ui_|_purged_|_migrated)/i;

export function isRelationalDomainKey(key: string): boolean {
  return Boolean(
    KV_TABLE[key] || SINGLETON_KEYS[key] || DOCUMENT_SINGLETON_KEYS[key] || PERIOD_BAG_KEYS.has(key),
  );
}

export function isBrowserPersistKey(key: string): boolean {
  if (!key) return false;
  if (isRelationalDomainKey(key)) return false;
  if (BROWSER_PERSIST_KEYS.has(key)) return true;
  if (key.startsWith("erp_ui_")) return true;
  if (PERSIST_RE.test(key)) return true;
  return false;
}

export function isBusinessDatasetKey(key: string): boolean {
  if (isRelationalDomainKey(key)) return true;
  if (!key.startsWith("erp_")) return false;
  if (isBrowserPersistKey(key)) return false;
  return true;
}

export function isEmptyDatasetValue(value?: string | null): boolean {
  if (value == null) return true;
  const text = String(value).trim();
  return text === "" || text === "[]" || text === "{}";
}
