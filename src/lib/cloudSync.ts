import { getErpAccessToken, supabaseKv } from "@/integrations/supabase/client";
import { cloudHoldsPayload, mergeStockHoldsPreferLocalCart } from "@/lib/salesHoldStorage";
import { durableDelete, durableSet, restoreDurableBackup } from "@/lib/durableLocalBackup";
import {
  AUTHORITY_EPOCH,
  AUTHORITY_EPOCH_KEY,
  clearCommittedCache,
  dedupeCommittedFetch,
  dropCommitted,
  peekCommitted,
  putCommitted,
} from "@/lib/erpCommittedCache";
import { isBrowserPersistKey, isBusinessDatasetKey, isEmptyDatasetValue } from "@/lib/erpStorage";
import { isKvWriteFrozenError, kvWritesFrozen, probeKvWriteFreeze, setKvWritesFrozen } from "@/lib/kvWriteFreeze";
import { cancelPendingBusinessWrites } from "@/lib/db/write";
import { workspaceFromJwt } from "@/lib/db/workspace";
import {
  KV_REVISION_KEY,
  getKvRevision,
  isKvCasUnavailableError,
  rebaseCommittedValue,
  rememberKvRevision,
  shouldUseLegacyKvWrite,
  type KvCasResponse,
} from "@/lib/kvCas";
import { ERP_CLOUD_ORIGIN, ERP_SYNC_API_URL } from "@/lib/cloudEndpoints";
import { HR_DIRECT_FLAG_KEY } from "@/lib/hrDirectKeys";
import { EMPTY_ARRAY_KEYS, isPreservedWipeKey, listHrWipeKeys, HR_RESET_PUSH_KEY, GOOGLE_PAYROLL_RESET_PUSH_KEY, GOOGLE_PAYROLL_WIPE_KEYS, PRODUCT_WIPE_KEYS, PRODUCTS_RESET_PUSH_KEY, SYSTEM_DATA_WIPED_KEY } from "@/lib/systemDataBackup";
import {
  compactStorageValue,
  isQuotaExceededError,
  recallAttendanceFull,
  reclaimLocalStorageSpace,
  warnQuotaOnce,
} from "@/lib/localStorageQuota";
import { ERP_EMPLOYEES_CHANGED_EVENT, purgeDefaultSeedEmployeesFromStorage, sanitizeEmployeesStorageValue } from "@/lib/employeesStorage";
import { mergeCatalogById, purgeDefaultSeedCatalogFromStorage, sanitizeCatalogStorageValue, type CatalogProduct } from "@/lib/productCatalogStorage";
import { applyMandatoryProductsReset } from "@/lib/productsReset";
import { LOGIN_REMEMBER_KEY, markRememberedLoginCloudWiped, purgeRememberedLogin, rememberedLoginNeedsCloudWipe } from "@/lib/loginRemember";
import { isTemnaMobileApp, shouldSyncKeyOnMobile } from "@/lib/mobileAppShell";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
import {
  ERP_SYNC_TOMBSTONE_KEY,
  applyTombstonesToValue,
  attendanceValueHasRequired,
  coerceSyncValue,
  ensureRecordIdsInValue,
  isAbsentSyncValue,
  isCloudWipeSentinel,
  mergeSyncValues,
  normalizeAttendanceValue,
  syncValueRecordIds,
  mergeTombstoneMaps,
  parseTombstoneMap,
  prepareStoredArrayValue,
  stringifyTombstoneMap,
  type TombstoneMap,
} from "@/lib/cloudSyncMerge";

const WORKSPACE_ID = import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
const META_KEY = "erp_cloud_sync_meta_v1";
const LAST_SEEN_KEY = "erp_cloud_sync_last_seen_v1";
const OUTBOX_KEY = "erp_cloud_sync_outbox_v1";
const CLOUDFLARE_MIGRATED_KEY = "erp_cloudflare_migrated_v1";
const SYNC_EVENT = "erp-cloud-data-updated";
const STOCK_UPDATED_EVENT = "erp-stock-updated";
const STOCK_SYNC_KEYS = new Set([
  "erp_stock_movements_v1",
  "erp_inventory_v1",
  "erp_product_catalog_v1",
  "erp_sales_invoice_rows_v1",
  "erp_pos_invoice_rows_v1",
]);
const LIVE_STOCK_UNION_KEYS = new Set(["erp_stock_movements_v1", "erp_inventory_v1"]);
const URGENT_STOCK_PUSH_KEYS = LIVE_STOCK_UNION_KEYS;
const STOCK_FETCH_KEYS = ["erp_stock_movements_v1", "erp_inventory_v1"];
const POLL_MS = 60_000;
const POLL_MS_WHEN_SOCKET = 60_000;
const POLL_MS_MOBILE = 75_000;
const POLL_MS_MOBILE_WHEN_SOCKET = 180_000;
const POS_STOCK_FALLBACK_MS = 12_000;
const REALTIME_BATCH_MS = 200;
const REALTIME_DEDUP_MS = 4_000;
const FULL_RECONCILE_MS = 180_000;
const FULL_RECONCILE_MS_MOBILE = 600_000;
const PUSH_DEBOUNCE_MS = 200;
const DEFERRED_HOLD_SAFETY_MS = 90_000;
const DEFERRED_SYNC_KEYS = new Set([
  "erp_payroll_v1",
  "erp_payroll_runs_v1",
  "erp_payroll_sheet_layout_v1",
  "erp_payroll_sheet_removed_v1",
  "erp_payroll_column_labels_v1",
]);
const BULKY_PAYROLL_LOCAL_KEYS = new Set([
  "erp_payroll_live_employees_v1",
  "erp_google_payroll_live_v1",
  "erp_google_payroll_snapshots_v1",
  "erp_google_payroll_audit_v1",
]);
const SOCKET_PING_MS = 20_000;
const BROADCAST_CHANNEL_NAME = "erp-cloud-sync-v1";

/** مفاتيح لا تُزامَن — خاصة بالجهاز أو داخلية */
const EXCLUDED_KEYS = new Set([
  "erp_demo_session",
  "erp_access_jwt",
  "erp_refresh_token",
  "erp_payroll_demo_bundle_v1",
  "erp_cloud_sync_meta_v1",
  "erp_cloud_sync_last_seen_v1",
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
  "erp_product_catalog_last_good_v1",
  LOGIN_REMEMBER_KEY,
  "erp_login_remember_id_v2",
  "erp_login_remember_session_v2",
  "erp_login_remember_purged_v1",
  HR_DIRECT_FLAG_KEY,
]);

type SyncMeta = Record<string, number>;
type SyncRow = { storage_key: string; value: string; updated_at_ms: number; revision?: number };
export type CloudSyncKvRow = SyncRow;
type SyncBackend = "api" | "supabase" | "none";
type PendingChange =
  | { kind: "set"; value: string; updated_at_ms: number }
  | { kind: "remove"; updated_at_ms: number };

let bridgeInstalled = false;
let applyingRemote = false;
let remoteStripTombstones: TombstoneMap | null = null;
let nativeSetItem: typeof Storage.prototype.setItem | null = null;
let nativeGetItem: typeof Storage.prototype.getItem | null = null;
let nativeRemoveItem: typeof Storage.prototype.removeItem | null = null;
let nativeLocalStorageRef: Storage | null = null;

function nativeStorage(): Storage | null {
  return nativeLocalStorageRef || (typeof window !== "undefined" ? window.localStorage : null);
}
let committedHydrated = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let backend: SyncBackend = "none";
let backendLabel = "none";
const pushQueue = new Map<string, string>();
const lastPushedPayload = new Map<string, string>();
const lastPushedAt = new Map<string, number>();
const removeQueue = new Set<string>();
let lastPullAt = 0;
let flushBusy = false;
let flushAgain = false;
let urgentFlushBusy = false;
let urgentFlushAgain = false;
let realtimeReady = false;
let lifecycleReady = false;
let lastFullReconcileAt = 0;
let realtimeChannel: ReturnType<typeof supabaseKv.channel> | null = null;
let cloudSocket: WebSocket | null = null;
let cloudSocketReconnect: ReturnType<typeof setTimeout> | null = null;
let cloudSocketPing: ReturnType<typeof setInterval> | null = null;
let pullInFlight: Promise<void> | null = null;
let pullAgain: boolean | null = null;
let tabBroadcast: BroadcastChannel | null = null;
let suppressTabBroadcast = false;
let deferredHold = 0;
let deferredHoldSafety: ReturnType<typeof setTimeout> | null = null;
let deferredRemoteRows: SyncRow[] = [];
let realtimeReconnect: ReturnType<typeof setTimeout> | null = null;
let realtimeFailCount = 0;
let pullDebounce: ReturnType<typeof setTimeout> | null = null;
let lastRemoteKeysAt = 0;
const lastRemoteKeys = new Set<string>();
let posSyncActive = false;
let realtimeEverSubscribed = false;
const pendingRealtimeRows = new Map<string, SyncRow>();
const pendingFetchKeys = new Set<string>();
let realtimeBatchTimer: ReturnType<typeof setTimeout> | null = null;
const appliedRemoteFingerprints = new Map<string, { at: number; fp: string }>();
const LOCAL_PIN_UNTIL = new Map<string, number>();
const LOCAL_PIN_AT = new Map<string, number>();
const DEFAULT_LOCAL_PIN_MS = 8_000;

type CloudKvMetrics = {
  calls: number;
  bytes: number;
  pulls: number;
  pushes: number;
  lastPullAt: number;
  lastPushAt: number;
};
const kvMetrics: CloudKvMetrics = { calls: 0, bytes: 0, pulls: 0, pushes: 0, lastPullAt: 0, lastPushAt: 0 };

function recordKvTraffic(kind: "pull" | "push", bytes: number) {
  if (!import.meta.env.DEV) return;
  const size = Math.max(0, Number(bytes) || 0);
  kvMetrics.calls += 1;
  kvMetrics.bytes += size;
  if (kind === "pull") {
    kvMetrics.pulls += 1;
    kvMetrics.lastPullAt = Date.now();
  } else {
    kvMetrics.pushes += 1;
    kvMetrics.lastPushAt = Date.now();
  }
}

export function getCloudSyncMetrics(): CloudKvMetrics {
  return { ...kvMetrics };
}

/** يمنع سحب سحابة أقدم من مسح كتابة محلية حديثة (راتب الشيت → الموظفين) */
export function pinLocalSyncKey(key: string, ms = DEFAULT_LOCAL_PIN_MS) {
  if (!key) return;
  const now = Date.now();
  LOCAL_PIN_UNTIL.set(key, now + Math.max(0, ms));
  LOCAL_PIN_AT.set(key, now);
}

export function isLocalSyncKeyPinned(key: string): boolean {
  const until = LOCAL_PIN_UNTIL.get(key) || 0;
  if (until <= Date.now()) {
    LOCAL_PIN_UNTIL.delete(key);
    LOCAL_PIN_AT.delete(key);
    return false;
  }
  return true;
}

/** Pin only suppresses an echo of our own write. A newer remote always applies. */
function isEchoOfLocalPin(key: string, remoteTs: number): boolean {
  if (!isLocalSyncKeyPinned(key)) return false;
  const pinnedAt = LOCAL_PIN_AT.get(key) || 0;
  return remoteTs <= pinnedAt;
}

function markRecentRemoteKeys(keys: string[]) {
  lastRemoteKeysAt = Date.now();
  lastRemoteKeys.clear();
  for (const key of keys) {
    if (key) lastRemoteKeys.add(key);
  }
}

function recentlyAppliedRemoteKeys(keys?: string[]) {
  if (Date.now() - lastRemoteKeysAt > 800) return false;
  if (!keys?.length) return false;
  return keys.every((key) => lastRemoteKeys.has(key));
}

function schedulePull(full = false) {
  if (pullDebounce) clearTimeout(pullDebounce);
  pullDebounce = setTimeout(() => {
    pullDebounce = null;
    void pullCloudData(full, true);
  }, 80);
}

export function nextRealtimeBackoffMs(failCount: number): number {
  return Math.min(1500 * 2 ** Math.min(Math.max(failCount, 0), 5), 30000);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseKv as any;

export function hasCloudSync(): boolean {
  return backend !== "none";
}

async function ensureCloudBackend(): Promise<boolean> {
  if (hasCloudSync()) return true;
  if (cloudHydrateStarted) {
    await Promise.race([whenCloudHydrated(), new Promise((resolve) => setTimeout(resolve, 2500))]);
    if (hasCloudSync()) return true;
  }
  backend = await detectBackend();
  return hasCloudSync();
}

export function getCloudSyncStatus() {
  return {
    active: hasCloudSync(),
    backend: backendLabel,
    workspace: WORKSPACE_ID,
    realtime: realtimeReady,
    pollMs: currentPollMs(),
  };
}

export function getCloudWorkspaceId() {
  try {
    const token = getErpAccessToken();
    if (!token) return "";
    const part = token.split(".")[1];
    if (!part) return "";
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as {
      workspace_id?: string;
      workspace?: string;
    };
    return String(json.workspace_id || json.workspace || "").trim();
  } catch {
    return "";
  }
}

export function erpSyncRealtimeChannelName(workspaceId = WORKSPACE_ID) {
  return `erp-sync-${workspaceId}`;
}

export function buildCloudPullSpec(
  incremental = true,
  keys?: string[],
  since = 0,
): { mode: "full" | "since" | "keys"; keys?: string[]; since?: number } {
  const unique = [...new Set((keys || []).map(String).filter(Boolean))];
  if (unique.length) return { mode: "keys", keys: unique };
  if (incremental && since > 0) return { mode: "since", since };
  return { mode: "full" };
}

export function setPosSyncActive(active: boolean) {
  if (posSyncActive === active) return;
  posSyncActive = Boolean(active);
  if (posSyncActive && !realtimeReady && hasCloudSync()) {
    void pullCloudData(false, true, STOCK_FETCH_KEYS);
  }
}

export function isStockSyncKey(key: string) {
  return STOCK_SYNC_KEYS.has(key);
}

function skusFromStockValue(storageKey: string, value?: string | null): string[] {
  if (!value || (!LIVE_STOCK_UNION_KEYS.has(storageKey) && storageKey !== "erp_product_catalog_v1")) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    const skus = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      for (const field of ["sku", "warehouseSku", "productCode"]) {
        const text = String(row[field] || "").trim();
        if (text) skus.add(text);
      }
    }
    return [...skus];
  } catch {
    return [];
  }
}

function apiBase(): string {
  return ERP_SYNC_API_URL;
}

/**
 * ترويسات نقطة المزامنة. الرمز يُضبط عبر VITE_ERP_API_TOKEN ويجب أن يطابق
 * ERP_API_TOKEN على الخادم. بدونه ترفض النقطة الطلب بـ 401.
 */
function apiHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = import.meta.env.VITE_ERP_API_TOKEN;
  return {
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
    ...(extra || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function cacheBustUrl(url: string) {
  const join = url.includes("?") ? "&" : "?";
  return `${url}${join}t=${Date.now()}`;
}

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
      ...(init?.headers as Record<string, string> | undefined),
    };
    const response = await fetch(url, { ...init, cache: "no-store", headers, signal: controller.signal });
    const text = await response.text();
    let body: Record<string, unknown> = {};
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      body = { raw: text.slice(0, 120) };
    }
    return { response, body };
  } finally {
    clearTimeout(timer);
  }
}

function readMeta(): SyncMeta {
  try {
    const raw = readNativeLocal(META_KEY);
    const parsed = raw ? (JSON.parse(raw) as SyncMeta) : {};
    const now = Date.now();
    const out: SyncMeta = {};
    for (const [key, value] of Object.entries(parsed)) {
      out[key] = clampSyncTimestamp(Number(value) || 0, now);
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalNative(key: string, value: string) {
  const set = nativeSetItem || Storage.prototype.setItem;
  const target = nativeStorage();
  if (!target) return;
  set.call(target, key, value);
}

function readNativeLocal(key: string): string | null {
  const get = nativeGetItem || Storage.prototype.getItem;
  const target = nativeStorage();
  if (!target) return null;
  try {
    return get.call(target, key);
  } catch {
    return null;
  }
}

function removeNativeLocal(key: string) {
  const remove = nativeRemoveItem || Storage.prototype.removeItem;
  try {
    remove.call(nativeStorage() as Storage, key);
  } catch {
    /* ignore */
  }
}

function dropBusinessDatasetsFromDisk() {
  if (typeof localStorage === "undefined") return;
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && isBusinessDatasetKey(key)) keys.push(key);
  }
  for (const key of keys) {
    removeNativeLocal(key);
    void durableDelete(key);
  }
}

function writeMeta(meta: SyncMeta) {
  writeLocalNative(META_KEY, JSON.stringify(meta));
}

function readOutbox(): Record<string, PendingChange> {
  try {
    const raw = readNativeLocal(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PendingChange>) : {};
  } catch {
    return {};
  }
}

const OUTBOX_PRIORITY_KEYS = new Set([
  "erp_attendance_v2",
  "erp_attendance_presence_v1",
  "erp_employees_v1",
  ERP_SYNC_TOMBSTONE_KEY,
]);
const OUTBOX_BULKY_KEYS = new Set([
  "erp_payroll_live_employees_v1",
  "erp_payroll_runs_v1",
  "erp_google_payroll_v1",
  "erp_google_payroll_live_v1",
  "erp_google_payroll_snapshots_v1",
  "erp_google_payroll_audit_v1",
  "erp_payroll_v1",
]);

function slimOutbox(outbox: Record<string, PendingChange>, mode: "all" | "drop-bulky" | "priority"): Record<string, PendingChange> {
  const keys = Object.keys(outbox);
  const kept =
    mode === "priority"
      ? keys.filter((key) => OUTBOX_PRIORITY_KEYS.has(key))
      : mode === "drop-bulky"
        ? keys.filter((key) => !OUTBOX_BULKY_KEYS.has(key))
        : keys.length > 40
          ? [
              ...keys.filter((key) => !DEFERRED_SYNC_KEYS.has(key) && !OUTBOX_BULKY_KEYS.has(key)).slice(-24),
              ...keys.filter((key) => OUTBOX_PRIORITY_KEYS.has(key)),
              ...keys.filter((key) => DEFERRED_SYNC_KEYS.has(key)),
            ]
          : keys;
  const next: Record<string, PendingChange> = {};
  for (const key of new Set(kept)) {
    const change = outbox[key];
    if (!change) continue;
    if (change.kind === "set") {
      const value =
        key === "erp_attendance_v2"
          ? recallAttendanceFull() || change.value
          : compactStorageValue(key, change.value);
      next[key] = { kind: "set", value, updated_at_ms: change.updated_at_ms };
    } else {
      next[key] = change;
    }
  }
  return next;
}

function writeOutbox(outbox: Record<string, PendingChange>) {
  const write = (payload: Record<string, PendingChange>) => {
    writeLocalNative(OUTBOX_KEY, JSON.stringify(payload));
  };
  const attempts: Array<Record<string, PendingChange>> = [
    slimOutbox(outbox, "all"),
    slimOutbox(outbox, "drop-bulky"),
    slimOutbox(outbox, "priority"),
  ];
  for (let i = 0; i < attempts.length; i += 1) {
    try {
      write(attempts[i]);
      return;
    } catch (error) {
      if (!isQuotaExceededError(error) && i === 0) break;
      if (i === 0) {
        reclaimLocalStorageSpace(
          (key) => Storage.prototype.removeItem.call(nativeStorage() as Storage, key),
          (key, value) => Storage.prototype.setItem.call(nativeStorage() as Storage, key, value),
        );
      }
    }
  }
  try {
    Storage.prototype.removeItem.call(nativeStorage() as Storage, OUTBOX_KEY);
  } catch {
    /* quota already exhausted */
  }
}

function persistSet(key: string, value: string, updatedAtMs: number) {
  if (OUTBOX_BULKY_KEYS.has(key)) return;
  const outbox = readOutbox();
  outbox[key] = { kind: "set", value, updated_at_ms: updatedAtMs };
  writeOutbox(outbox);
}

function persistRemove(key: string, updatedAtMs: number) {
  const outbox = readOutbox();
  outbox[key] = { kind: "remove", updated_at_ms: updatedAtMs };
  writeOutbox(outbox);
}

function clearPersistedChanges(keys: Iterable<string>) {
  const outbox = readOutbox();
  let changed = false;
  for (const key of keys) {
    if (!outbox[key]) continue;
    delete outbox[key];
    changed = true;
  }
  if (changed) writeOutbox(outbox);
}

/** يمنع last_seen/meta من التجمّد على طابع مستقبلي (كان بيمنع سحب أي تحديث لاحق). */
export function clampSyncTimestamp(ts: number, now = Date.now()): number {
  if (!Number.isFinite(ts) || ts <= 0) return 0;
  if (ts > now + 60_000) return now;
  return ts;
}

function readLastSeen(): number {
  return clampSyncTimestamp(Number(readNativeLocal(LAST_SEEN_KEY) || 0) || 0);
}

function writeLastSeen(ts: number) {
  writeLocalNative(LAST_SEEN_KEY, String(clampSyncTimestamp(ts)));
}

function touchMeta(key: string, ts = Date.now()) {
  const meta = readMeta();
  meta[key] = ts;
  writeMeta(meta);
}

function dropFrozenKvOutbox() {
  const outbox = readOutbox();
  const keys = Object.keys(outbox);
  if (keys.length) clearPersistedChanges(keys);
  pushQueue.clear();
  removeQueue.clear();
}

function shouldSyncKey(key: string): boolean {
  if (!key.startsWith("erp_") || EXCLUDED_KEYS.has(key)) return false;
  if (kvWritesFrozen()) return false;
  if (isBusinessDatasetKey(key)) return false;
  if (isBrowserPersistKey(key)) return false;
  if (isTemnaMobileApp() && !shouldSyncKeyOnMobile(key)) return false;
  return true;
}

/** قيم غائبة فقط — `[]` قيمة تشغيل حقيقية (مسح القائمة) وليست "فاضي نتجاهله". */
function isEmptyValue(value?: string | null): boolean {
  return isAbsentSyncValue(value);
}

function readTombstones(): TombstoneMap {
  return parseTombstoneMap(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY));
}

function mergeValues(
  local: string | null,
  cloud: string | null,
  storageKey: string,
  tombstones?: TombstoneMap,
  preferred: "left" | "right" = "right",
): string | null {
  if (storageKey === "erp_sales_stock_holds_v1") {
    return mergeStockHoldsPreferLocalCart(local, cloud);
  }
  return mergeSyncValues(local, cloud, storageKey, tombstones ?? readTombstones(), preferred);
}

function stripLocalArraysWithTombstones(tombstones: TombstoneMap): boolean {
  let changed = false;
  const outbox = readOutbox();
  let outboxChanged = false;
  for (const storageKey of Object.keys(tombstones)) {
    if (!storageKey || storageKey === ERP_SYNC_TOMBSTONE_KEY) continue;
    const raw = currentDatasetValue(storageKey);
    if (raw == null) continue;
    const next = applyTombstonesToValue(storageKey, raw, tombstones);
    if (next === raw) continue;
    writeLocalProtected(storageKey, next);
    const pending = outbox[storageKey];
    if (pending?.kind === "set") {
      pending.value = next;
      outboxChanged = true;
      pushQueue.set(storageKey, next);
    }
    changed = true;
  }
  if (outboxChanged) writeOutbox(outbox);
  return changed;
}

function supabaseConfigured(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
}

async function detectBackend(): Promise<SyncBackend> {
  if (!supabaseConfigured()) {
    backendLabel = "none";
    return "none";
  }
  // Don't probe erp_sync_kv with the anon key. RLS revoked anon access, and
  // failed gateway responses from tgosystem.com show up as CORS errors on login.
  backendLabel = "supabase";
  return "supabase";
}

async function pushKeySupabase(key: string, value: string, updatedAtMs = Date.now()): Promise<SyncRow> {
  const saved = await pushKeysSupabase([{ key, value, updated_at_ms: updatedAtMs }]);
  if (saved.length) return saved[0];
  throw new Error("erp_kv_cas_retry");
}

function asCasRows(data: unknown): KvCasResponse {
  if (!data || typeof data !== "object") return { ok: false, committed: [], conflicts: [] };
  const body = data as KvCasResponse;
  return {
    ok: body.ok !== false,
    committed: Array.isArray(body.committed) ? body.committed : [],
    conflicts: Array.isArray(body.conflicts) ? body.conflicts : [],
  };
}

function isMissingCasFunction(error: { message?: string; code?: string } | null): boolean {
  const message = String(error?.message || "");
  const code = String(error?.code || "");
  if (code === "PGRST202" || code === "42883") return true;
  return /Could not find the function[\s\S]*erp_kv_cas|function public\.erp_kv_cas.*does not exist/i.test(message);
}

function isMissingRevisionColumn(error: { message?: string; code?: string } | null): boolean {
  const message = String(error?.message || "");
  const code = String(error?.code || "");
  return code === "42703" || code === "PGRST204" || /column.*revision|revision.*does not exist/i.test(message);
}

let kvSelectWithRevision = true;
let kvCasEnabled = true;

async function ensureErpAccessToken() {
  if (getErpAccessToken()) return;
  try {
    const { hydrateErpAccessToken } = await import("@/lib/erpAccessClient");
    hydrateErpAccessToken({ resumeCloud: false });
  } catch {
    /* token hydrate is best-effort before a write */
  }
}

async function upsertKeysSupabaseLegacy(
  rows: Array<{ key: string; value: string; updated_at_ms: number }>,
): Promise<SyncRow[]> {
  const saved: SyncRow[] = [];
  const chunkSize = 20;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize).map((row) => ({
      workspace_id: WORKSPACE_ID,
      storage_key: row.key,
      value: row.value,
      updated_at_ms: row.updated_at_ms,
      updated_at: new Date(row.updated_at_ms).toISOString(),
    }));
    const { data, error } = await db
      .from("erp_sync_kv")
      .upsert(chunk, { onConflict: "workspace_id,storage_key" })
      .select("storage_key,value,updated_at_ms");
    if (error) throw error;
    saved.push(...((data || []) as SyncRow[]));
  }
  return saved;
}

async function casKeysSupabase(
  rows: Array<{ key: string; value: string; updated_at_ms: number }>,
): Promise<{ committed: SyncRow[]; remaining: Array<{ key: string; value: string; updated_at_ms: number }> }> {
  let pending = rows.map((row) => ({ ...row }));
  const committed: SyncRow[] = [];
  for (let attempt = 0; attempt < 3 && pending.length; attempt += 1) {
    const payload = pending.map((row) => ({
      storage_key: row.key,
      value: row.value,
      expected_revision: getKvRevision(row.key),
      updated_at_ms: row.updated_at_ms,
    }));
    if (!getErpAccessToken()) {
      throw new Error("erp_kv_cas_auth_required");
    }
    const { data, error } = await db.rpc("erp_kv_cas", {
      p_workspace: WORKSPACE_ID,
      p_rows: payload,
    });
    if (error) throw error;
    const result = asCasRows(data);
    const tombs = readTombstones();
    for (const row of result.committed || []) {
      rememberKvRevision(row.storage_key, row.revision);
      const local = pending.find((item) => item.key === row.storage_key);
      if (local && local.value !== row.value) {
        writeLocalProtected(row.storage_key, row.value);
      }
      committed.push({
        storage_key: row.storage_key,
        value: row.value,
        updated_at_ms: Number(row.updated_at_ms) || Date.now(),
        revision: row.revision,
      });
    }
    const next: Array<{ key: string; value: string; updated_at_ms: number }> = [];
    for (const conflict of result.conflicts || []) {
      const local = pending.find((row) => row.key === conflict.storage_key);
      if (!local) continue;
      rememberKvRevision(conflict.storage_key, conflict.revision);
      const rebased = rebaseCommittedValue(conflict.storage_key, conflict.value, local.value, tombs);
      writeLocalProtected(conflict.storage_key, rebased);
      if (rebased === conflict.value) {
        clearPersistedChanges([conflict.storage_key]);
        pushQueue.delete(conflict.storage_key);
        continue;
      }
      const ts = Date.now();
      persistSet(conflict.storage_key, rebased, ts);
      pushQueue.set(conflict.storage_key, rebased);
      next.push({ key: conflict.storage_key, value: rebased, updated_at_ms: ts });
    }
    pending = next;
  }
  return { committed, remaining: pending };
}

async function pushKeysSupabase(rows: Array<{ key: string; value: string; updated_at_ms: number }>): Promise<SyncRow[]> {
  if (kvWritesFrozen()) {
    dropFrozenKvOutbox();
    return [];
  }
  if (!rows.length) return [];
  recordKvTraffic(
    "push",
    rows.reduce((sum, row) => sum + String(row.key).length + String(row.value || "").length, 0),
  );
  await ensureErpAccessToken();
  if (
    shouldUseLegacyKvWrite({
      hasAccessToken: Boolean(getErpAccessToken()),
      revisionColumnAvailable: kvSelectWithRevision,
      casEnabled: kvCasEnabled,
    })
  ) {
    return upsertKeysSupabaseLegacy(rows);
  }
  try {
    const { committed, remaining } = await casKeysSupabase(rows);
    if (remaining.length) scheduleFlush(250);
    return committed;
  } catch (error) {
    if (isKvCasUnavailableError(error) || isMissingCasFunction(error as { message?: string; code?: string })) {
      kvCasEnabled = false;
      if (isMissingRevisionColumn(error as { message?: string; code?: string })) {
        kvSelectWithRevision = false;
      }
      return upsertKeysSupabaseLegacy(rows);
    }
    throw error;
  }
}

async function pushKeyApi(key: string, value: string, updatedAtMs = Date.now()): Promise<SyncRow | null> {
  const response = await fetch(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}`, {
    method: "PUT",
    cache: "no-store",
    headers: apiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ key, value, updated_at_ms: updatedAtMs }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body?.ok === false) {
    throw new Error(body?.error || `push failed (${response.status})`);
  }
  recordKvTraffic("push", String(key).length + String(value || "").length);
  return Array.isArray(body?.keys) ? (body.keys[0] as SyncRow | undefined) ?? null : null;
}

async function pushKeysApi(rows: Array<{ key: string; value: string; updated_at_ms: number }>): Promise<SyncRow[]> {
  if (!rows.length) return [];
  const response = await fetch(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}`, {
    method: "POST",
    cache: "no-store",
    headers: apiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      keys: rows.map((row) => ({
        storage_key: row.key,
        value: row.value,
        updated_at_ms: row.updated_at_ms,
      })),
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body?.ok === false) {
    throw new Error(body?.error || `batch push failed (${response.status})`);
  }
  recordKvTraffic(
    "push",
    rows.reduce((sum, row) => sum + String(row.key).length + String(row.value || "").length, 0),
  );
  return Array.isArray(body?.keys) ? (body.keys as SyncRow[]) : [];
}

async function removeKeySupabase(_key: string) {
  /* Cloud rows are never deleted */
}

async function removeKeyApi(key: string) {
  await pushKeyApi(key, "", Date.now());
}

async function pushKey(key: string, value: string, updatedAtMs = Date.now()): Promise<SyncRow | null> {
  if (backend === "supabase") return pushKeySupabase(key, value, updatedAtMs);
  if (backend === "api") return pushKeyApi(key, value, updatedAtMs);
  return null;
}

async function removeKey(key: string) {
  if (backend === "supabase") await removeKeySupabase(key);
  else if (backend === "api") await removeKeyApi(key);
}

async function fetchCloudVersion(): Promise<number> {
  if (backend !== "api" && backend !== "supabase") return 0;
  try {
    if (backend === "supabase") {
      const { data, error } = await db
        .from("erp_sync_kv")
        .select("updated_at_ms")
        .eq("workspace_id", WORKSPACE_ID)
        .order("updated_at_ms", { ascending: false })
        .limit(1);
      if (error) {
        console.warn("[cloudSync] version probe failed", error);
        return 0;
      }
      const rows = Array.isArray(data) ? data : [];
      return Number(rows[0]?.updated_at_ms) || 0;
    }
    const { response, body } = await fetchJson(
      cacheBustUrl(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}&meta=1`),
      undefined,
      4000,
    );
    if (!response.ok) return 0;
    return Number(body?.updated_at_ms) || 0;
  } catch {
    return 0;
  }
}

async function fetchCloudRows(incremental = true, keys?: string[]): Promise<SyncRow[]> {
  const spec = buildCloudPullSpec(incremental, keys, readLastSeen());
  if (backend === "supabase") {
    const columns = kvSelectWithRevision ? "storage_key,value,updated_at_ms,revision" : "storage_key,value,updated_at_ms";
    let query = db.from("erp_sync_kv").select(columns).eq("workspace_id", WORKSPACE_ID);
    if (spec.mode === "keys" && spec.keys?.length) {
      query = query.in("storage_key", spec.keys);
    } else if (spec.mode === "since" && spec.since) {
      query = query.gt("updated_at_ms", spec.since);
    }
    let { data, error } = await query;
    if (error && kvSelectWithRevision && isMissingRevisionColumn(error)) {
      kvSelectWithRevision = false;
      query = db
        .from("erp_sync_kv")
        .select("storage_key,value,updated_at_ms")
        .eq("workspace_id", WORKSPACE_ID);
      if (spec.mode === "keys" && spec.keys?.length) {
        query = query.in("storage_key", spec.keys);
      } else if (spec.mode === "since" && spec.since) {
        query = query.gt("updated_at_ms", spec.since);
      }
      ({ data, error } = await query);
    }
    if (error) throw error;
    const rows = ((data || []) as SyncRow[])
      .filter((row) => shouldSyncKey(row.storage_key))
      .map((row) => {
        rememberKvRevision(row.storage_key, row.revision);
        return {
          ...row,
          value: coerceSyncValue(row.value) ?? "",
        };
      });
    recordKvTraffic(
      "pull",
      rows.reduce((sum, row) => sum + String(row.storage_key).length + String(row.value || "").length, 0),
    );
    return rows;
  }

  if (backend === "api") {
    let url = `${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}`;
    if (spec.mode === "since" && spec.since) url += `&since=${spec.since}`;
    if (spec.mode === "keys" && spec.keys?.length) {
      url += `&keys=${spec.keys.map((key) => encodeURIComponent(key)).join(",")}`;
    }
    const response = await fetch(cacheBustUrl(url), { cache: "no-store", headers: apiHeaders() });
    if (!response.ok) throw new Error(`pull failed (${response.status})`);
    const body = await response.json();
    const rows = ((Array.isArray(body?.keys) ? body.keys : []) as SyncRow[]).filter((row) =>
      shouldSyncKey(row.storage_key),
    );
    recordKvTraffic(
      "pull",
      rows.reduce((sum, row) => sum + String(row.storage_key).length + String(row.value || "").length, 0),
    );
    return rows;
  }

  return [];
}

function bumpLastSeen(rows: SyncRow[]) {
  if (!rows.length) return;
  const maxTs = rows.reduce((max, row) => Math.max(max, Number(row.updated_at_ms) || 0), readLastSeen());
  writeLastSeen(maxTs);
}

function partitionHeldKeys(pushes: Map<string, string>, removes: Set<string>) {
  const heldPushes = new Map<string, string>();
  const heldRemoves = new Set<string>();
  if (deferredHold <= 0) return { heldPushes, heldRemoves };
  for (const [key, value] of [...pushes.entries()]) {
    if (!DEFERRED_SYNC_KEYS.has(key)) continue;
    heldPushes.set(key, value);
    pushes.delete(key);
  }
  for (const key of [...removes]) {
    if (!DEFERRED_SYNC_KEYS.has(key)) continue;
    heldRemoves.add(key);
    removes.delete(key);
  }
  return { heldPushes, heldRemoves };
}

function queueDeferredRemoteRows(rows: SyncRow[]) {
  if (!rows.length) return;
  const latest = new Map(deferredRemoteRows.map((row) => [row.storage_key, row]));
  for (const row of rows) {
    const prev = latest.get(row.storage_key);
    if (!prev || (Number(row.updated_at_ms) || 0) >= (Number(prev.updated_at_ms) || 0)) {
      latest.set(row.storage_key, row);
    }
  }
  deferredRemoteRows = [...latest.values()];
}

function applyDeferredRemoteRows() {
  if (!deferredRemoteRows.length) return;
  const pending = deferredRemoteRows;
  deferredRemoteRows = [];
  applyRemoteRows(pending);
}

function markPushed(key: string, value: string) {
  lastPushedPayload.set(key, value);
  lastPushedAt.set(key, Date.now());
}

function recentlyPushed(key: string, value?: string) {
  if (value != null) return lastPushedPayload.get(key) === value;
  const at = lastPushedAt.get(key) || 0;
  return at > 0 && Date.now() - at < 2_000;
}

async function flushQueues() {
  if (!hasCloudSync()) return;
  if (kvWritesFrozen()) {
    dropFrozenKvOutbox();
    return;
  }
  if (flushBusy) {
    flushAgain = true;
    return;
  }
  flushBusy = true;
  flushAgain = false;
  try {
  const committedKeys = new Set<string>();
  const pending = readOutbox();
  const pushes = new Map(pushQueue);
  const removes = new Set(removeQueue);
  for (const [key, change] of Object.entries(pending)) {
    if (isBusinessDatasetKey(key)) continue;
    if (change.kind === "set") {
      if (lastPushedPayload.get(key) === change.value) continue;
      pushes.set(key, change.value);
      removes.delete(key);
    } else {
      removes.add(key);
      pushes.delete(key);
    }
  }
  const { heldPushes, heldRemoves } = partitionHeldKeys(pushes, removes);
  for (const [key, value] of heldPushes) {
    pushes.delete(key);
    pushQueue.set(key, value);
  }
  for (const key of heldRemoves) {
    removes.delete(key);
    removeQueue.add(key);
  }

  if (!pushes.size && !removes.size) return;

  const urgentPushes = new Map<string, string>();
  const restPushes = new Map<string, string>();
  for (const [key, value] of pushes) {
    if (URGENT_STOCK_PUSH_KEYS.has(key)) urgentPushes.set(key, value);
    else restPushes.set(key, value);
  }

  for (const key of removes) {
    try {
      await removeKey(key);
      clearPersistedChanges([key]);
      committedKeys.add(key);
      removeQueue.delete(key);
    } catch (error) {
      console.warn("[cloudSync] remove failed", key, error);
      removeQueue.add(key);
    }
  }

  if (backend === "supabase" && pushes.size > 1) {
    try {
      const batches = [urgentPushes, restPushes].filter((batch) => batch.size);
      for (const batch of batches) {
        const savedRows = await pushKeysSupabase(
          [...batch.entries()].map(([key, value]) => ({
            key,
            value,
            updated_at_ms: readMeta()[key] || Date.now(),
          })),
        );
        bumpLastSeen(savedRows);
        const savedKeys = new Set(savedRows.map((row) => row.storage_key));
        for (const row of savedRows) touchMeta(row.storage_key, Number(row.updated_at_ms) || Date.now());
        clearPersistedChanges(savedKeys);
        for (const [key, value] of batch) {
          if (!savedKeys.has(key)) continue;
          committedKeys.add(key);
          markPushed(key, value);
          if (pushQueue.get(key) === value) pushQueue.delete(key);
        }
      }
      await broadcastCommittedKeys(committedKeys);
      return;
    } catch (error) {
      if (isKvWriteFrozenError(error)) {
        setKvWritesFrozen(true);
        dropFrozenKvOutbox();
        return;
      }
      console.warn("[cloudSync] supabase batch push failed, falling back to single pushes", error);
    }
  }

  if (backend === "api" && pushes.size > 1) {
    try {
      const savedRows = await pushKeysApi(
        [...pushes.entries()].map(([key, value]) => ({
          key,
          value,
          updated_at_ms: readMeta()[key] || Date.now(),
        }))
      );
      bumpLastSeen(savedRows);
      for (const row of savedRows) touchMeta(row.storage_key, Number(row.updated_at_ms) || Date.now());
      clearPersistedChanges(pushes.keys());
      for (const [key, value] of pushes) {
        committedKeys.add(key);
        markPushed(key, value);
        if (pushQueue.get(key) === value) pushQueue.delete(key);
      }
      await broadcastCommittedKeys(committedKeys);
      return;
    } catch (error) {
      console.warn("[cloudSync] batch push failed, falling back to single pushes", error);
    }
  }

  for (const [key, value] of pushes) {
    try {
      const saved = await pushKey(key, value, readMeta()[key] || Date.now());
      if (saved) {
        touchMeta(saved.storage_key, Number(saved.updated_at_ms) || Date.now());
        bumpLastSeen([saved]);
      }
      clearPersistedChanges([key]);
      committedKeys.add(key);
      markPushed(key, value);
      if (pushQueue.get(key) === value) pushQueue.delete(key);
    } catch (error) {
      if (isKvWriteFrozenError(error)) {
        setKvWritesFrozen(true);
        dropFrozenKvOutbox();
        return;
      }
      const retry = /erp_kv_cas_retry/.test(String((error as Error)?.message || error));
      if (!retry) {
        console.warn("[cloudSync] push failed", key, error);
        pushQueue.set(key, value);
      }
      scheduleFlush(retry ? 250 : 2000);
    }
  }
  await broadcastCommittedKeys(committedKeys);
  } finally {
    flushBusy = false;
    if (flushAgain) {
      flushAgain = false;
      scheduleFlush(250);
    }
  }
}

function scheduleFlush(delay = PUSH_DEBOUNCE_MS) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    void flushQueues();
  }, delay);
}

async function flushUrgentStockKeys() {
  if (!hasCloudSync() || backend !== "supabase") return;
  if (urgentFlushBusy) {
    urgentFlushAgain = true;
    return;
  }
  const pushes = new Map<string, string>();
  for (const [key, value] of pushQueue) {
    if (URGENT_STOCK_PUSH_KEYS.has(key)) pushes.set(key, value);
  }
  if (!pushes.size) return;
  urgentFlushBusy = true;
  try {
    const savedRows = await pushKeysSupabase(
      [...pushes.entries()].map(([key, value]) => ({
        key,
        value,
        updated_at_ms: readMeta()[key] || Date.now(),
      })),
    );
    bumpLastSeen(savedRows);
    for (const row of savedRows) touchMeta(row.storage_key, Number(row.updated_at_ms) || Date.now());
    clearPersistedChanges(pushes.keys());
    const committedKeys = new Set<string>();
    for (const [key, value] of pushes) {
      committedKeys.add(key);
      markPushed(key, value);
      if (pushQueue.get(key) === value) pushQueue.delete(key);
    }
    await broadcastCommittedKeys(committedKeys);
  } catch (error) {
    console.warn("[cloudSync] urgent stock push failed", error);
    scheduleFlush(200);
  } finally {
    urgentFlushBusy = false;
    if (urgentFlushAgain) {
      urgentFlushAgain = false;
      void flushUrgentStockKeys();
    }
  }
}

export function isPayrollSheetSyncHeld(): boolean {
  return deferredHold > 0;
}

/** يمنع رفع شيت المرتبات وهو لسه بيتكتب — يترفّع بعد release */
export function holdPayrollSheetSync() {
  deferredHold += 1;
  if (deferredHoldSafety) clearTimeout(deferredHoldSafety);
  deferredHoldSafety = setTimeout(() => {
    deferredHold = 0;
    applyDeferredRemoteRows();
    void flushQueues();
  }, DEFERRED_HOLD_SAFETY_MS);
}

export function releasePayrollSheetSync(flush = true) {
  deferredHold = Math.max(0, deferredHold - 1);
  if (deferredHold > 0) return;
  if (deferredHoldSafety) {
    clearTimeout(deferredHoldSafety);
    deferredHoldSafety = null;
  }
  if (flush) {
    applyDeferredRemoteRows();
    scheduleFlush(80);
  }
}

export function resetPayrollSheetSyncHold() {
  deferredHold = 0;
  if (deferredHoldSafety) {
    clearTimeout(deferredHoldSafety);
    deferredHoldSafety = null;
  }
}

export async function flushCloudSyncNow() {
  if (kvWritesFrozen()) {
    dropFrozenKvOutbox();
    return;
  }
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  if (deferredHold === 0) applyDeferredRemoteRows();
  await flushQueues();
}

function employeeIdsFromValue(raw?: unknown): string[] {
  return syncValueRecordIds(raw);
}

async function readCloudKeyValue(storageKey: string): Promise<string | null> {
  if (backend === "supabase") {
    const { data, error } = await db
      .from("erp_sync_kv")
      .select("value")
      .eq("workspace_id", WORKSPACE_ID)
      .eq("storage_key", storageKey)
      .maybeSingle();
    if (error) throw error;
    return coerceSyncValue(data?.value);
  }
  const rows = await fetchCloudRows(false);
  return coerceSyncValue(rows.find((row) => row.storage_key === storageKey)?.value);
}

async function readCloudEmployeeValue(): Promise<string | null> {
  return readCloudKeyValue("erp_employees_v1");
}

export async function pushEmployeesNow(): Promise<void> {
  const key = "erp_employees_v1";
  const value = peekCommitted(key);
  if (value == null || isAbsentSyncValue(value)) {
    throw new Error("لا توجد قائمة موظفين للرفع");
  }
  const { flushBusiness } = await import("@/lib/db/write");
  await flushBusiness(key, value);
  const { hydrateDomain } = await import("@/lib/db/hydrate");
  const remote = await hydrateDomain(key);
  const localIds = employeeIdsFromValue(value);
  const remoteIds = new Set(employeeIdsFromValue(remote));
  const missing = localIds.filter((id) => !remoteIds.has(id));
  if (missing.length) {
    throw new Error(`الموظف ما وصلش السحابة: ${missing.join("، ")}`);
  }
}

export function forceLocalStorageSet(key: string, value: string) {
  const stored = isBusinessDatasetKey(key) ? value : compactStorageValue(key, value);
  if (isBusinessDatasetKey(key)) {
    putCommitted(key, stored, Date.now(), "pending");
    removeNativeLocal(key);
    void durableDelete(key);
  } else {
    const setNative = nativeSetItem || Storage.prototype.setItem;
    const removeNative = nativeRemoveItem || Storage.prototype.removeItem;
    try {
      setNative.call(nativeStorage() as Storage, key, stored);
    } catch (error) {
      if (!isQuotaExceededError(error)) throw error;
      warnQuotaOnce(key, error);
      reclaimLocalStorageSpace(
        (itemKey) => removeNative.call(nativeStorage() as Storage, itemKey),
        (itemKey, itemValue) => setNative.call(nativeStorage() as Storage, itemKey, itemValue),
      );
      setNative.call(nativeStorage() as Storage, key, compactStorageValue(key, stored));
    }
    if (shouldSyncKey(key)) void durableSet(key, stored);
  }
  if (shouldSyncKey(key)) {
    queueCloudPush(key, key === "erp_attendance_v2" ? attendanceCloudPayload(value) : stored);
  }
}

export async function pushAttendanceNow(requiredIds: Array<string | number> = [], explicitPayload?: string): Promise<void> {
  const key = "erp_attendance_v2";
  const rawLocal =
    (explicitPayload && !isAbsentSyncValue(explicitPayload) ? explicitPayload : null) ??
    (typeof localStorage === "undefined" ? null : readBusinessRaw(key));
  const local = rawLocal == null ? null : normalizeAttendanceValue(rawLocal);
  if (local == null || local === "[]") {
    throw new Error("لا يوجد حضور للرفع");
  }
  if (!(await ensureCloudBackend())) {
    throw new Error("المزامنة السحابية غير متاحة — الحضور اتحفظ على الجهاز فقط ومش هيظهر عند الأدمن.");
  }

  let remote: string | null = null;
  try {
    const cloud = await readCloudKeyValue(key);
    remote = cloud == null ? null : normalizeAttendanceValue(cloud);
  } catch (error) {
    console.warn("[cloudSync] attendance pre-push read failed", error);
  }
  const needed = requiredIds.map((id) => String(id || "")).filter(Boolean);
  const mergedRaw = mergeValues(local, remote, key, readTombstones(), "left") ?? local;
  let merged = ensureRecordIdsInValue(mergedRaw, local, needed);
  if (!attendanceValueHasRequired(merged, needed) && attendanceValueHasRequired(local, needed)) {
    merged = ensureRecordIdsInValue(local, local, needed);
  }
  if (merged !== local) {
    try {
      forceLocalStorageSet(key, merged);
    } catch {
      try {
        void writeBusinessRaw(key, merged);
      } catch {
        /* push still uses merged in-memory */
      }
    }
  }

  if (!attendanceValueHasRequired(merged, needed)) {
    throw new Error("البصمة اتحفظت محليًا بصيغة مش مكتملة — حدّث الصفحة وحاول تاني.");
  }

  const ts = Date.now();
  queueCloudPush(key, merged);
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      if (backend === "supabase") {
        const saved = await pushKeysSupabase([{ key, value: merged, updated_at_ms: ts + attempt }]);
        const written = coerceSyncValue(saved[0]?.value) ?? merged;
        if (attendanceValueHasRequired(written, needed) || attendanceValueHasRequired(merged, needed)) {
          clearPersistedChanges([key]);
          return;
        }
      } else if (backend === "api") {
        const saved = await pushKeyApi(key, merged, ts + attempt);
        const written = coerceSyncValue(saved?.value) ?? merged;
        if (attendanceValueHasRequired(written, needed) || attendanceValueHasRequired(merged, needed)) {
          clearPersistedChanges([key]);
          return;
        }
      } else {
        throw new Error("المزامنة السحابية غير متاحة — الحضور اتحفظ على الجهاز فقط ومش هيظهر عند الأدمن.");
      }
      const again = await readCloudKeyValue(key);
      if (attendanceValueHasRequired(again, needed) || attendanceValueHasRequired(merged, needed)) {
        clearPersistedChanges([key]);
        return;
      }
    } catch (error) {
      lastError = error;
      console.warn("[cloudSync] attendance push attempt failed", error);
    }
    await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
  }
  if (attendanceValueHasRequired(merged, needed)) {
    console.warn("[cloudSync] attendance queued after push retries", lastError);
    return;
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("البصمة ما وصلتش السحابة — الأدمن مش هيشوفها. حاول تاني.");
}

export function withApplyingRemote(fn: () => void) {
  applyingRemote = true;
  try {
    fn();
  } finally {
    applyingRemote = false;
  }
}

function attendanceCloudPayload(value: string) {
  return recallAttendanceFull() || value;
}

export function writeLocalWithoutCloudPush(key: string, value: string) {
  writeLocalProtected(key, value);
}

export function queueCloudPush(key: string, value: string) {
  if (kvWritesFrozen() || isBusinessDatasetKey(key) || isBrowserPersistKey(key)) return;
  if (!shouldSyncKey(key)) return;
  if (key === "erp_sales_stock_holds_v1") {
    try {
      value = JSON.stringify(cloudHoldsPayload(JSON.parse(value)));
    } catch {
      /* keep original */
    }
    if ((value === "[]" || value === "") && (!lastPushedPayload.get(key) || lastPushedPayload.get(key) === "[]")) {
      return;
    }
  }
  const payload = key === "erp_attendance_v2" ? attendanceCloudPayload(value) : value;
  if (pushQueue.get(key) === payload || lastPushedPayload.get(key) === payload) return;
  const updatedAtMs = Date.now();
  touchMeta(key, updatedAtMs);
  persistSet(key, payload, updatedAtMs);
  pushQueue.set(key, payload);
  removeQueue.delete(key);
  if (DEFERRED_SYNC_KEYS.has(key) && deferredHold > 0) return;
  if (URGENT_STOCK_PUSH_KEYS.has(key)) {
    scheduleFlush(40);
    void flushUrgentStockKeys();
    return;
  }
  scheduleFlush();
}

function queueCloudRemove(key: string) {
  if (isBusinessDatasetKey(key)) return;
  if (!shouldSyncKey(key)) return;
  const updatedAtMs = Date.now();
  touchMeta(key, updatedAtMs);
  persistRemove(key, updatedAtMs);
  removeQueue.add(key);
  pushQueue.delete(key);
  if (DEFERRED_SYNC_KEYS.has(key) && deferredHold > 0) return;
  scheduleFlush();
}

type PosStockRemainingHint = { sku?: string; productId?: string; remaining: number };

function notifyLocalUi(keys?: string[], source = "cloud", skus?: string[], remaining?: PosStockRemainingHint[]) {
  const list = (keys || []).filter(Boolean);
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: list, skus: skus || [] } }));
  if (!list.length || list.includes("erp_product_catalog_v1")) {
    window.dispatchEvent(new Event("erp-catalog-updated"));
  }
  if (!list.length || list.some((key) => STOCK_SYNC_KEYS.has(key))) {
    window.dispatchEvent(
      new CustomEvent(STOCK_UPDATED_EVENT, {
        detail: { keys: list, source, skus: skus || [], remaining: remaining || [] },
      }),
    );
  }
}

export function broadcastPosStockRemaining(remaining: PosStockRemainingHint[]) {
  const rows = (remaining || []).filter((row) => Number.isFinite(Number(row.remaining)));
  if (!rows.length) return;
  if (!realtimeChannel || !realtimeReady) return;
  void realtimeChannel
    .send({
      type: "broadcast",
      event: "sync",
      payload: { workspace: WORKSPACE_ID, keys: ["erp_stock_movements_v1"], remaining: rows, committed_at: Date.now() },
    })
    .then((result) => {
      if (result !== "ok") console.warn("[cloudSync] stock remaining broadcast was not acknowledged", result);
    });
}

function broadcastTabKeys(type: "sync" | "stock", keys?: string[], skus?: string[]) {
  if (suppressTabBroadcast) return;
  const list = (keys || []).filter(Boolean);
  try {
    if (!tabBroadcast) tabBroadcast = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    tabBroadcast.postMessage({ type, at: Date.now(), keys: list, skus: skus || [] });
  } catch {
    /* BroadcastChannel may be unavailable */
  }
}

function notifyRemoteChange(keys?: string[], skus?: string[]) {
  notifyLocalUi(keys, "cloud", skus);
  broadcastTabKeys("sync", keys, skus);
}

function currentDatasetValue(key: string): string | null {
  return peekCommitted(key) ?? readNativeLocal(key);
}

function writeCommittedOnly(key: string, stored: string, source: "server" | "pending" | "local") {
  if (stored === "") {
    dropCommitted(key);
    removeNativeLocal(key);
    void durableDelete(key);
  } else {
    putCommitted(key, stored, Date.now(), source);
    if (isBusinessDatasetKey(key)) {
      removeNativeLocal(key);
      void durableDelete(key);
    }
  }
}

function writeLocalProtected(key: string, value: string) {
  if (key === LOGIN_REMEMBER_KEY) {
    removeNativeLocal(key);
    void durableDelete(key);
    return;
  }
  let incomingValue = value;
  if (isCloudWipeSentinel(incomingValue)) {
    incomingValue = "[]";
  }
  if (key === "erp_product_catalog_v1" && incomingValue && incomingValue !== "[]") {
    try {
      const current = JSON.parse(currentDatasetValue(key) || "[]") as CatalogProduct[];
      const next = JSON.parse(incomingValue) as CatalogProduct[];
      if (!applyingRemote && Array.isArray(current) && Array.isArray(next)) {
        incomingValue = JSON.stringify(mergeCatalogById(current, next));
      }
    } catch {
      /* keep incoming */
    }
  }
  if (key === "erp_product_catalog_v1" && (incomingValue === "" || incomingValue === "[]")) {
    const current = currentDatasetValue(key);
    const dead = readTombstones()[key];
    const hasDeletes = Boolean(dead && Object.keys(dead).length);
    if (current && current !== "[]" && !applyingRemote && !hasDeletes) return;
  }
  const tombs = applyingRemote && remoteStripTombstones ? remoteStripTombstones : readTombstones();
  const prepared =
    incomingValue === ""
      ? ""
      : applyTombstonesToValue(
          key,
          key === "erp_employees_v1"
            ? sanitizeEmployeesStorageValue(incomingValue)
            : key === "erp_product_catalog_v1"
              ? sanitizeCatalogStorageValue(incomingValue)
              : incomingValue,
          tombs,
        );
  const stored = isBusinessDatasetKey(key) ? prepared : compactStorageValue(key, prepared);
  const source = applyingRemote ? "server" : "local";
  if (isBusinessDatasetKey(key)) {
    writeCommittedOnly(key, stored, source);
    if (key === "erp_employees_v1" && typeof window !== "undefined") {
      window.dispatchEvent(new Event(ERP_EMPLOYEES_CHANGED_EVENT));
    }
    return;
  }
  const setNative = nativeSetItem || Storage.prototype.setItem;
  const removeNative = nativeRemoveItem || Storage.prototype.removeItem;
  try {
    if (stored === "") {
      removeNative.call(nativeStorage() as Storage, key);
      dropCommitted(key);
    } else {
      setNative.call(nativeStorage() as Storage, key, stored);
      putCommitted(key, stored, Date.now(), source);
    }
  } catch (error) {
    if (isQuotaExceededError(error)) {
      warnQuotaOnce(key, error);
      reclaimLocalStorageSpace(
        (itemKey) => removeNative.call(nativeStorage() as Storage, itemKey),
        (itemKey, itemValue) => setNative.call(nativeStorage() as Storage, itemKey, itemValue),
      );
      try {
        if (stored === "") {
          removeNative.call(nativeStorage() as Storage, key);
          dropCommitted(key);
        } else {
          const compacted = compactStorageValue(key, stored);
          setNative.call(nativeStorage() as Storage, key, compacted);
          putCommitted(key, compacted, Date.now(), source);
        }
      } catch (retry) {
        warnQuotaOnce(key, retry);
        console.warn("[cloudSync] skipped local write", key, retry);
        return;
      }
    } else {
      console.warn("[cloudSync] skipped local write", key, error);
      return;
    }
  }
  void (stored === "" ? durableDelete(key) : durableSet(key, stored));
  if (key === "erp_employees_v1" && typeof window !== "undefined") {
    window.dispatchEvent(new Event(ERP_EMPLOYEES_CHANGED_EVENT));
  }
}

/** Wipe local KV + meta/outbox without queuing a cloud push (native writes). */
export function clearLocalSyncKeys(keys: string[], opts?: { clearLastSeen?: boolean }) {
  applyingRemote = true;
  try {
    const meta = readMeta();
    for (const key of keys) {
      writeLocalProtected(key, "");
      discardPending(key);
      delete meta[key];
    }
    writeMeta(meta);
    if (opts?.clearLastSeen) {
      const removeNative = nativeRemoveItem || Storage.prototype.removeItem;
      removeNative.call(nativeStorage() as Storage, LAST_SEEN_KEY);
    }
  } finally {
    applyingRemote = false;
  }
}

/** Write remote values as-is. No last_seen cursor, no LWW skip, no pin skip. */
export function applyAuthoritativeSyncRows(rows: CloudSyncKvRow[]): boolean {
  if (!rows.length) return false;
  let changed = false;
  const meta = readMeta();
  suppressTabBroadcast = true;
  applyingRemote = true;
  remoteStripTombstones = {};
  try {
    for (const row of rows) {
      if (!isBusinessDatasetKey(row.storage_key) && !shouldSyncKey(row.storage_key)) continue;
      const remoteValue = row.value ?? "";
      const remoteTs = Number(row.updated_at_ms) || 0;
      const localVal = currentDatasetValue(row.storage_key);
      if (remoteValue !== localVal && !(remoteValue === "" && localVal === null)) {
        writeLocalProtected(row.storage_key, remoteValue);
        changed = true;
      }
      meta[row.storage_key] = remoteTs;
      rememberKvRevision(row.storage_key, row.revision);
      discardPending(row.storage_key);
    }
    writeMeta(meta);
    if (changed) notifyRemoteChange();
    return changed;
  } finally {
    applyingRemote = false;
    remoteStripTombstones = null;
    suppressTabBroadcast = false;
  }
}

async function broadcastCommittedKeys(keys: Iterable<string>) {
  // Cloudflare Durable Objects broadcast only after the durable write commits.
  if (backendLabel === "cloudflare-do") return;
  const changedKeys = [...new Set(keys)];
  if (!changedKeys.length) return;
  markRecentRemoteKeys(changedKeys);
  if (!realtimeChannel || !realtimeReady) return;
  const result = await realtimeChannel.send({
    type: "broadcast",
    event: "sync",
    payload: { workspace: WORKSPACE_ID, keys: changedKeys, committed_at: Date.now() },
  });
  if (result !== "ok") {
    console.warn("[cloudSync] realtime broadcast was not acknowledged", result);
  }
}

function discardPending(key: string) {
  clearPersistedChanges([key]);
  pushQueue.delete(key);
  removeQueue.delete(key);
}

function keepPendingSet(key: string, value: string, updatedAtMs: number) {
  if (recentlyPushed(key, value) || pushQueue.get(key) === value) return;
  const outbox = readOutbox();
  outbox[key] = { kind: "set", value, updated_at_ms: updatedAtMs };
  writeOutbox(outbox);
  pushQueue.set(key, value);
  removeQueue.delete(key);
  scheduleFlush(400);
}

function isLiveAttendanceKey(key: string) {
  const root = key.split("::")[0] || key;
  return root === "erp_attendance_v2" || root.startsWith("erp_attendance");
}

function remoteApplyPriority(key: string) {
  if (key === "erp_product_catalog_v1" || key === "erp_inventory_v1" || key.startsWith("erp_inventory")) return 0;
  if (key === "erp_employees_v1") return 1;
  if (BULKY_PAYROLL_LOCAL_KEYS.has(key)) return 9;
  return 5;
}

function applyRemoteValue(key: string, value: string, updatedAtMs: number) {
  if (!shouldSyncKey(key)) return;
  applyRemoteRows([{ storage_key: key, value, updated_at_ms: updatedAtMs }]);
}

export function applyRemoteSyncRows(rows: SyncRow[]): boolean {
  return applyRemoteRows(rows);
}

export function ensureCommittedKey(key: string): Promise<void> {
  if (!key || !hasCloudSync()) return Promise.resolve();
  return dedupeCommittedFetch(key, () => pullCloudData(false, true, [key]));
}

/** طبّق صفوف السيرفر بعد checkout ذري بدون إعادة دفع الـ outbox */
export function adoptAuthoritativeCloudRows(rows: CloudSyncKvRow[]): boolean {
  if (!rows.length) return false;
  applyingRemote = true;
  remoteStripTombstones = {};
  suppressTabBroadcast = true;
  try {
    const meta = readMeta();
    let changed = false;
    for (const row of rows) {
      if (!row.storage_key) continue;
      discardPending(row.storage_key);
      const next = row.value ?? "";
      const localVal = currentDatasetValue(row.storage_key);
      if (next !== localVal) {
        writeLocalProtected(row.storage_key, next);
        changed = true;
      }
      const ts = Number(row.updated_at_ms) || Date.now();
      meta[row.storage_key] = Math.max(meta[row.storage_key] || 0, ts);
      rememberKvRevision(row.storage_key, row.revision);
    }
    writeMeta(meta);
    bumpLastSeen(rows);
    if (changed) notifyRemoteChange(rows.map((row) => row.storage_key));
    return changed;
  } finally {
    applyingRemote = false;
    remoteStripTombstones = null;
    suppressTabBroadcast = false;
  }
}

function applyRemoteRows(rows: SyncRow[], _forceRemote = false): boolean {
  if (!rows.length) return false;
  let incoming = rows;
  if (deferredHold > 0) {
    const later: SyncRow[] = [];
    incoming = [];
    for (const row of rows) {
      if (DEFERRED_SYNC_KEYS.has(row.storage_key)) later.push(row);
      else incoming.push(row);
    }
    queueDeferredRemoteRows(later);
    if (!incoming.length) return false;
  }

  let changed = false;
  const meta = readMeta();
  const tombstoneRow = incoming.find((row) => row.storage_key === ERP_SYNC_TOMBSTONE_KEY);
  let tombstones = readTombstones();

  suppressTabBroadcast = true;
  applyingRemote = true;
  const serverTombs = tombstoneRow ? parseTombstoneMap(tombstoneRow.value) : {};
  remoteStripTombstones = serverTombs;
  try {
    if (tombstoneRow && shouldSyncKey(ERP_SYNC_TOMBSTONE_KEY)) {
      const remoteTs = Number(tombstoneRow.updated_at_ms) || 0;
      const merged = mergeTombstoneMaps(tombstones, serverTombs);
      const nextValue = stringifyTombstoneMap(merged);
      const localVal = currentDatasetValue(ERP_SYNC_TOMBSTONE_KEY);
      if (nextValue !== localVal) {
        writeLocalProtected(ERP_SYNC_TOMBSTONE_KEY, nextValue);
        changed = true;
      }
      tombstones = merged;
      meta[ERP_SYNC_TOMBSTONE_KEY] = Math.max(remoteTs, meta[ERP_SYNC_TOMBSTONE_KEY] || 0);
      discardPending(ERP_SYNC_TOMBSTONE_KEY);
    }

    if (tombstoneRow && stripLocalArraysWithTombstones(serverTombs)) changed = true;

    const removeNative = nativeRemoveItem || Storage.prototype.removeItem;
    const setNative = nativeSetItem || Storage.prototype.setItem;
    reclaimLocalStorageSpace(
      (itemKey) => removeNative.call(nativeStorage() as Storage, itemKey),
      (itemKey, itemValue) => setNative.call(nativeStorage() as Storage, itemKey, itemValue),
    );
    incoming = [...incoming].sort((a, b) => remoteApplyPriority(a.storage_key) - remoteApplyPriority(b.storage_key));
    const cursorRows: SyncRow[] = tombstoneRow ? [tombstoneRow] : [];

    for (const row of incoming) {
      if (!isBusinessDatasetKey(row.storage_key) && !shouldSyncKey(row.storage_key)) continue;
      if (row.storage_key === ERP_SYNC_TOMBSTONE_KEY) continue;
      const remoteValue = row.value ?? "";
      const remoteTs = Number(row.updated_at_ms) || 0;
      const localTs = clampSyncTimestamp(meta[row.storage_key] || 0);
      const pending = readOutbox()[row.storage_key];
      const diskVal = currentDatasetValue(row.storage_key);
      const localVal = pending?.kind === "set" ? pending.value : diskVal;
      const isLiveStock = LIVE_STOCK_UNION_KEYS.has(row.storage_key);
      const liveUnion = isLiveStock || isLiveAttendanceKey(row.storage_key);
      const pendingEmpty = pending?.kind === "set" && isEmptyDatasetValue(pending.value);
      const remoteHasData = !isEmptyDatasetValue(remoteValue) && !isCloudWipeSentinel(remoteValue);

      const markCursor = () => {
        cursorRows.push(row);
        meta[row.storage_key] = Math.max(remoteTs, localTs, pending?.updated_at_ms || 0);
        rememberKvRevision(row.storage_key, row.revision);
      };

      if (isCloudWipeSentinel(remoteValue)) {
        const empty = (localVal || diskVal || "").trim().startsWith("{") ? "{}" : "[]";
        if (diskVal !== empty) {
          writeLocalProtected(row.storage_key, empty);
          changed = true;
        }
        discardPending(row.storage_key);
        markCursor();
        try {
          writeLocalNative(SYSTEM_DATA_WIPED_KEY, "true");
          writeLocalNative("erp_demo_data_cleared", "true");
        } catch {
          /* ignore */
        }
        continue;
      }

      if (pending?.kind === "set" && pending.updated_at_ms > remoteTs && !liveUnion && !(pendingEmpty && remoteHasData)) {
        if (isBusinessDatasetKey(row.storage_key) && pending.value != null) {
          writeCommittedOnly(row.storage_key, pending.value, "pending");
          changed = true;
        }
        markCursor();
        continue;
      }

      if (isEchoOfLocalPin(row.storage_key, remoteTs) && !isLiveStock) {
        if (isLiveAttendanceKey(row.storage_key)) {
          const mergedFull =
            mergeValues(localVal, remoteValue, row.storage_key, tombstones, "right") ?? remoteValue;
          const merged = compactStorageValue(row.storage_key, mergedFull);
          if (merged != null && merged !== diskVal) {
            writeLocalProtected(row.storage_key, merged);
            changed = true;
          }
          if (pending?.kind === "set" && pending.updated_at_ms > remoteTs) {
            keepPendingSet(
              row.storage_key,
              row.storage_key === "erp_attendance_v2" ? attendanceCloudPayload(merged) : merged,
              pending.updated_at_ms,
            );
          } else {
            discardPending(row.storage_key);
          }
        }
        markCursor();
        continue;
      }

      if (remoteValue === diskVal || (remoteValue === "" && diskVal === null)) {
        if (pending && remoteTs >= pending.updated_at_ms) discardPending(row.storage_key);
        markCursor();
        if (STOCK_SYNC_KEYS.has(row.storage_key)) changed = true;
        continue;
      }

      let nextValue: string;
      if (liveUnion && (pending?.kind === "set" || isEchoOfLocalPin(row.storage_key, remoteTs))) {
        const mergedFull =
          mergeValues(localVal, remoteValue, row.storage_key, tombstones, "right") ?? remoteValue;
        nextValue = compactStorageValue(row.storage_key, mergedFull);
      } else {
        nextValue = isBusinessDatasetKey(row.storage_key)
          ? applyTombstonesToValue(row.storage_key, remoteValue || "[]", serverTombs)
          : compactStorageValue(
              row.storage_key,
              applyTombstonesToValue(row.storage_key, remoteValue || "[]", tombstones),
            );
      }

      if (nextValue !== diskVal) {
        writeLocalProtected(row.storage_key, nextValue);
        changed = true;
      }
      markCursor();

      if (liveUnion && pending?.kind === "set" && pending.updated_at_ms > remoteTs) {
        keepPendingSet(
          row.storage_key,
          row.storage_key === "erp_attendance_v2" ? attendanceCloudPayload(pending.value) : pending.value,
          pending.updated_at_ms,
        );
      } else {
        discardPending(row.storage_key);
      }
    }
    writeMeta(meta);
    bumpLastSeen(cursorRows);
    if (changed) {
      const skus = incoming.flatMap((row) => skusFromStockValue(row.storage_key, row.value));
      notifyRemoteChange(incoming.map((row) => row.storage_key), skus);
    }
    return changed;
  } finally {
    applyingRemote = false;
    remoteStripTombstones = null;
    suppressTabBroadcast = false;
  }
}

let lastPullSucceeded = false;
let lastPullError: string | null = null;
let initialHydrateOk = false;
let cloudHydrateReady = false;

export const ERP_CLOUD_HYDRATE_EVENT = "erp-cloud-hydrate";

export function emitCloudHydrateEvent() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ERP_CLOUD_HYDRATE_EVENT));
}

export async function pullCloudData(full = false, force = false, keys?: string[]): Promise<void> {
  if (pullInFlight) {
    await pullInFlight;
    if (!full && !keys?.length) return;
  }
  if (!force && lastPullAt && Date.now() - lastPullAt < 12_000 && !full && !keys?.length) return;
  lastPullAt = Date.now();
  const run = (async () => {
    emitCloudHydrateEvent();
    try {
      const { hydrateDomain } = await import("@/lib/db/hydrate");
      if (keys?.length) {
        await Promise.all(keys.map((key) => hydrateDomain(key).catch(() => undefined)));
      }
      lastPullSucceeded = true;
      lastPullError = null;
      if (full) {
        initialHydrateOk = true;
        committedHydrated = true;
        dropBusinessDatasetsFromDisk();
      }
    } catch (error) {
      lastPullSucceeded = false;
      lastPullError = error instanceof Error ? error.message : "تعذر تحميل البيانات";
      console.warn("[cloudSync] SQL pull failed", error);
    } finally {
      emitCloudHydrateEvent();
    }
  })();
  pullInFlight = run;
  try {
    await run;
  } finally {
    lastPullAt = Date.now();
    if (full) lastFullReconcileAt = lastPullAt;
    if (pullInFlight === run) pullInFlight = null;
    pullAgain = null;
  }
}

export async function wipeCloudData(): Promise<void> {
  await pushEmptyOperationalKeys();
}

export async function ensureHrResetAfterCloud(): Promise<void> {
  if (typeof localStorage === "undefined") return;
  // متصفح جديد / Incognito يسحب السحابة. رفع الفاضي للزر فقط.
  if (localStorage.getItem(HR_RESET_PUSH_KEY) === "pending") {
    localStorage.setItem(HR_RESET_PUSH_KEY, "done");
  }
  if (localStorage.getItem(GOOGLE_PAYROLL_RESET_PUSH_KEY) === "pending") {
    localStorage.setItem(GOOGLE_PAYROLL_RESET_PUSH_KEY, "done");
  }
}

export async function pushEmptyProductKeys(): Promise<void> {
  if (!hasCloudSync()) return;
  const ts = Date.now();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];
  for (const key of PRODUCT_WIPE_KEYS) {
    if (!shouldSyncKey(key)) continue;
    const value = readBusinessRaw(key) ?? "[]";
    touchMeta(key, ts);
    pending.push({ key, value, updated_at_ms: ts });
  }
  const tombstones = localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY);
  if (tombstones && shouldSyncKey(ERP_SYNC_TOMBSTONE_KEY)) {
    touchMeta(ERP_SYNC_TOMBSTONE_KEY, ts);
    pending.push({ key: ERP_SYNC_TOMBSTONE_KEY, value: tombstones, updated_at_ms: ts });
  }
  if (!pending.length) return;
  if (backend === "supabase" && pending.length > 1) {
    try {
      const savedRows = await pushKeysSupabase(pending);
      bumpLastSeen(savedRows);
      return;
    } catch (error) {
      console.warn("[cloudSync] products wipe supabase batch failed", error);
    }
  }
  for (const row of pending) {
    try {
      await pushKey(row.key, row.value, row.updated_at_ms);
    } catch (error) {
      console.warn("[cloudSync] products wipe push failed", row.key, error);
    }
  }
}

export async function ensureProductsResetAfterCloud(): Promise<void> {
  if (typeof localStorage === "undefined") return;
  if (localStorage.getItem(PRODUCTS_RESET_PUSH_KEY) !== "pending") return;
  // متبعتش قائمة فاضية للسحابة — ده كان بيمسح منتجات كل الأجهزة.
  localStorage.setItem(PRODUCTS_RESET_PUSH_KEY, "done");
}

export async function pushEmptyGooglePayrollKeys(): Promise<void> {
  if (!hasCloudSync()) return;
  const ts = Date.now();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];
  for (const key of GOOGLE_PAYROLL_WIPE_KEYS) {
    if (!shouldSyncKey(key)) continue;
    const value = readBusinessRaw(key);
    if (value == null) continue;
    touchMeta(key, ts);
    pending.push({ key, value, updated_at_ms: ts });
  }
  if (!pending.length) return;
  if (backend === "supabase" && pending.length > 1) {
    try {
      const savedRows = await pushKeysSupabase(pending);
      bumpLastSeen(savedRows);
      return;
    } catch (error) {
      console.warn("[cloudSync] google payroll wipe supabase batch failed", error);
    }
  }
  for (const row of pending) {
    try {
      await pushKey(row.key, row.value, row.updated_at_ms);
    } catch (error) {
      console.warn("[cloudSync] google payroll wipe push failed", row.key, error);
    }
  }
}

export async function pushEmptyHrKeys(): Promise<void> {
  if (!hasCloudSync()) return;
  const ts = Date.now();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];
  for (const key of listHrWipeKeys()) {
    if (!shouldSyncKey(key)) continue;
    const value = readBusinessRaw(key);
    if (value == null) continue;
    touchMeta(key, ts);
    pending.push({ key, value, updated_at_ms: ts });
  }
  const tombstones = localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY);
  if (tombstones && shouldSyncKey(ERP_SYNC_TOMBSTONE_KEY)) {
    touchMeta(ERP_SYNC_TOMBSTONE_KEY, ts);
    pending.push({ key: ERP_SYNC_TOMBSTONE_KEY, value: tombstones, updated_at_ms: ts });
  }
  if (!pending.length) return;
  if (backend === "supabase" && pending.length > 1) {
    try {
      const savedRows = await pushKeysSupabase(pending);
      bumpLastSeen(savedRows);
      return;
    } catch (error) {
      console.warn("[cloudSync] hr wipe supabase batch failed", error);
    }
  }
  if (backend === "api" && pending.length > 1) {
    try {
      const savedRows = await pushKeysApi(pending);
      bumpLastSeen(savedRows);
      return;
    } catch (error) {
      console.warn("[cloudSync] hr wipe batch failed", error);
    }
  }
  for (const row of pending) {
    try {
      await pushKey(row.key, row.value, row.updated_at_ms);
    } catch (error) {
      console.warn("[cloudSync] hr wipe push failed", row.key, error);
    }
  }
}

export async function pushEmptyOperationalKeys(): Promise<void> {
  if (!hasCloudSync()) return;
  const ts = Date.now();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];
  for (const key of EMPTY_ARRAY_KEYS) {
    if (isPreservedWipeKey(key) || !shouldSyncKey(key)) continue;
    const value = readBusinessRaw(key) ?? "[]";
    touchMeta(key, ts);
    pending.push({ key, value, updated_at_ms: ts });
  }
  if (!pending.length) return;
  if (backend === "api" && pending.length > 1) {
    try {
      const savedRows = await pushKeysApi(pending);
      bumpLastSeen(savedRows);
      return;
    } catch (error) {
      console.warn("[cloudSync] empty wipe batch failed", error);
    }
  }
  for (const row of pending) {
    try {
      await pushKey(row.key, row.value, row.updated_at_ms);
    } catch (error) {
      console.warn("[cloudSync] empty wipe push failed", row.key, error);
    }
  }
}

function remoteFingerprint(key: string, value: string | null, ts: number) {
  return `${key}:${Number(ts) || 0}:${value ? value.length : 0}`;
}

function markAppliedRemote(key: string, value: string | null, ts: number) {
  appliedRemoteFingerprints.set(key, { at: Date.now(), fp: remoteFingerprint(key, value, ts) });
}

function alreadyAppliedRemote(key: string, value: string | null, ts: number) {
  const hit = appliedRemoteFingerprints.get(key);
  if (!hit || Date.now() - hit.at > REALTIME_DEDUP_MS) return false;
  if (value == null) return false;
  return hit.fp === remoteFingerprint(key, value, ts);
}

function scheduleRealtimeBatch() {
  if (realtimeBatchTimer) return;
  realtimeBatchTimer = setTimeout(flushRealtimeBatch, REALTIME_BATCH_MS);
}

function enqueueRealtimeRow(row: SyncRow) {
  pendingRealtimeRows.set(row.storage_key, row);
  if (URGENT_STOCK_PUSH_KEYS.has(row.storage_key)) {
    if (realtimeBatchTimer) clearTimeout(realtimeBatchTimer);
    realtimeBatchTimer = setTimeout(flushRealtimeBatch, 0);
    return;
  }
  scheduleRealtimeBatch();
}

function enqueueKeyFetch(keys: string[]) {
  for (const key of keys) {
    if (key && shouldSyncKey(key)) pendingFetchKeys.add(key);
  }
  if (pendingFetchKeys.size) scheduleRealtimeBatch();
}

function flushRealtimeBatch() {
  realtimeBatchTimer = null;
  const rows = [...pendingRealtimeRows.values()];
  pendingRealtimeRows.clear();
  const fetchKeys = [...pendingFetchKeys];
  pendingFetchKeys.clear();
  if (rows.length) applyRemoteRows(rows);
  const stillNeed = fetchKeys.filter((key) => !rows.some((row) => row.storage_key === key));
  if (stillNeed.length) void pullCloudData(false, true, stillNeed);
}

function scheduleRealtimeReconnect() {
  if (realtimeReconnect) return;
  const delay = nextRealtimeBackoffMs(realtimeFailCount);
  realtimeReconnect = setTimeout(() => {
    realtimeReconnect = null;
    subscribeRealtime();
  }, delay);
}

function subscribeRealtime() {
  if (backendLabel === "cloudflare-do") {
    subscribeCloudflareRealtime();
    return;
  }
  void import("@/lib/db/realtime").then((m) => m.startErpRealtime());
  if (realtimeChannel) return;

  const channel = supabaseKv
    .channel(erpSyncRealtimeChannelName(), { config: { broadcast: { ack: true, self: false } } })
    .on("broadcast", { event: "sync" }, ({ payload }) => {
      if (payload?.workspace !== WORKSPACE_ID) return;
      const remaining = Array.isArray(payload?.remaining) ? (payload.remaining as PosStockRemainingHint[]) : [];
      if (remaining.length) {
        const skus = remaining.map((row) => String(row?.sku || "")).filter(Boolean);
        notifyLocalUi(["erp_stock_movements_v1"], "broadcast", skus, remaining);
      }
    });

  realtimeChannel = channel;
  channel.subscribe((status) => {
    if (realtimeChannel !== channel) return;
    if (status === "SUBSCRIBED") {
      const reconnect = realtimeEverSubscribed;
      realtimeReady = true;
      realtimeFailCount = 0;
      realtimeEverSubscribed = true;
      if (reconnect) void pullCloudData(false, true);
      return;
    }
    if (status !== "CHANNEL_ERROR" && status !== "TIMED_OUT" && status !== "CLOSED") return;
    realtimeReady = false;
    realtimeFailCount += 1;
    console.warn(`[cloudSync] realtime ${status.toLowerCase()}; polling remains active`);
    realtimeChannel = null;
    try {
      void supabaseKv.removeChannel(channel);
    } catch {
      /* already removed — never resubscribe from this callback */
    }
    scheduleRealtimeReconnect();
  });
}

function clearSocketPing() {
  if (cloudSocketPing) {
    clearInterval(cloudSocketPing);
    cloudSocketPing = null;
  }
}

function subscribeCloudflareRealtime() {
  if (cloudSocket && (cloudSocket.readyState === WebSocket.OPEN || cloudSocket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  if (cloudSocketReconnect) {
    clearTimeout(cloudSocketReconnect);
    cloudSocketReconnect = null;
  }
  clearSocketPing();

  const socketUrl = new URL(`${apiBase()}/ws`);
  socketUrl.protocol = socketUrl.protocol === "https:" ? "wss:" : "ws:";
  socketUrl.searchParams.set("workspace", WORKSPACE_ID);
  const token = import.meta.env.VITE_ERP_API_TOKEN;
  if (token) socketUrl.searchParams.set("token", String(token));
  const socket = new WebSocket(socketUrl);
  cloudSocket = socket;

  socket.addEventListener("open", () => {
    if (cloudSocket !== socket) return;
    realtimeReady = true;
    console.info(`[cloudSync] cloudflare websocket connected workspace=${WORKSPACE_ID}`);
    clearSocketPing();
    cloudSocketPing = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) socket.send("ping");
    }, SOCKET_PING_MS);
    void pullCloudData(true);
  });
  socket.addEventListener("message", (event) => {
    if (event.data === "pong") return;
    try {
      const message = JSON.parse(String(event.data)) as {
        type?: string;
        keys?: string[];
        rows?: SyncRow[];
      };
      if (message.type !== "sync") return;
      if (Array.isArray(message.rows) && message.rows.length) {
        applyRemoteRows(message.rows);
        return;
      }
      void pullCloudData(true);
    } catch {
      /* ignore non-sync websocket messages */
    }
  });
  socket.addEventListener("close", () => {
    if (cloudSocket === socket) cloudSocket = null;
    realtimeReady = false;
    clearSocketPing();
    cloudSocketReconnect = setTimeout(subscribeCloudflareRealtime, 500);
  });
  socket.addEventListener("error", () => socket.close());
}

function currentPollMs() {
  if (isTemnaMobileApp()) {
    if (realtimeReady) return POLL_MS_WHEN_SOCKET;
    return posSyncActive ? POS_STOCK_FALLBACK_MS : POLL_MS_MOBILE;
  }
  if (realtimeReady) return POLL_MS_WHEN_SOCKET;
  if (posSyncActive) return POS_STOCK_FALLBACK_MS;
  return POLL_MS;
}

function startPolling() {
  if (pollTimer || backend === "none") return;
  const tick = async (forceFull = false) => {
    if (document.visibilityState !== "visible") return;
    const now = Date.now();
    if (realtimeReady && !forceFull) {
      await pullCloudData(false, true);
      return;
    }
    if (!realtimeReady && posSyncActive && !forceFull) {
      await pullCloudData(false, true, STOCK_FETCH_KEYS);
      return;
    }
    const fullWindow = isTemnaMobileApp() ? FULL_RECONCILE_MS_MOBILE : FULL_RECONCILE_MS;
    const full = forceFull || now - lastFullReconcileAt >= fullWindow;
    if (full) lastFullReconcileAt = now;
    await pullCloudData(full, true);
  };
  const schedule = () => {
    pollTimer = setTimeout(() => {
      void tick().finally(schedule);
    }, currentPollMs());
  };
  schedule();

  const resumeRealtime = () => {
    if (backendLabel === "cloudflare-do") subscribeCloudflareRealtime();
    else if (backendLabel === "supabase" && !realtimeReady) subscribeRealtime();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") {
      resumeRealtime();
      void tick();
    } else {
      void flushQueues();
    }
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", () => {
    resumeRealtime();
    void tick();
  });
  window.addEventListener("online", () => {
    resumeRealtime();
    void tick(true);
  });
}

function installTabBroadcast() {
  if (tabBroadcast || typeof BroadcastChannel === "undefined") return;
  try {
    tabBroadcast = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    tabBroadcast.addEventListener("message", (event) => {
      const data = event.data as { type?: string; keys?: string[]; skus?: string[] } | null;
      const keys = Array.isArray(data?.keys) ? data.keys.map(String) : [];
      const skus = Array.isArray(data?.skus) ? data.skus.map(String) : [];
      if (data?.type === "stock" || keys.some((key) => STOCK_SYNC_KEYS.has(key))) {
        notifyLocalUi(keys.length ? keys : [...STOCK_SYNC_KEYS], "tab", skus);
        return;
      }
      if (data?.type && data.type !== "sync") return;
      if (keys.length && keys.every((key) => alreadyAppliedRemote(key, null, Number(data?.at) || 0))) return;
      if (keys.length) enqueueKeyFetch(keys);
      else schedulePull(false);
    });
  } catch {
    tabBroadcast = null;
  }
}

function installLifecycleHooks() {
  if (lifecycleReady || typeof window === "undefined") return;
  lifecycleReady = true;
  window.addEventListener("beforeunload", () => {
    void flushQueues();
  });
  window.addEventListener("pagehide", () => {
    void flushQueues();
  });
}

export function installStorageCloudBridge() {
  if (bridgeInstalled || typeof window === "undefined") return;
  bridgeInstalled = true;
  nativeLocalStorageRef = window.localStorage;

  const proto = Storage.prototype;
  const originalSetItem = proto.setItem;
  const originalGetItem = proto.getItem;
  const originalRemoveItem = proto.removeItem;
  const originalClear = proto.clear;
  nativeSetItem = originalSetItem;
  nativeGetItem = originalGetItem;
  nativeRemoveItem = originalRemoveItem;

  const isLocalStore = (storage: Storage) => {
    if (typeof window === "undefined" || !storage) return false;
    try {
      if (storage === window.sessionStorage) return false;
      if (storage === window.localStorage) return true;
    } catch {
      return false;
    }
    return storage instanceof Storage;
  };
  const targetStore = (storage: Storage) => {
    try {
      if (storage === window.sessionStorage) return storage;
    } catch {
      /* ignore */
    }
    return nativeStorage() || storage;
  };

  proto.getItem = function getItem(key: string) {
    if (isLocalStore(this) && isBusinessDatasetKey(key)) {
      return peekCommitted(key);
    }
    return originalGetItem.call(targetStore(this), key);
  };

  proto.setItem = function setItem(key: string, value: string) {
    if (isLocalStore(this) && key === LOGIN_REMEMBER_KEY) {
      originalRemoveItem.call(targetStore(this), key);
      return;
    }
    if (isLocalStore(this) && isBusinessDatasetKey(key)) {
      putCommitted(key, value, Date.now(), applyingRemote ? "server" : "local");
      originalRemoveItem.call(targetStore(this), key);
      return;
    }
    let stored = isLocalStore(this) ? compactStorageValue(key, value) : value;
    if (
      isLocalStore(this) &&
      shouldSyncKey(key) &&
      key !== ERP_SYNC_TOMBSTONE_KEY &&
      !URGENT_STOCK_PUSH_KEYS.has(key)
    ) {
      const previous = originalGetItem.call(targetStore(this), key);
      const prepared = prepareStoredArrayValue(key, previous, stored, readTombstones());
      stored = compactStorageValue(key, prepared.value);
      if (prepared.tombstonesChanged) {
        const tombstoneJson = stringifyTombstoneMap(prepared.tombstones);
        originalSetItem.call(targetStore(this), ERP_SYNC_TOMBSTONE_KEY, tombstoneJson);
        void durableSet(ERP_SYNC_TOMBSTONE_KEY, tombstoneJson);
        queueCloudPush(ERP_SYNC_TOMBSTONE_KEY, tombstoneJson);
      }
    }
    try {
      originalSetItem.call(targetStore(this), key, stored);
    } catch (error) {
      if (!isLocalStore(this) || !isQuotaExceededError(error)) throw error;
      warnQuotaOnce(key, error);
      reclaimLocalStorageSpace(
        (k) => originalRemoveItem.call(nativeStorage() as Storage, k),
        (k, v) => originalSetItem.call(nativeStorage() as Storage, k, v),
      );
      stored = compactStorageValue(key, stored);
      try {
        originalSetItem.call(targetStore(this), key, stored);
      } catch (retryError) {
        warnQuotaOnce(key, retryError);
        return;
      }
    }
    if (isLocalStore(this)) {
      if (shouldSyncKey(key)) {
        putCommitted(key, stored, Date.now(), applyingRemote ? "server" : "pending");
        void durableSet(key, stored);
      }
      queueCloudPush(key, stored);
      if (!applyingRemote && STOCK_SYNC_KEYS.has(key)) broadcastTabKeys("stock", [key]);
    }
  };

  proto.removeItem = function removeItem(key: string) {
    originalRemoveItem.call(targetStore(this), key);
    if (isLocalStore(this)) {
      dropCommitted(key);
      queueCloudRemove(key);
    }
  };

  proto.clear = function clear(this: Storage) {
    if (isLocalStore(this)) {
      cancelPendingBusinessWrites();
      clearCommittedCache();
    }
    return originalClear.call(targetStore(this));
  };

  try {
    const ls = window.localStorage;
    const setLocal = (key: string, value: string) => {
      if (isBusinessDatasetKey(key)) {
        putCommitted(key, value, Date.now(), applyingRemote ? "server" : "local");
        originalRemoveItem.call(ls, key);
        return;
      }
      proto.setItem.call(ls, key, value);
    };
    const getLocal = (key: string) => {
      if (isBusinessDatasetKey(key)) return peekCommitted(key);
      return proto.getItem.call(ls, key);
    };
    const removeLocal = (key: string) => {
      if (isBusinessDatasetKey(key)) dropCommitted(key);
      proto.removeItem.call(ls, key);
    };
    const assign = (name: "getItem" | "setItem" | "removeItem" | "clear", fn: (...args: never[]) => unknown) => {
      try {
        Object.defineProperty(ls, name, { configurable: true, writable: true, value: fn });
      } catch {
        (ls as unknown as Record<string, unknown>)[name] = fn;
      }
    };
    assign("getItem", getLocal as never);
    assign("setItem", setLocal as never);
    assign("removeItem", removeLocal as never);
    assign("clear", (() => proto.clear.call(ls)) as never);
  } catch {
    /* jsdom / opaque Storage */
  }

  window.addEventListener("storage", (event) => {
    const key = event.key;
    if (!key || !STOCK_SYNC_KEYS.has(key)) return;
    notifyLocalUi([key], "storage");
  });
}

export function collectLocalPushRows(): Array<{ key: string; value: string; updated_at_ms: number }> {
  const outbox = readOutbox();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];
  for (const [key, change] of Object.entries(outbox)) {
    if (!key || isBusinessDatasetKey(key) || !shouldSyncKey(key) || change.kind !== "set") continue;
    const value = key === "erp_attendance_v2" ? attendanceCloudPayload(change.value) : change.value;
    if (value == null || isAbsentSyncValue(value)) continue;
    const filtered = applyTombstonesToValue(key, value, readTombstones());
    pending.push({ key, value: filtered, updated_at_ms: Number(change.updated_at_ms) || Date.now() });
  }
  return pending;
}

export async function pushAllLocalData(): Promise<void> {
  const { domainKeys } = await import("@/lib/db/repositories");
  const { flushBusiness } = await import("@/lib/db/write");
  for (const key of domainKeys()) {
    const value = peekCommitted(key);
    if (value == null || isAbsentSyncValue(value)) continue;
    try {
      await flushBusiness(key, value);
    } catch (error) {
      console.warn("[cloudSync] SQL flush failed", key, error);
    }
  }
}

async function importCloudflareToSupabaseOnce(): Promise<void> {
  if (backend !== "supabase") return;
  if (!ERP_CLOUD_ORIGIN) return;
  if (localStorage.getItem(CLOUDFLARE_MIGRATED_KEY) === "supabase") return;

  try {
    const { data } = await db
      .from("erp_sync_kv")
      .select("storage_key")
      .eq("workspace_id", WORKSPACE_ID)
      .eq("storage_key", "erp_cf_migrated_v1")
      .maybeSingle();
    if (data?.storage_key) {
      Storage.prototype.setItem.call(nativeStorage() as Storage, CLOUDFLARE_MIGRATED_KEY, "supabase");
      return;
    }
  } catch {
    /* first-run probe may fail if the table is empty */
  }

  try {
    const { response, body } = await fetchJson(
      cacheBustUrl(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}&export=1`),
      undefined,
      20000,
    );
    const keys = response.ok && Array.isArray(body?.keys) ? (body.keys as SyncRow[]) : [];
    if (keys.length) {
      await pushKeysSupabase(
        keys
          .filter((row) => shouldSyncKey(row.storage_key))
          .map((row) => ({
            key: row.storage_key,
            value: String(row.value ?? ""),
            updated_at_ms: Number(row.updated_at_ms) || Date.now(),
          })),
      );
      console.info(`[cloudSync] copied ${keys.length} Cloudflare keys into Supabase`);
    }
  } catch (error) {
    console.warn("[cloudSync] Cloudflare export skipped", error);
  }

  try {
    await pushKeySupabase("erp_cf_migrated_v1", "1", Date.now());
  } catch {
    /* marker is best-effort */
  }
  Storage.prototype.setItem.call(nativeStorage() as Storage, CLOUDFLARE_MIGRATED_KEY, "supabase");
}

let markCloudHydrated: (ok: boolean) => void = () => undefined;
const cloudHydratePromise = new Promise<boolean>((resolve) => {
  markCloudHydrated = resolve;
});
let cloudHydrateStarted = false;

function settleCloudHydrate(ok: boolean) {
  cloudHydrateReady = true;
  if (ok && (!hasCloudSync() || lastPullSucceeded)) {
    initialHydrateOk = true;
    lastPullError = null;
  }
  if (!ok && !lastPullError) lastPullError = "تعذر تحميل البيانات";
  markCloudHydrated(ok);
  emitCloudHydrateEvent();
}

export function getCloudHydrateSnapshot() {
  return {
    started: cloudHydrateStarted,
    ready: cloudHydrateReady,
    ok: initialHydrateOk || lastPullSucceeded || (cloudHydrateReady && !hasCloudSync()),
    refreshing: Boolean(pullInFlight),
    error: initialHydrateOk ? null : lastPullError,
  };
}

export async function retryCloudHydrate(): Promise<void> {
  emitCloudHydrateEvent();
  try {
    const { startErpRealtime } = await import("@/lib/db/realtime");
    startErpRealtime();
    initialHydrateOk = true;
    lastPullSucceeded = true;
    lastPullError = null;
    cloudHydrateReady = true;
  } catch (error) {
    lastPullSucceeded = false;
    lastPullError = error instanceof Error ? error.message : "تعذر تحميل البيانات";
    cloudHydrateReady = true;
  }
  emitCloudHydrateEvent();
}

export function whenCloudHydrated(): Promise<boolean> {
  return cloudHydratePromise;
}

/** نفس الانتظار لكن الصفحة متقفش لو السحابة بطّأت */
export function whenCloudHydratedOrTimeout(ms = 4000): Promise<boolean> {
  return Promise.race([
    cloudHydratePromise,
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
  ]);
}

let cloudLivePromise: Promise<void> | null = null;

async function startCloudLive(): Promise<void> {
  if (cloudLivePromise) {
    await cloudLivePromise;
    return;
  }
  cloudLivePromise = (async () => {
    writeLastSeen(readLastSeen());
    await importCloudflareToSupabaseOnce();
    await pullCloudData(true);
    lastFullReconcileAt = Date.now();
    if (lastPullSucceeded) {
      writeLocalNative(AUTHORITY_EPOCH_KEY, String(AUTHORITY_EPOCH));
    }
    purgeRememberedLogin();
    if (rememberedLoginNeedsCloudWipe()) {
      try {
        await pushKey(LOGIN_REMEMBER_KEY, "", Date.now());
        await removeKey(LOGIN_REMEMBER_KEY);
        markRememberedLoginCloudWiped();
      } catch (error) {
        console.warn("[cloudSync] remembered login wipe failed", error);
      }
    }
    await ensureProductsResetAfterCloud();
    await flushQueues();
    installTabBroadcast();
    subscribeRealtime();
    startPolling();
    notifyRemoteChange();
    console.info(`[cloudSync] live sync via ${backendLabel} workspace=${WORKSPACE_ID}`);
  })();
  try {
    await cloudLivePromise;
  } catch (error) {
    cloudLivePromise = null;
    throw error;
  }
}

export async function resumeCloudSyncAfterLogin(): Promise<void> {
  try {
    await probeKvWriteFreeze();
    if (kvWritesFrozen()) dropFrozenKvOutbox();
    const { startErpRealtime } = await import("@/lib/db/realtime");
    startErpRealtime();
    committedHydrated = true;
    initialHydrateOk = true;
    lastPullSucceeded = true;
    backend = "supabase";
    emitCloudHydrateEvent();
  } catch (error) {
    console.warn("[cloudSync] SQL resume after login failed", error);
  }
}

export async function initializeCloudSync(): Promise<void> {
  if (cloudHydrateStarted) {
    await cloudHydratePromise;
    return;
  }
  cloudHydrateStarted = true;
  emitCloudHydrateEvent();
  try {
    installStorageCloudBridge();
    installLifecycleHooks();
    try {
      const epoch = Number(localStorage.getItem(AUTHORITY_EPOCH_KEY) || 0) || 0;
      await restoreDurableBackup({
        write: writeLocalWithoutCloudPush,
        skipKey: (key) => isBusinessDatasetKey(key) || (epoch >= AUTHORITY_EPOCH && shouldSyncKey(key)),
      });
    } catch (error) {
      console.warn("[cloudSync] durable restore failed", error);
    }
    try {
      const { isSeedDataDisabled } = await import("@/lib/systemDataBackup");
      if (!isSeedDataDisabled()) {
        const { recoverCatalogFromLocalBackup } = await import("@/lib/productCatalogStorage");
        recoverCatalogFromLocalBackup();
      }
    } catch {
      /* ignore */
    }
    purgeRememberedLogin();
    try {
      const { purgePoisonedHrCursor } = await import("@/lib/hrDirectFetch");
      await purgePoisonedHrCursor();
    } catch (error) {
      console.warn("[cloudSync] HR direct purge failed", error);
    }
    purgeDefaultSeedEmployeesFromStorage();
    purgeDefaultSeedCatalogFromStorage();
    applyMandatoryProductsReset();
    try {
      const { hydrateErpAccessToken } = await import("@/lib/erpAccessClient");
      hydrateErpAccessToken({ resumeCloud: false });
    } catch (error) {
      console.warn("[cloudSync] access token hydrate failed", error);
    }
    try {
      await probeKvWriteFreeze();
      if (kvWritesFrozen()) dropFrozenKvOutbox();
      const { startErpRealtime } = await import("@/lib/db/realtime");
      startErpRealtime();
      try {
        localStorage.setItem("erp_demo_data_cleared", "true");
      } catch {
        /* ignore */
      }
      committedHydrated = true;
      initialHydrateOk = true;
      lastPullSucceeded = true;
      backend = "supabase";
      settleCloudHydrate(true);
      return;
    } catch (error) {
      console.warn("[cloudSync] SQL realtime failed", error);
      backend = "supabase";
      lastPullSucceeded = false;
      lastPullError = error instanceof Error ? error.message : "تعذر تحميل البيانات";
      settleCloudHydrate(false);
      return;
    }
  } catch (error) {
    console.warn("[cloudSync] initialize failed", error);
    settleCloudHydrate(false);
  }
}

export const ERP_CLOUD_SYNC_EVENT = SYNC_EVENT;
