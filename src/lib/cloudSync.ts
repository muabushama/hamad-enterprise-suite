import { supabase } from "@/integrations/supabase/client";
import { durableSet, restoreDurableBackup } from "@/lib/durableLocalBackup";
import { ERP_SYNC_API_URL } from "@/lib/cloudEndpoints";
import { EMPTY_ARRAY_KEYS, isPreservedWipeKey } from "@/lib/systemDataBackup";
import {
  chunkItems,
  isEmptyValue,
  nextLastSeen,
  shouldApplyRemote,
  shouldSyncKey,
} from "@/lib/cloudSyncPolicy";

const WORKSPACE_ID = import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
const META_KEY = "erp_cloud_sync_meta_v1";
const LAST_SEEN_KEY = "erp_cloud_sync_last_seen_v1";
const OUTBOX_KEY = "erp_cloud_sync_outbox_v1";
const CLOUDFLARE_MIGRATED_KEY = "erp_cloudflare_migrated_v1";
const SYNC_EVENT = "erp-cloud-data-updated";
const POLL_MS = 1_500;
const HIDDEN_POLL_MS = 4_000;
const FULL_RECONCILE_MS = 12_000;
const PUSH_DEBOUNCE_MS = 30;
const RETRY_MS = 2_000;
const WS_PING_MS = 20_000;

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
let retryTimer: ReturnType<typeof setInterval> | null = null;
let backend: SyncBackend = "none";
let backendLabel = "none";
let lastError = "";
const pushQueue = new Map<string, string>();
const removeQueue = new Set<string>();
let realtimeReady = false;
let lifecycleReady = false;
let lastFullReconcileAt = 0;
let lastHiddenPollAt = 0;
let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let cloudSocket: WebSocket | null = null;
let cloudSocketReconnect: ReturnType<typeof setTimeout> | null = null;
let cloudSocketPing: ReturnType<typeof setInterval> | null = null;
let flushing = false;
let flushAgain = false;
let lastPushAt = 0;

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
    pending: Object.keys(readOutbox()).length,
    lastError,
    lastPushAt,
  };
}

function apiBase(): string {
  return ERP_SYNC_API_URL;
}

function apiHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = import.meta.env.VITE_ERP_API_TOKEN;
  return {
    ...(extra || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 20_000) {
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

async function detectBackend(): Promise<SyncBackend> {
  try {
    const { response, body } = await fetchJson(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}&meta=1`);
    if (response.ok && body?.ok !== false) {
      backendLabel = String(body?.backend || "api");
      lastError = "";
      return "api";
    }
    lastError = `probe ${response.status}`;
  } catch (error) {
    lastError = error instanceof Error ? error.message : "probe failed";
    console.warn("[cloudSync] api probe failed", error);
  }

  backendLabel = "none";
  return "none";
}

async function ensureBackend(): Promise<boolean> {
  if (hasCloudSync()) return true;
  backend = await detectBackend();
  if (hasCloudSync()) {
    subscribeRealtime();
    startPolling();
    startRetryLoop();
  }
  return hasCloudSync();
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
  const { response, body } = await fetchJson(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}`, {
    method: "PUT",
    headers: apiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ key, value, updated_at_ms: updatedAtMs }),
  });
  if (!response.ok || body?.ok === false) {
    throw new Error(String(body?.error || `push failed (${response.status})`));
  }
  return Array.isArray(body?.keys) ? (body.keys[0] as SyncRow | undefined) ?? null : null;
}

async function pushKeysApi(rows: Array<{ key: string; value: string; updated_at_ms: number }>): Promise<SyncRow[]> {
  if (!rows.length) return [];
  const saved: SyncRow[] = [];
  for (const chunk of chunkItems(rows, 80)) {
    const { response, body } = await fetchJson(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}`, {
      method: "POST",
      headers: apiHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        keys: chunk.map((row) => ({
          storage_key: row.key,
          value: row.value,
          updated_at_ms: row.updated_at_ms,
        })),
      }),
    });
    if (!response.ok || body?.ok === false) {
      throw new Error(String(body?.error || `batch push failed (${response.status})`));
    }
    if (Array.isArray(body?.keys)) saved.push(...(body.keys as SyncRow[]));
  }
  return saved;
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
  if (backend === "api") await removeKeyApi(key);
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
      8000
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
    const { response, body } = await fetchJson(url, { headers: apiHeaders() });
    if (!response.ok) throw new Error(`pull failed (${response.status})`);
    return Array.isArray(body?.keys) ? (body.keys as SyncRow[]) : [];
  }

  return [];
}

function scheduleFlush(delay = PUSH_DEBOUNCE_MS) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    void flushQueues();
  }, delay);
}

async function flushQueuesOnce() {
  if (!(await ensureBackend())) return;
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
      lastError = "";
    } catch (error) {
      lastError = error instanceof Error ? error.message : "remove failed";
      console.warn("[cloudSync] remove failed", key, error);
      removeQueue.add(key);
    }
  }

  const pushRows = [...pushes.entries()].map(([key, value]) => ({
    key,
    value,
    updated_at_ms: readMeta()[key] || Date.now(),
  }));

  if (backend === "api" && pushRows.length > 0) {
    try {
      const savedRows = await pushKeysApi(pushRows);
      lastPushAt = Date.now();
      lastError = "";
      for (const row of savedRows) touchMeta(row.storage_key, Number(row.updated_at_ms) || Date.now());
      writeLastSeen(Math.max(readLastSeen(), ...savedRows.map((row) => Number(row.updated_at_ms) || 0)));
      clearPersistedChanges(pushes.keys());
      for (const key of pushes.keys()) committedKeys.add(key);
      await broadcastCommittedKeys(committedKeys);
      return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : "batch push failed";
      console.warn("[cloudSync] batch push failed, falling back to single pushes", error);
    }
  }

  for (const row of pushRows) {
    try {
      const saved = await pushKey(row.key, row.value, row.updated_at_ms);
      lastPushAt = Date.now();
      lastError = "";
      if (saved) {
        touchMeta(saved.storage_key, Number(saved.updated_at_ms) || Date.now());
        writeLastSeen(Math.max(readLastSeen(), Number(saved.updated_at_ms) || 0));
      }
      clearPersistedChanges([row.key]);
      committedKeys.add(row.key);
    } catch (error) {
      lastError = error instanceof Error ? error.message : "push failed";
      console.warn("[cloudSync] push failed", row.key, error);
      pushQueue.set(row.key, row.value);
    }
  }
  await broadcastCommittedKeys(committedKeys);
}

async function flushQueues() {
  if (flushing) {
    flushAgain = true;
    return;
  }
  flushing = true;
  try {
    do {
      flushAgain = false;
      await flushQueuesOnce();
    } while (flushAgain);
  } finally {
    flushing = false;
  }
}

function flushKeepalive() {
  const pending = Object.entries(readOutbox()).filter((entry) => entry[1].kind === "set") as Array<
    [string, Extract<PendingChange, { kind: "set" }>]
  >;
  if (!pending.length || backend === "none") return;
  const body = JSON.stringify({
    keys: pending.slice(0, 80).map(([key, change]) => ({
      storage_key: key,
      value: change.value,
      updated_at_ms: change.updated_at_ms,
    })),
  });
  const url = `${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}`;
  try {
    void fetch(url, {
      method: "POST",
      headers: apiHeaders({ "Content-Type": "application/json" }),
      body,
      keepalive: true,
    });
  } catch {
    try {
      navigator.sendBeacon?.(url, new Blob([body], { type: "application/json" }));
    } catch {
      /* ignore unload failures */
    }
  }
}

export function queueCloudPush(key: string, value: string) {
  if (applyingRemote || !shouldSyncKey(key)) return;
  const updatedAtMs = Date.now();
  touchMeta(key, updatedAtMs);
  persistSet(key, value, updatedAtMs);
  pushQueue.set(key, value);
  removeQueue.delete(key);
  scheduleFlush();
}

function queueCloudRemove(key: string) {
  if (applyingRemote || !shouldSyncKey(key)) return;
  const updatedAtMs = Date.now();
  touchMeta(key, updatedAtMs);
  persistRemove(key, updatedAtMs);
  removeQueue.add(key);
  pushQueue.delete(key);
  scheduleFlush();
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

function applyRemoteRows(rows: SyncRow[]): boolean {
  if (!rows.length) return false;

  let changed = false;
  const meta = readMeta();
  const outbox = readOutbox();
  const appliedTs: number[] = [];
  const skippedTs: number[] = [];

  applyingRemote = true;
  try {
    for (const row of rows) {
      if (!shouldSyncKey(row.storage_key)) continue;
      const remoteValue = row.value ?? "";
      const remoteTs = Number(row.updated_at_ms) || 0;
      const localTs = meta[row.storage_key] || 0;
      const pending = outbox[row.storage_key];
      const outboxTs = pending?.updated_at_ms;
      const decision = shouldApplyRemote({ remoteTs, localTs, outboxTs });
      if (decision === "keep-local") {
        skippedTs.push(remoteTs);
        continue;
      }
      if (pending) {
        delete outbox[row.storage_key];
        pushQueue.delete(row.storage_key);
        removeQueue.delete(row.storage_key);
      }
      const localVal = localStorage.getItem(row.storage_key);
      if (remoteValue === localVal || (remoteValue === "" && localVal === null)) {
        meta[row.storage_key] = Math.max(remoteTs, localTs);
        appliedTs.push(remoteTs);
        continue;
      }
      writeLocalProtected(row.storage_key, remoteValue);
      meta[row.storage_key] = Math.max(remoteTs, localTs);
      appliedTs.push(remoteTs);
      changed = true;
    }
  } finally {
    applyingRemote = false;
  }

  writeMeta(meta);
  writeOutbox(outbox);
  writeLastSeen(nextLastSeen({ current: readLastSeen(), appliedTs, skippedTs }));
  if (changed) notifyRemoteChange();
  return changed;
}

export async function pullCloudData(full = false): Promise<void> {
  if (!(await ensureBackend())) return;

  try {
    const rows = await fetchCloudRows(!full);
    applyRemoteRows(rows);

    if (full) {
      const meta = readMeta();
      const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || !shouldSyncKey(key)) continue;
        const localTs = meta[key] || 0;
        const cloudRow = rows.find((r) => r.storage_key === key);
        const cloudTs = cloudRow ? Number(cloudRow.updated_at_ms) || 0 : 0;
        const value = localStorage.getItem(key);
        if (value !== null && (localTs > cloudTs || !cloudRow)) {
          persistSet(key, value, localTs || Date.now());
          pending.push({ key, value, updated_at_ms: localTs || Date.now() });
        }
      }
      if (pending.length) {
        pushQueue.clear();
        for (const row of pending) pushQueue.set(row.key, row.value);
        await flushQueues();
      }
    }
  } catch (error) {
    lastError = error instanceof Error ? error.message : "pull failed";
    console.warn("[cloudSync] pull failed", error);
  }
}

export async function wipeCloudData(): Promise<void> {
  await pushEmptyOperationalKeys();
}

export async function pushEmptyOperationalKeys(): Promise<void> {
  if (!(await ensureBackend())) return;
  const ts = Date.now();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];
  for (const key of EMPTY_ARRAY_KEYS) {
    if (isPreservedWipeKey(key) || !shouldSyncKey(key)) continue;
    const value = localStorage.getItem(key) ?? "[]";
    touchMeta(key, ts);
    persistSet(key, value, ts);
    pending.push({ key, value, updated_at_ms: ts });
  }
  if (!pending.length) return;
  for (const row of pending) pushQueue.set(row.key, row.value);
  await flushQueues();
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
          applyRemoteRows([
            {
              storage_key: row.storage_key,
              value: row.value,
              updated_at_ms: Number(row.updated_at_ms) || Date.now(),
            },
          ]);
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
    lastError = "";
    console.info(`[cloudSync] cloudflare websocket connected workspace=${WORKSPACE_ID}`);
    if (cloudSocketPing) clearInterval(cloudSocketPing);
    cloudSocketPing = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) socket.send("ping");
    }, WS_PING_MS);
    void pullCloudData(true);
  });
  socket.addEventListener("message", (event) => {
    if (event.data === "pong") return;
    try {
      const message = JSON.parse(String(event.data)) as { type?: string; rows?: SyncRow[]; keys?: string[] };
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
    if (cloudSocketPing) {
      clearInterval(cloudSocketPing);
      cloudSocketPing = null;
    }
    cloudSocketReconnect = setTimeout(subscribeCloudflareRealtime, 1_000);
  });
  socket.addEventListener("error", () => socket.close());
}

function startPolling() {
  if (pollTimer || backend === "none") return;
  const tick = async (forceFull = false) => {
    if (!(await ensureBackend())) return;
    const hidden = document.visibilityState !== "visible";
    if (forceFull || Date.now() - lastFullReconcileAt >= FULL_RECONCILE_MS) {
      lastFullReconcileAt = Date.now();
      await pullCloudData(true);
      await flushQueues();
      return;
    }
    if (hidden) return;
    const version = await fetchCloudVersion();
    if (version > readLastSeen()) {
      await pullCloudData(true);
    }
  };
  pollTimer = setInterval(() => {
    const hidden = document.visibilityState !== "visible";
    if (hidden) {
      if (Date.now() - lastHiddenPollAt < HIDDEN_POLL_MS) return;
      lastHiddenPollAt = Date.now();
    }
    void tick();
  }, POLL_MS);

  const onVisible = () => {
    if (document.visibilityState === "visible") void tick(true);
    else flushKeepalive();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", () => void tick(true));
  window.addEventListener("online", () => {
    void ensureBackend().then((ok) => {
      if (!ok) return;
      void pullCloudData(true);
      void flushQueues();
    });
  });
}

function startRetryLoop() {
  if (retryTimer) return;
  retryTimer = setInterval(() => {
    if (!navigator.onLine) return;
    if (Object.keys(readOutbox()).length || pushQueue.size || removeQueue.size) {
      void flushQueues();
    } else if (backend === "none") {
      void ensureBackend();
    }
  }, RETRY_MS);
}

function installLifecycleHooks() {
  if (lifecycleReady || typeof window === "undefined") return;
  lifecycleReady = true;
  window.addEventListener("beforeunload", () => {
    flushKeepalive();
  });
  window.addEventListener("pagehide", () => {
    flushKeepalive();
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
  if (!(await ensureBackend())) return;

  const meta = readMeta();
  const pending: Array<{ key: string; value: string; updated_at_ms: number }> = [];

  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || !shouldSyncKey(key)) continue;
    const value = localStorage.getItem(key);
    if (value === null) continue;
    const localTs = meta[key] || Date.now();
    persistSet(key, value, localTs);
    pending.push({ key, value, updated_at_ms: localTs });
  }

  if (!pending.length) return;
  for (const row of pending) pushQueue.set(row.key, row.value);
  await flushQueues();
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
    const { response, body } = await fetchJson(`${apiBase()}?workspace=${encodeURIComponent(WORKSPACE_ID)}&mode=import`, {
      method: "POST",
      headers: apiHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ keys: rows }),
    });
    if (!response.ok || body?.ok === false) throw new Error(String(body?.error || `cloud import failed (${response.status})`));
  }

  Storage.prototype.setItem.call(localStorage, CLOUDFLARE_MIGRATED_KEY, "1");
  console.info(`[cloudSync] imported ${rows.length} old-origin keys into Cloudflare`);
}

function hydrateUiSoon() {
  notifyRemoteChange();
  window.setTimeout(() => notifyRemoteChange(), 200);
  window.setTimeout(() => notifyRemoteChange(), 800);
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
    console.warn("[cloudSync] cloud sync unavailable — retrying in background");
    startRetryLoop();
    return;
  }
  await importOldOriginDataOnce();
  await pullCloudData(true);
  await flushQueues();
  subscribeRealtime();
  startPolling();
  startRetryLoop();
  hydrateUiSoon();
  console.info(`[cloudSync] live sync via ${backendLabel} workspace=${WORKSPACE_ID}`);
}

export const ERP_CLOUD_SYNC_EVENT = SYNC_EVENT;
