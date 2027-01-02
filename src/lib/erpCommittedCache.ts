/**
 * In-memory committed ERP snapshot.
 * localStorage is a crash disk cache, not the conflict winner.
 */

export const AUTHORITY_EPOCH_KEY = "erp_authority_epoch_v1";
export const AUTHORITY_EPOCH = 1;

export type CommittedSource = "server" | "pending" | "local";

type Entry = {
  json: string;
  updatedAtMs: number;
  source: CommittedSource;
};

const workspace = () => String(import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group");
const store = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const inflight = new Map<string, Promise<void>>();

function scoped(key: string) {
  return `${workspace()}::${key}`;
}

export function peekCommitted(key: string): string | null {
  if (!key) return null;
  return store.get(scoped(key))?.json ?? null;
}

export function committedMeta(key: string): Entry | null {
  if (!key) return null;
  return store.get(scoped(key)) ?? null;
}

export function putCommitted(
  key: string,
  json: string,
  updatedAtMs = Date.now(),
  source: CommittedSource = "server",
) {
  if (!key) return;
  const id = scoped(key);
  const prev = store.get(id);
  store.set(id, { json, updatedAtMs, source });
  if (prev?.json === json && prev.source === source) return;
  const subs = listeners.get(id);
  if (!subs) return;
  for (const fn of subs) {
    try {
      fn();
    } catch {
      /* subscriber errors must not break sync */
    }
  }
}

export function dropCommitted(key: string) {
  if (!key) return;
  const id = scoped(key);
  if (!store.has(id)) return;
  store.delete(id);
  const subs = listeners.get(id);
  if (!subs) return;
  for (const fn of subs) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
}

export function subscribeCommitted(key: string, fn: () => void): () => void {
  const id = scoped(key);
  let bag = listeners.get(id);
  if (!bag) {
    bag = new Set();
    listeners.set(id, bag);
  }
  bag.add(fn);
  return () => {
    bag?.delete(fn);
    if (bag && bag.size === 0) listeners.delete(id);
  };
}

export function dedupeCommittedFetch(key: string, run: () => Promise<void>): Promise<void> {
  const id = scoped(key);
  const existing = inflight.get(id);
  if (existing) return existing;
  const pending = run().finally(() => {
    if (inflight.get(id) === pending) inflight.delete(id);
  });
  inflight.set(id, pending);
  return pending;
}

export function clearCommittedCache() {
  store.clear();
  inflight.clear();
}
