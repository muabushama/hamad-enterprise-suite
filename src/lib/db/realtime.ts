import { supabase } from "@/integrations/supabase/client";
import { hydrateDomain } from "@/lib/db/hydrate";
import { DOCUMENT_SINGLETON_KEYS, KV_TABLE, SINGLETON_KEYS } from "@/lib/db/mappers";
import { peekCommitted, putCommitted } from "@/lib/erpCommittedCache";

const TABLE_KEYS = new Map<string, string[]>();
for (const [key, table] of Object.entries(KV_TABLE)) {
  const list = TABLE_KEYS.get(table) || [];
  list.push(key);
  TABLE_KEYS.set(table, list);
}
for (const [key, spec] of Object.entries(SINGLETON_KEYS)) {
  const list = TABLE_KEYS.get(spec.table) || [];
  list.push(key);
  TABLE_KEYS.set(spec.table, list);
}
for (const [key, spec] of Object.entries(DOCUMENT_SINGLETON_KEYS)) {
  const list = TABLE_KEYS.get(spec.table) || [];
  list.push(key);
  TABLE_KEYS.set(spec.table, list);
}

let started = false;
let channel: ReturnType<typeof supabase.channel> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

function emit(keys: string[]) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("erp-cloud-hydrate"));
  window.dispatchEvent(new CustomEvent("erp-cloud-data-updated", { detail: { keys } }));
}

function dropRecordFromCache(key: string, id: string) {
  const raw = peekCommitted(key);
  if (!raw || !id) return;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      putCommitted(
        key,
        JSON.stringify(parsed.filter((row) => String((row as { id?: string })?.id || "") !== id)),
        Date.now(),
        "server",
      );
      return;
    }
    if (parsed && typeof parsed === "object") {
      const bag = { ...(parsed as Record<string, unknown>) };
      delete bag[id];
      putCommitted(key, JSON.stringify(bag), Date.now(), "server");
    }
  } catch {
    /* rehydrate below */
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    started = false;
    startErpRealtime();
    const keys = [...new Set([...TABLE_KEYS.values()].flat())];
    void Promise.all(keys.map((key) => hydrateDomain(key).catch(() => undefined))).then(() => emit(keys));
  }, 1500);
}

export function startErpRealtime() {
  if (started || typeof window === "undefined") return;
  started = true;
  channel = supabase.channel("erp-sql-cache");
  const tables = [...TABLE_KEYS.keys()];
  for (const table of tables) {
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table },
      (payload) => {
        const keys = TABLE_KEYS.get(table) || [];
        if (payload.eventType === "DELETE") {
          const rec = payload.old as { id?: string } | undefined;
          if (rec?.id) {
            for (const key of keys) dropRecordFromCache(key, rec.id);
          }
        }
        void Promise.all(keys.map((key) => hydrateDomain(key).catch(() => undefined))).then(() => emit(keys));
      },
    );
  }
  void channel.subscribe((status) => {
    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
      started = false;
      scheduleReconnect();
    }
  });
}

export function stopErpRealtime() {
  started = false;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (channel) {
    void supabase.removeChannel(channel);
    channel = null;
  }
}
