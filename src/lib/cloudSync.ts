import { supabase } from "@/integrations/supabase/client";
import { durableSet, restoreDurableBackup } from "@/lib/durableLocalBackup";
import { ERP_SYNC_API_URL } from "@/lib/cloudEndpoints";
import { EMPTY_ARRAY_KEYS, isPreservedWipeKey } from "@/lib/systemDataBackup";

const WORKSPACE_ID = import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
const META_KEY = "erp_cloud_sync_meta_v1";
const LAST_SEEN_KEY = "erp_cloud_sync_last_seen_v1";
const OUTBOX_KEY = "erp_cloud_sync_outbox_v1";
const CLOUDFLARE_MIGRATED_KEY = "erp_cloudflare_migrated_v1";
const SYNC_EVENT = "erp-cloud-data-updated";
const POLL_MS = 2_000;
const FULL_RECONCILE_MS = 30_000;
const PUSH_DEBOUNCE_MS = 50;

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
let pollTimer: ReturnType<typeof setInterval> | null = null;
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
  Storage.prototype.setItem.call(localStorage, OUTBOX_KEY, JSON.stringify(outbox));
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

function isEmptyValue(value?: string | null): boolean {
  if (value == null) return true;
  const text = String(value).trim();
  if (!text || text === "[]" || text === "{}" || text === "null") return true;
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.length === 0;
    if (parsed && typeof parsed === "object") return Object.keys(parsed).length === 0;
  } catch {
    /* keep string */
  }
  return false;
}

function itemKey(item: unknown, index: number): string {
  if (item && typeof item === "object") {
    const row = item as Record<string, unknown>;
    const id = row.id ?? row.sku ?? row.code ?? row.key ?? row.invoiceId ?? row.productId;
    if (id != null && String(id)) return String(id);
  }
  return `anon:${index}:${JSON.stringify(item)}`;
}

const LOGIN_FIELDS = ["loginEmail", "loginPassword", "loginPasswordHash"] as const;

function mergeRecord(localRow: Record<string, unknown>, cloudRow: Record<string, unknown>): Record<string, unknown> {
  const merged = { ...localRow, ...cloudRow };
  for (const field of LOGIN_FIELDS) {
    const left = String(localRow[field] ?? "").trim();
    const right = String(cloudRow[field] ?? "").trim();
    if (!right && left) merged[field] = localRow[field];
  }
  for (const field of ["imageUrl", "imageUrl2"] as const) {
    const left = String(localRow[field] || "");
    const right = String(cloudRow[field] || "");
    if (right.startsWith("http")) merged[field] = right;
    else if (left.startsWith("http") && right.startsWith("data:")) merged[field] = left;
  }
  return merged;
}

function mergeValues(local: string | null, cloud: string | null): string | null {
  if (isEmptyValue(cloud)) return local;
  if (isEmptyValue(local)) return cloud;
  try {
    const a = JSON.parse(local as string);
    const b = JSON.parse(cloud as string);
    if (Array.isArray(a) && Array.isArray(b)) {
      const map = new Map<string, unknown>();
      a.forEach((item, i) => map.set(itemKey(item, i), item));
      b.forEach((item, i) => {
        const key = itemKey(item, i);
        const prev = map.get(key);
        if (prev && typeof prev === "object" && item && typeof item === "object") {
          map.set(key, mergeRecord(prev as Record<string, unknown>, item as Record<string, unknown>));
        } else if (!map.has(key)) {
          map.set(key, item);
        }
      });
      return JSON.stringify([...map.values()]);
    }
  } catch {
    /* not mergeable */
  }
  return cloud;
}

async function detectBackend(): Promise<SyncBackend> {
  try {
    const { response, body } = await fetchJson(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}&meta=1`);
    if (response.ok && body?.ok !== false) {
      backendLabel = String(body?.backend || "api");
      return "api";
    }
  } catch (error) {
    console.warn("[cloudSync] api probe failed", error);
  }

  backendLabel = "none";
  return "none";
}

async function pushKeySupabase(key: string, value: string, updatedAtMs = Date.now()) {
  const { error } = await db.from("erp_sync_kv").upsert(
    {
      workspace_id: WORKSPACE_ID,
      storage_key: key,
      value,
      updated_at_ms: updatedAtMs,
      updated_at: new Date(updatedAtMs).toISOString(),
    },
    { onConflict: "workspace_id,storage_key" }
  );
  if (error) throw error;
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
  pushQueue.clear();
  removeQueue.clear();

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

export function queueCloudPush(key: string, value: string) {
  if (applyingRemote || !shouldSyncKey(key)) return;
  const updatedAtMs = Date.now();
  touchMeta(key, updatedAtMs);
  persistSet(key, value, updatedAtMs);
  pushQueue.set(key, value);
  removeQueue.delete(key);
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    void flushQueues();
  }, PUSH_DEBOUNCE_MS);
}

function queueCloudRemove(key: string) {
  if (applyingRemote || !shouldSyncKey(key)) return;
  const updatedAtMs = Date.now();
  touchMeta(key, updatedAtMs);
  persistRemove(key, updatedAtMs);
  removeQueue.add(key);
  pushQueue.delete(key);
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void flushQueues(), PUSH_DEBOUNCE_MS);
}

function notifyRemoteChange() {
  window.dispatchEvent(new Event(SYNC_EVENT));
  window.dispatchEvent(new Event("erp-catalog-updated"));
}

function writeLocalProtected(key: string, value: string) {
  if (value === "") Storage.prototype.removeItem.call(localStorage, key);
  else Storage.prototype.setItem.call(localStorage, key, value);
  void durableSet(key, value);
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

function applyRemoteValue(key: string, value: string, updatedAtMs: number) {
  if (!shouldSyncKey(key)) return;
  if (readOutbox()[key]) return;
  const localVal = localStorage.getItem(key);
  if (value === localVal || (value === "" && localVal === null)) return;
  const localTs = readMeta()[key] || 0;
  if (updatedAtMs < localTs) return;

  applyingRemote = true;
  try {
    writeLocalProtected(key, mergeValues(localVal, value) ?? value);
    touchMeta(key, Math.max(updatedAtMs, localTs));
    notifyRemoteChange();
  } finally {
    applyingRemote = false;
  }
}

function applyRemoteRows(rows: SyncRow[], _forceRemote = false): boolean {
  if (!rows.length) return false;

  let changed = false;
  const meta = readMeta();

  applyingRemote = true;
  try {
    for (const row of rows) {
      if (!shouldSyncKey(row.storage_key)) continue;
      if (readOutbox()[row.storage_key]) continue;
      const localVal = localStorage.getItem(row.storage_key);
      const remoteValue = row.value ?? "";
      const remoteTs = Number(row.updated_at_ms) || 0;
      const localTs = meta[row.storage_key] || 0;
      // حتى في التوفيق الكامل: لا نمسح بيانات محلية أحدث (حساب دخول موظف جديد مثلاً)
      if (remoteTs < localTs) continue;
      if (remoteValue === localVal || (remoteValue === "" && localVal === null)) {
        meta[row.storage_key] = Math.max(remoteTs, localTs);
        continue;
      }
      const nextValue = mergeValues(localVal, remoteValue) ?? remoteValue;
      writeLocalProtected(row.storage_key, nextValue);
      meta[row.storage_key] = Math.max(remoteTs, localTs);
      changed = true;
    }
  } finally {
    applyingRemote = false;
  }

  writeMeta(meta);
  bumpLastSeen(rows);
  if (changed) notifyRemoteChange();
  return changed;
}

export async function pullCloudData(full = false): Promise<void> {
  if (!hasCloudSync()) return;

  applyingRemote = true;
  try {
    const rows = await fetchCloudRows(!full);
    applyRemoteRows(rows, full);

    if (full) {
      const meta = readMeta();
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || !shouldSyncKey(key)) continue;
        const localTs = meta[key] || 0;
        const cloudRow = rows.find((r) => r.storage_key === key);
        const cloudTs = cloudRow ? Number(cloudRow.updated_at_ms) || 0 : 0;
        const value = localStorage.getItem(key);
        if (value !== null && !isEmptyValue(value) && (localTs > cloudTs || isEmptyValue(cloudRow?.value))) {
          await pushKey(key, value, localTs || Date.now());
        }
      }
    }
  } catch (error) {
    console.warn("[cloudSync] pull failed", error);
  } finally {
    applyingRemote = false;
  }
}

export async function wipeCloudData(): Promise<void> {
  await pushEmptyOperationalKeys();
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

function subscribeRealtime() {
  if (backendLabel === "cloudflare-do") {
    subscribeCloudflareRealtime();
    return;
  }
  if (realtimeChannel) return;

  let channel = supabase
    .channel(`erp-sync-${WORKSPACE_ID}`, { config: { broadcast: { ack: true, self: false } } })
    .on("broadcast", { event: "sync" }, ({ payload }) => {
      if (payload?.workspace !== WORKSPACE_ID) return;
      void pullCloudData(true);
    });

  if (backendLabel === "supabase") {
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
      realtimeReady = status === "SUBSCRIBED";
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn(`[cloudSync] realtime ${status.toLowerCase()}; polling remains active`);
      }
  });
  return () => {
    supabase.removeChannel(channel);
    realtimeChannel = null;
    realtimeReady = false;
  };
}

function subscribeCloudflareRealtime() {
  if (cloudSocket && cloudSocket.readyState <= WebSocket.OPEN) return;
  if (cloudSocketReconnect) {
    clearTimeout(cloudSocketReconnect);
    cloudSocketReconnect = null;
  }

  const socketUrl = new URL(`${apiBase()}/ws`);
  socketUrl.protocol = socketUrl.protocol === "https:" ? "wss:" : "ws:";
  socketUrl.searchParams.set("workspace", WORKSPACE_ID);
  const socket = new WebSocket(socketUrl);
  cloudSocket = socket;

  socket.addEventListener("open", () => {
    realtimeReady = true;
    console.info(`[cloudSync] cloudflare websocket connected workspace=${WORKSPACE_ID}`);
  });
  socket.addEventListener("message", (event) => {
    if (event.data === "pong") return;
    try {
      const message = JSON.parse(String(event.data)) as { type?: string; keys?: string[] };
      if (message.type === "sync") void pullCloudData(false);
    } catch {
      /* ignore non-sync websocket messages */
    }
  });
  socket.addEventListener("close", () => {
    if (cloudSocket === socket) cloudSocket = null;
    realtimeReady = false;
    cloudSocketReconnect = setTimeout(subscribeCloudflareRealtime, 1_000);
  });
  socket.addEventListener("error", () => socket.close());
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
    const version = await fetchCloudVersion();
    if (version > readLastSeen()) {
      await pullCloudData(false);
      writeLastSeen(Math.max(readLastSeen(), version));
    }
  };
  pollTimer = setInterval(() => {
    void tick();
  }, POLL_MS);

  const onVisible = () => {
    if (document.visibilityState === "visible") void tick();
    else void flushQueues();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", () => void tick());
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
  const originalRemoveItem = proto.removeItem;

  proto.setItem = function setItem(key: string, value: string) {
    originalSetItem.call(this, key, value);
    if (this === localStorage) {
      if (shouldSyncKey(key) && !isEmptyValue(value)) void durableSet(key, value);
      queueCloudPush(key, value);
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
    if (value === null) continue;

    if (isEmptyValue(value)) continue;
    const localTs = meta[key] || Date.now();
    pending.push({ key, value, updated_at_ms: localTs });
  }

  if (!pending.length) return;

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

async function importOldOriginDataOnce(): Promise<void> {
  if (backendLabel !== "cloudflare-do") return;
  if (!window.location.hostname.endsWith("vercel.app")) return;
  if (localStorage.getItem(CLOUDFLARE_MIGRATED_KEY) === "1") return;

  const meta = readMeta();
  const rows: Array<{ storage_key: string; value: string; updated_at_ms: number }> = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key || !shouldSyncKey(key)) continue;
    const value = localStorage.getItem(key);
    if (value == null || isEmptyValue(value)) continue;
    rows.push({ storage_key: key, value, updated_at_ms: meta[key] || Date.now() });
  }

  if (rows.length) {
    const response = await fetch(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}&mode=import`, {
      method: "POST",
      headers: apiHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ keys: rows }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body?.ok === false) throw new Error(body?.error || `cloud import failed (${response.status})`);
  }

  Storage.prototype.setItem.call(localStorage, CLOUDFLARE_MIGRATED_KEY, "1");
  console.info(`[cloudSync] imported ${rows.length} old-origin keys into Cloudflare`);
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
  await importOldOriginDataOnce();
  await pullCloudData(true);
  await flushQueues();
  subscribeRealtime();
  startPolling();
  console.info(`[cloudSync] live sync via ${backendLabel} workspace=${WORKSPACE_ID}`);
}

export const ERP_CLOUD_SYNC_EVENT = SYNC_EVENT;
