import { supabase } from "@/integrations/supabase/client";
import { durableSet, restoreDurableBackup } from "@/lib/durableLocalBackup";
import { ERP_CLOUD_ORIGIN, ERP_SYNC_API_URL } from "@/lib/cloudEndpoints";
import { EMPTY_ARRAY_KEYS, isPreservedWipeKey, listHrWipeKeys } from "@/lib/systemDataBackup";
import { compactStorageValue, isQuotaExceededError, reclaimLocalStorageSpace, warnQuotaOnce } from "@/lib/localStorageQuota";
import {
  ERP_SYNC_TOMBSTONE_KEY,
  PAYROLL_SHEET_REMOVED_SYNC_KEY,
  applyTombstonesToValue,
  isAbsentSyncValue,
  mergeSyncValues,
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
const POLL_MS = 4_000;
const POLL_MS_WHEN_SOCKET = 8_000;
const FULL_RECONCILE_MS = 60_000;
const PUSH_DEBOUNCE_MS = 180;
const DEFERRED_HOLD_SAFETY_MS = 90_000;
const DEFERRED_SYNC_KEYS = new Set([
  "erp_payroll_v1",
  "erp_payroll_runs_v1",
  "erp_payroll_sheet_layout_v1",
  "erp_payroll_sheet_removed_v1",
  "erp_payroll_column_labels_v1",
]);
const SOCKET_PING_MS = 20_000;
const BROADCAST_CHANNEL_NAME = "erp-cloud-sync-v1";

/** مفاتيح لا تُزامَن — خاصة بالجهاز أو داخلية */
const EXCLUDED_KEYS = new Set([
  "erp_demo_session",
  "erp_payroll_demo_bundle_v1",
  "erp_cloud_sync_meta_v1",
  "erp_cloud_sync_last_seen_v1",
  "erp_cloud_sync_outbox_v1",
  "erp_cloudflare_migrated_v1",
  "erp_system_data_wiped",
  "erp_demo_data_cleared",
  "erp_demo_data_enabled",
  "erp_client_ready_v2",
  "erp_low_stock_notified_v1",
  "erp_ai_learning_v1",
]);

type SyncMeta = Record<string, number>;
type SyncRow = { storage_key: string; value: string; updated_at_ms: number };
type SyncBackend = "api" | "supabase" | "none";
type PendingChange =
  | { kind: "set"; value: string; updated_at_ms: number }
  | { kind: "remove"; updated_at_ms: number };

let bridgeInstalled = false;
let applyingRemote = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let backend: SyncBackend = "none";
let backendLabel = "none";
const pushQueue = new Map<string, string>();
const removeQueue = new Set<string>();
let realtimeReady = false;
let lifecycleReady = false;
let lastFullReconcileAt = 0;
let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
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
let realtimePostgresChanges = true;
let realtimeGen = 0;
let pullDebounce: ReturnType<typeof setTimeout> | null = null;
let lastRemoteKeysAt = 0;
const lastRemoteKeys = new Set<string>();

function markRecentRemoteKeys(keys: string[]) {
  lastRemoteKeysAt = Date.now();
  lastRemoteKeys.clear();
  for (const key of keys) {
    if (key) lastRemoteKeys.add(key);
  }
}

function recentlyAppliedRemoteKeys(keys?: string[]) {
  if (Date.now() - lastRemoteKeysAt > 1500) return false;
  if (!keys?.length) return lastRemoteKeys.size > 0;
  return keys.every((key) => lastRemoteKeys.has(key));
}

function schedulePull(full = false) {
  if (full) {
    if (pullDebounce) {
      clearTimeout(pullDebounce);
      pullDebounce = null;
    }
    void pullCloudData(true);
    return;
  }
  if (pullDebounce) clearTimeout(pullDebounce);
  pullDebounce = setTimeout(() => {
    pullDebounce = null;
    void pullCloudData(false);
  }, 200);
}

export function nextRealtimeBackoffMs(failCount: number): number {
  return Math.min(1500 * 2 ** Math.min(Math.max(failCount, 0), 5), 30000);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export function hasCloudSync(): boolean {
  return backend !== "none";
}

export function getCloudSyncStatus() {
  return {
    active: hasCloudSync(),
    backend: backendLabel,
    workspace: WORKSPACE_ID,
    realtime: realtimeReady,
    pollMs: POLL_MS,
  };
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
    ...(extra || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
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
    const raw = localStorage.getItem(META_KEY);
    return raw ? (JSON.parse(raw) as SyncMeta) : {};
  } catch {
    return {};
  }
}

function writeMeta(meta: SyncMeta) {
  Storage.prototype.setItem.call(localStorage, META_KEY, JSON.stringify(meta));
}

function readOutbox(): Record<string, PendingChange> {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PendingChange>) : {};
  } catch {
    return {};
  }
}

function writeOutbox(outbox: Record<string, PendingChange>) {
  try {
    const keys = Object.keys(outbox);
    const trimmed =
      keys.length > 40
        ? Object.fromEntries(
            [
              ...keys.filter((key) => !DEFERRED_SYNC_KEYS.has(key)).slice(-40),
              ...keys.filter((key) => DEFERRED_SYNC_KEYS.has(key)),
            ].map((key) => [key, outbox[key]]),
          )
        : outbox;
    Storage.prototype.setItem.call(localStorage, OUTBOX_KEY, JSON.stringify(trimmed));
  } catch {
    try {
      Storage.prototype.removeItem.call(localStorage, OUTBOX_KEY);
    } catch {
      /* quota already exhausted */
    }
  }
}

function persistSet(key: string, value: string, updatedAtMs: number) {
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

function readLastSeen(): number {
  return Number(localStorage.getItem(LAST_SEEN_KEY) || 0) || 0;
}

function writeLastSeen(ts: number) {
  Storage.prototype.setItem.call(localStorage, LAST_SEEN_KEY, String(ts));
}

function touchMeta(key: string, ts = Date.now()) {
  const meta = readMeta();
  meta[key] = ts;
  writeMeta(meta);
}

function shouldSyncKey(key: string): boolean {
  return key.startsWith("erp_") && !EXCLUDED_KEYS.has(key);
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
  return mergeSyncValues(local, cloud, storageKey, tombstones ?? readTombstones(), preferred);
}

function stripLocalArraysWithTombstones(tombstones: TombstoneMap): boolean {
  let changed = false;
  const outbox = readOutbox();
  let outboxChanged = false;
  for (const storageKey of Object.keys(tombstones)) {
    if (!storageKey || storageKey === ERP_SYNC_TOMBSTONE_KEY) continue;
    const raw = localStorage.getItem(storageKey);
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
  if (supabaseConfigured()) {
    try {
      const { error } = await db.from("erp_sync_kv").select("storage_key").eq("workspace_id", WORKSPACE_ID).limit(1);
      if (!error) {
        backendLabel = "supabase";
        return "supabase";
      }
      console.warn("[cloudSync] supabase probe failed", error);
    } catch (error) {
      console.warn("[cloudSync] supabase probe failed", error);
    }
  }

  backendLabel = "none";
  return "none";
}

async function pushKeySupabase(key: string, value: string, updatedAtMs = Date.now()) {
  const saved = await pushKeysSupabase([{ key, value, updated_at_ms: updatedAtMs }]);
  if (!saved.length) throw new Error(`supabase push failed for ${key}`);
}

async function pushKeysSupabase(rows: Array<{ key: string; value: string; updated_at_ms: number }>): Promise<SyncRow[]> {
  if (!rows.length) return [];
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

async function pushKeyApi(key: string, value: string, updatedAtMs = Date.now()): Promise<SyncRow | null> {
  const response = await fetch(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}`, {
    method: "PUT",
    headers: apiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ key, value, updated_at_ms: updatedAtMs }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body?.ok === false) {
    throw new Error(body?.error || `push failed (${response.status})`);
  }
  return Array.isArray(body?.keys) ? (body.keys[0] as SyncRow | undefined) ?? null : null;
}

async function pushKeysApi(rows: Array<{ key: string; value: string; updated_at_ms: number }>): Promise<SyncRow[]> {
  if (!rows.length) return [];
  const response = await fetch(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}`, {
    method: "POST",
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
  return Array.isArray(body?.keys) ? (body.keys as SyncRow[]) : [];
}

async function removeKeySupabase(_key: string) {
  /* Cloud rows are never deleted */
}

async function removeKeyApi(key: string) {
  await pushKeyApi(key, "", Date.now());
}

async function pushKey(key: string, value: string, updatedAtMs = Date.now()): Promise<SyncRow | null> {
  if (backend === "supabase") await pushKeySupabase(key, value, updatedAtMs);
  else if (backend === "api") return pushKeyApi(key, value, updatedAtMs);
  return null;
}

async function removeKey(key: string) {
  if (backend === "supabase") await removeKeySupabase(key);
  else if (backend === "api") await removeKeyApi(key);
}

async function fetchCloudVersion(): Promise<number> {
  if (backend !== "api" && backend !== "supabase") return 0;
  try {
    const url =
      backend === "api"
        ? `${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}&meta=1`
        : `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/erp_sync_kv?select=updated_at_ms&workspace_id=eq.${encodeURIComponent(WORKSPACE_ID)}&order=updated_at_ms.desc&limit=1`;
    const { response, body } = await fetchJson(
      url,
      backend === "supabase"
        ? {
            headers: {
              apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
              Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
            },
          }
        : undefined,
      4000
    );
    if (!response.ok) return 0;
    if (backend === "api") return Number(body?.updated_at_ms) || 0;
    const rows = Array.isArray(body) ? body : [];
    return Number(rows[0]?.updated_at_ms) || 0;
  } catch {
    return 0;
  }
}

async function fetchCloudRows(incremental = true): Promise<SyncRow[]> {
  if (backend === "supabase") {
    const since = incremental ? readLastSeen() : 0;
    let query = db
      .from("erp_sync_kv")
      .select("storage_key,value,updated_at_ms")
      .eq("workspace_id", WORKSPACE_ID);
    if (since > 0) query = query.gt("updated_at_ms", since);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []) as SyncRow[];
  }

  if (backend === "api") {
    const since = incremental ? readLastSeen() : 0;
    const url = `${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}${since > 0 ? `&since=${since}` : ""}`;
    const response = await fetch(url, { headers: apiHeaders() });
    if (!response.ok) throw new Error(`pull failed (${response.status})`);
    const body = await response.json();
    const rows = Array.isArray(body?.keys) ? body.keys : [];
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

async function flushQueues() {
  if (!hasCloudSync()) return;
  const committedKeys = new Set<string>();
  const pending = readOutbox();
  const pushes = new Map(pushQueue);
  const removes = new Set(removeQueue);
  for (const [key, change] of Object.entries(pending)) {
    if (change.kind === "set") {
      pushes.set(key, change.value);
      removes.delete(key);
    } else {
      removes.add(key);
      pushes.delete(key);
    }
  }
  const { heldPushes, heldRemoves } = partitionHeldKeys(pushes, removes);
  pushQueue.clear();
  removeQueue.clear();
  for (const [key, value] of heldPushes) pushQueue.set(key, value);
  for (const key of heldRemoves) removeQueue.add(key);

  for (const key of removes) {
    try {
      await removeKey(key);
      clearPersistedChanges([key]);
      committedKeys.add(key);
    } catch (error) {
      console.warn("[cloudSync] remove failed", key, error);
      removeQueue.add(key);
    }
  }

  if (backend === "supabase" && pushes.size > 1) {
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
      for (const key of pushes.keys()) committedKeys.add(key);
      await broadcastCommittedKeys(committedKeys);
      return;
    } catch (error) {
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
      for (const key of pushes.keys()) committedKeys.add(key);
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
    } catch (error) {
      console.warn("[cloudSync] push failed", key, error);
      pushQueue.set(key, value);
    }
  }
  await broadcastCommittedKeys(committedKeys);
}

function scheduleFlush(delay = PUSH_DEBOUNCE_MS) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    void flushQueues();
  }, delay);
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
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  if (deferredHold === 0) applyDeferredRemoteRows();
  await flushQueues();
}

export function queueCloudPush(key: string, value: string) {
  if (applyingRemote || !shouldSyncKey(key)) return;
  const updatedAtMs = Date.now();
  touchMeta(key, updatedAtMs);
  persistSet(key, value, updatedAtMs);
  pushQueue.set(key, value);
  removeQueue.delete(key);
  if (DEFERRED_SYNC_KEYS.has(key) && deferredHold > 0) return;
  scheduleFlush();
}

function queueCloudRemove(key: string) {
  if (applyingRemote || !shouldSyncKey(key)) return;
  const updatedAtMs = Date.now();
  touchMeta(key, updatedAtMs);
  persistRemove(key, updatedAtMs);
  removeQueue.add(key);
  pushQueue.delete(key);
  if (DEFERRED_SYNC_KEYS.has(key) && deferredHold > 0) return;
  scheduleFlush();
}

function notifyRemoteChange() {
  window.dispatchEvent(new Event(SYNC_EVENT));
  window.dispatchEvent(new Event("erp-catalog-updated"));
  if (suppressTabBroadcast) return;
  try {
    if (!tabBroadcast) tabBroadcast = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    tabBroadcast.postMessage({ type: "sync", at: Date.now() });
  } catch {
    /* BroadcastChannel may be unavailable */
  }
}

function writeLocalProtected(key: string, value: string) {
  const stored = value === "" ? "" : compactStorageValue(key, value);
  try {
    if (stored === "") Storage.prototype.removeItem.call(localStorage, key);
    else Storage.prototype.setItem.call(localStorage, key, stored);
  } catch (error) {
    if (isQuotaExceededError(error)) {
      warnQuotaOnce(key, error);
      reclaimLocalStorageSpace();
      try {
        if (stored === "") Storage.prototype.removeItem.call(localStorage, key);
        else Storage.prototype.setItem.call(localStorage, key, compactStorageValue(key, stored));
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
  void durableSet(key, stored);
}

async function broadcastCommittedKeys(keys: Iterable<string>) {
  // Cloudflare Durable Objects broadcast only after the durable write commits.
  if (backendLabel === "cloudflare-do") return;
  if (!realtimeChannel || !realtimeReady) return;
  const changedKeys = [...new Set(keys)];
  if (!changedKeys.length) return;
  const result = await realtimeChannel.send({
    type: "broadcast",
    event: "sync",
    payload: { workspace: WORKSPACE_ID, keys: changedKeys, committed_at: Date.now() },
  });
  if (result !== "ok") console.warn("[cloudSync] realtime broadcast was not acknowledged", result);
}

function discardPending(key: string) {
  clearPersistedChanges([key]);
  pushQueue.delete(key);
  removeQueue.delete(key);
}

function keepPendingSet(key: string, value: string, updatedAtMs: number) {
  const outbox = readOutbox();
  outbox[key] = { kind: "set", value, updated_at_ms: updatedAtMs };
  writeOutbox(outbox);
  pushQueue.set(key, value);
  removeQueue.delete(key);
}

function applyRemoteValue(key: string, value: string, updatedAtMs: number) {
  if (!shouldSyncKey(key)) return;
  applyRemoteRows([{ storage_key: key, value, updated_at_ms: updatedAtMs }]);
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
  try {
    if (tombstoneRow && shouldSyncKey(ERP_SYNC_TOMBSTONE_KEY)) {
      const remoteTs = Number(tombstoneRow.updated_at_ms) || 0;
      const merged = mergeTombstoneMaps(tombstones, parseTombstoneMap(tombstoneRow.value));
      const nextValue = stringifyTombstoneMap(merged);
      const localVal = localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY);
      if (nextValue !== localVal) {
        writeLocalProtected(ERP_SYNC_TOMBSTONE_KEY, nextValue);
        changed = true;
      }
      tombstones = merged;
      meta[ERP_SYNC_TOMBSTONE_KEY] = Math.max(remoteTs, meta[ERP_SYNC_TOMBSTONE_KEY] || 0);
      discardPending(ERP_SYNC_TOMBSTONE_KEY);
    }

    if (stripLocalArraysWithTombstones(tombstones)) changed = true;

    for (const row of incoming) {
      if (!shouldSyncKey(row.storage_key)) continue;
      if (row.storage_key === ERP_SYNC_TOMBSTONE_KEY) continue;
      const remoteValue = row.value ?? "";
      const remoteTs = Number(row.updated_at_ms) || 0;
      const localTs = meta[row.storage_key] || 0;
      const pending = readOutbox()[row.storage_key];
      const localVal = pending?.kind === "set" ? pending.value : localStorage.getItem(row.storage_key);
      const structuredMerge =
        row.storage_key !== PAYROLL_SHEET_REMOVED_SYNC_KEY &&
        Boolean(
          localVal?.trim().startsWith("[") ||
            String(remoteValue).trim().startsWith("[") ||
            localVal?.trim().startsWith("{") ||
            String(remoteValue).trim().startsWith("{"),
        );

      const localNewer = Boolean(
        (pending && pending.updated_at_ms > remoteTs) ||
          (!pending && localTs > remoteTs),
      );

      if (!structuredMerge && ((pending && pending.updated_at_ms > remoteTs) || remoteTs < localTs)) continue;

      if (remoteValue === localVal || (remoteValue === "" && localVal === null)) {
        meta[row.storage_key] = Math.max(remoteTs, localTs);
        if (pending && remoteTs >= pending.updated_at_ms) discardPending(row.storage_key);
        continue;
      }

      const nextValue = compactStorageValue(
        row.storage_key,
        mergeValues(localVal, remoteValue, row.storage_key, tombstones, localNewer ? "left" : "right") ??
          (localNewer && localVal != null ? localVal : remoteValue),
      );
      const remoteStripped = applyTombstonesToValue(row.storage_key, remoteValue || "[]", tombstones);
      const hasLocalExtras = structuredMerge && nextValue !== remoteStripped;

      if (nextValue !== localVal) {
        writeLocalProtected(row.storage_key, nextValue);
        changed = true;
      }
      meta[row.storage_key] = Math.max(remoteTs, localTs, pending?.updated_at_ms || 0);

      if (hasLocalExtras || (pending && pending.updated_at_ms > remoteTs)) {
        keepPendingSet(row.storage_key, nextValue, Math.max(pending?.updated_at_ms || 0, Date.now()));
      } else {
        discardPending(row.storage_key);
      }
    }
    writeMeta(meta);
    bumpLastSeen(incoming);
    markRecentRemoteKeys(incoming.map((row) => row.storage_key));
    if (changed) notifyRemoteChange();
    return changed;
  } finally {
    applyingRemote = false;
    suppressTabBroadcast = false;
  }
}

export async function pullCloudData(full = false): Promise<void> {
  if (!hasCloudSync()) return;
  if (pullInFlight) {
    pullAgain = Boolean(pullAgain) || full;
    await pullInFlight;
    return;
  }
  const run = (async () => {
    try {
      const rows = await fetchCloudRows(!full);
      applyRemoteRows(rows, full);

      if (!full) {
        const version = await fetchCloudVersion();
        if (version > readLastSeen()) {
          const all = await fetchCloudRows(false);
          applyRemoteRows(all, true);
        }
      }

      if (full) {
        const meta = readMeta();
        for (let i = 0; i < localStorage.length; i += 1) {
          const key = localStorage.key(i);
          if (!key || !shouldSyncKey(key)) continue;
          const localTs = meta[key] || 0;
          const cloudRow = rows.find((r) => r.storage_key === key);
          const cloudTs = cloudRow ? Number(cloudRow.updated_at_ms) || 0 : 0;
          const value = localStorage.getItem(key);
          if (value === null || isEmptyValue(value)) continue;
          if (localTs <= cloudTs) continue;
          const filtered = applyTombstonesToValue(key, value, readTombstones());
          await pushKey(key, filtered, localTs || Date.now());
        }
      }
    } catch (error) {
      console.warn("[cloudSync] pull failed", error);
    } finally {
      applyingRemote = false;
    }
  })();
  pullInFlight = run;
  try {
    await run;
  } finally {
    if (pullInFlight === run) pullInFlight = null;
    if (pullAgain !== null) {
      const again = pullAgain;
      pullAgain = null;
      void pullCloudData(again);
    }
  }
}

export async function wipeCloudData(): Promise<void> {
  await pushEmptyOperationalKeys();
}

export async function pushEmptyHrKeys(): Promise<void> {
  if (!hasCloudSync()) return;
  const ts = Date.now();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];
  for (const key of listHrWipeKeys()) {
    if (!shouldSyncKey(key)) continue;
    const value = localStorage.getItem(key);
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
    const value = localStorage.getItem(key) ?? "[]";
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
  if (realtimeChannel) return;

  let channel = supabase
    .channel(`erp-sync-${WORKSPACE_ID}-${++realtimeGen}`, { config: { broadcast: { ack: true, self: false } } })
    .on("broadcast", { event: "sync" }, ({ payload }) => {
      if (payload?.workspace !== WORKSPACE_ID) return;
      const keys = Array.isArray(payload?.keys) ? payload.keys.map(String) : [];
      if (recentlyAppliedRemoteKeys(keys)) return;
      schedulePull(false);
    });

  if (backendLabel === "supabase" && realtimePostgresChanges) {
    channel = channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "erp_sync_kv",
        filter: `workspace_id=eq.${WORKSPACE_ID}`,
      },
      (payload) => {
        const row = (payload.new || payload.old) as {
          storage_key?: string;
          value?: string;
          updated_at_ms?: number;
        } | null;
        if (!row?.storage_key) return;
        if (payload.eventType === "DELETE") return;
        if (typeof row.value === "string") {
          applyRemoteValue(row.storage_key, row.value, Number(row.updated_at_ms) || Date.now());
        }
      }
    );
  }

  realtimeChannel = channel;
  channel.subscribe((status) => {
    if (realtimeChannel !== channel) return;
    if (status === "SUBSCRIBED") {
      realtimeReady = true;
      realtimeFailCount = 0;
      return;
    }
    if (status !== "CHANNEL_ERROR" && status !== "TIMED_OUT" && status !== "CLOSED") return;
    realtimeReady = false;
    realtimeFailCount += 1;
    if (realtimeFailCount >= 2) realtimePostgresChanges = false;
    console.warn(`[cloudSync] realtime ${status.toLowerCase()}; polling remains active`);
    realtimeChannel = null;
    try {
      void supabase.removeChannel(channel);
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
    void pullCloudData(false);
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
      void pullCloudData(false);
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
  return realtimeReady ? POLL_MS_WHEN_SOCKET : POLL_MS;
}

function startPolling() {
  if (pollTimer || backend === "none") return;
  const tick = async () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - lastFullReconcileAt >= FULL_RECONCILE_MS) {
      lastFullReconcileAt = Date.now();
      await pullCloudData(true);
      return;
    }
    if (realtimeReady) {
      const version = await fetchCloudVersion();
      if (version > readLastSeen()) await pullCloudData(false);
      return;
    }
    await pullCloudData(false);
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
    void pullCloudData(true);
  });
}

function installTabBroadcast() {
  if (tabBroadcast || typeof BroadcastChannel === "undefined") return;
  try {
    tabBroadcast = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    tabBroadcast.addEventListener("message", (event) => {
      const data = event.data as { type?: string } | null;
      if (data?.type && data.type !== "sync") return;
      schedulePull(false);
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

  const proto = Storage.prototype;
  const originalSetItem = proto.setItem;
  const originalGetItem = proto.getItem;
  const originalRemoveItem = proto.removeItem;

  proto.setItem = function setItem(key: string, value: string) {
    let stored = this === localStorage ? compactStorageValue(key, value) : value;
    if (this === localStorage && shouldSyncKey(key) && !applyingRemote && key !== ERP_SYNC_TOMBSTONE_KEY) {
      const previous = originalGetItem.call(this, key);
      const prepared = prepareStoredArrayValue(key, previous, stored, readTombstones());
      stored = compactStorageValue(key, prepared.value);
      if (prepared.tombstonesChanged) {
        const tombstoneJson = stringifyTombstoneMap(prepared.tombstones);
        originalSetItem.call(this, ERP_SYNC_TOMBSTONE_KEY, tombstoneJson);
        void durableSet(ERP_SYNC_TOMBSTONE_KEY, tombstoneJson);
        queueCloudPush(ERP_SYNC_TOMBSTONE_KEY, tombstoneJson);
      }
    }
    try {
      originalSetItem.call(this, key, stored);
    } catch (error) {
      if (this !== localStorage || !isQuotaExceededError(error)) throw error;
      warnQuotaOnce(key, error);
      reclaimLocalStorageSpace(
        (k) => originalRemoveItem.call(localStorage, k),
        (k, v) => originalSetItem.call(localStorage, k, v),
      );
      stored = compactStorageValue(key, stored);
      try {
        originalSetItem.call(this, key, stored);
      } catch (retry) {
        warnQuotaOnce(key, retry);
        return;
      }
    }
    if (this === localStorage) {
      if (shouldSyncKey(key)) void durableSet(key, stored);
      queueCloudPush(key, stored);
    }
  };

  proto.removeItem = function removeItem(key: string) {
    originalRemoveItem.call(this, key);
    if (this === localStorage) queueCloudRemove(key);
  };
}

export async function pushAllLocalData(): Promise<void> {
  if (!hasCloudSync()) return;

  const meta = readMeta();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];

  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || !shouldSyncKey(key)) continue;
    const value = localStorage.getItem(key);
    if (value === null || isAbsentSyncValue(value)) continue;
    if (value.trim() === "[]" || value.trim() === "{}") continue;
    const filtered = applyTombstonesToValue(key, value, readTombstones());
    const localTs = meta[key] || Date.now();
    pending.push({ key, value: filtered, updated_at_ms: localTs });
  }

  if (!pending.length) return;

  if (backend === "supabase" && pending.length > 1) {
    try {
      const savedRows = await pushKeysSupabase(pending);
      bumpLastSeen(savedRows);
      for (const row of savedRows) touchMeta(row.storage_key, Number(row.updated_at_ms) || Date.now());
      return;
    } catch (error) {
      console.warn("[cloudSync] supabase batch initial push failed", error);
    }
  }

  if (backend === "api" && pending.length > 1) {
    try {
      const savedRows = await pushKeysApi(pending);
      bumpLastSeen(savedRows);
      for (const row of savedRows) touchMeta(row.storage_key, Number(row.updated_at_ms) || Date.now());
      return;
    } catch (error) {
      console.warn("[cloudSync] batch initial push failed", error);
    }
  }

  for (const row of pending) {
    try {
      await pushKey(row.key, row.value, row.updated_at_ms);
    } catch (error) {
      console.warn("[cloudSync] initial push failed", row.key, error);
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
      Storage.prototype.setItem.call(localStorage, CLOUDFLARE_MIGRATED_KEY, "supabase");
      return;
    }
  } catch {
    /* first-run probe may fail if the table is empty */
  }

  try {
    const { response, body } = await fetchJson(
      `${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}&export=1`,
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
  Storage.prototype.setItem.call(localStorage, CLOUDFLARE_MIGRATED_KEY, "supabase");
}

export async function initializeCloudSync(): Promise<void> {
  installStorageCloudBridge();
  installLifecycleHooks();
  try {
    await restoreDurableBackup();
  } catch (error) {
    console.warn("[cloudSync] durable restore failed", error);
  }
  backend = await detectBackend();
  if (!hasCloudSync()) {
    console.warn("[cloudSync] cloud sync unavailable — data stays on this device only");
    return;
  }
  await importCloudflareToSupabaseOnce();
  await pullCloudData(false);
  await flushQueues();
  await pushAllLocalData();
  installTabBroadcast();
  subscribeRealtime();
  startPolling();
  notifyRemoteChange();
  console.info(`[cloudSync] live sync via ${backendLabel} workspace=${WORKSPACE_ID}`);
}

export const ERP_CLOUD_SYNC_EVENT = SYNC_EVENT;
