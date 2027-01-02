import {
  ERP_SYNC_TOMBSTONE_KEY,
  applyTombstonesToValue,
  isCloudWipeSentinel,
  mergeTombstoneMaps,
  parseSyncObjectArray,
  parseTombstoneMap,
  stringifyTombstoneMap,
  syncItemKey,
  type TombstoneMap,
} from "@/lib/cloudSyncMerge";

export const KV_REVISION_KEY = "erp_cloud_sync_revision_v1";

/** Keys written by erp_pos_checkout. Generic KV must rebase onto them, never clobber. */
export const CHECKOUT_PROTECTED_KEYS = new Set([
  "erp_inventory_v1",
  "erp_stock_movements_v1",
  "erp_product_catalog_v1",
  "erp_sales_invoice_rows_v1",
  "erp_pos_invoice_rows_v1",
  "erp_journal_entries_v3",
  "erp_treasury_transactions_v1",
]);

export function isCheckoutProtectedKey(key: string): boolean {
  return CHECKOUT_PROTECTED_KEYS.has(key);
}

function readRevisionMap(): Record<string, number> {
  if (typeof localStorage === "undefined") return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(KV_REVISION_KEY) || "{}") as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const n = Number(value);
      if (key && Number.isFinite(n) && n >= 0) out[key] = n;
    }
    return out;
  } catch {
    return {};
  }
}

function writeRevisionMap(map: Record<string, number>) {
  if (typeof localStorage === "undefined") return;
  const set = Storage.prototype.setItem;
  set.call(localStorage, KV_REVISION_KEY, JSON.stringify(map));
}

export function getKvRevision(key: string): number {
  if (!key) return 0;
  return Number(readRevisionMap()[key] || 0) || 0;
}

export function setKvRevision(key: string, revision: number) {
  if (!key) return;
  const n = Number(revision);
  if (!Number.isFinite(n) || n < 0) return;
  const map = readRevisionMap();
  map[key] = n;
  writeRevisionMap(map);
}

export function rememberKvRevision(key: string, revision?: number | null) {
  if (revision == null) return;
  const n = Number(revision);
  if (!Number.isFinite(n) || n < 0) return;
  setKvRevision(key, n);
}

function rowTs(row: Record<string, unknown>): number {
  const n = Number(row.updatedAtMs);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Rebase a local pending snapshot onto the latest server snapshot.
 * Server rows are the base. Local creates are added, local tombstones are
 * applied, and overlapping ids keep the newer updatedAtMs — checkout-protected
 * keys keep the server row on a tie so atomic checkout cannot be rolled back.
 */
export function rebaseCommittedValue(
  key: string,
  serverRaw: string,
  localRaw: string,
  tombstones: TombstoneMap,
): string {
  if (!key) return serverRaw || localRaw || "[]";
  if (isCloudWipeSentinel(localRaw)) return localRaw;
  if (key === ERP_SYNC_TOMBSTONE_KEY) {
    return stringifyTombstoneMap(
      mergeTombstoneMaps(parseTombstoneMap(serverRaw), parseTombstoneMap(localRaw)),
    );
  }
  const strippedLocal = applyTombstonesToValue(key, localRaw || "[]", tombstones);
  const strippedServer = applyTombstonesToValue(key, serverRaw || "[]", tombstones);
  let serverParsed: unknown = [];
  let localParsed: unknown = [];
  try {
    serverParsed = strippedServer ? JSON.parse(strippedServer) : [];
  } catch {
    serverParsed = [];
  }
  try {
    localParsed = strippedLocal ? JSON.parse(strippedLocal) : [];
  } catch {
    localParsed = [];
  }
  const serverIsArray = Array.isArray(serverParsed);
  const localIsArray = Array.isArray(localParsed);
  if (!serverIsArray && !localIsArray) {
    return isCheckoutProtectedKey(key) ? strippedServer : strippedLocal;
  }
  if (!serverIsArray) return strippedLocal;
  if (!localIsArray) return strippedServer;

  const dead = tombstones[key] || {};
  const byId = new Map<string, Record<string, unknown>>();
  const checkout = isCheckoutProtectedKey(key);
  const serverRows = parseSyncObjectArray(strippedServer);
  const localRows = parseSyncObjectArray(strippedLocal);
  const hasTombs = Object.keys(dead).length > 0;
  // Accidental [] must not wipe concurrent committed rows. A tombstoned empty
  // list, or an explicit wipe sentinel (handled above), is the legitimate empty.
  if (localRows.length === 0 && serverRows.length > 0 && !hasTombs) {
    return strippedServer;
  }

  for (const row of serverRows) {
    const id = syncItemKey(row, 0);
    if (!id || id.startsWith("anon:") || dead[id]) continue;
    byId.set(id, row);
  }
  for (const row of localRows) {
    const id = syncItemKey(row, 0);
    if (!id || id.startsWith("anon:") || dead[id]) continue;
    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, row);
      continue;
    }
    const localNewer = checkout ? rowTs(row) > rowTs(prev) : rowTs(row) >= rowTs(prev);
    if (localNewer) byId.set(id, row);
  }
  return JSON.stringify([...byId.values()]);
}

export type KvCasRow = {
  storage_key: string;
  value: string;
  expected_revision: number;
  updated_at_ms: number;
};

export type KvCasResultRow = {
  storage_key: string;
  value: string;
  updated_at_ms: number;
  revision: number;
};

export type KvCasResponse = {
  ok?: boolean;
  committed?: KvCasResultRow[];
  conflicts?: KvCasResultRow[];
};

/** Production still has no revision column, so CAS must not block ordinary KV upserts. */
export function shouldUseLegacyKvWrite(input: {
  hasAccessToken: boolean;
  revisionColumnAvailable: boolean;
  casEnabled: boolean;
}): boolean {
  return !input.casEnabled || !input.revisionColumnAvailable || !input.hasAccessToken;
}

export function isKvCasUnavailableError(error: unknown): boolean {
  const err = error as { message?: string; code?: string } | null;
  const message = String((error as Error)?.message || err?.message || "");
  const code = String(err?.code || "");
  if (message.includes("erp_kv_cas_auth_required")) return true;
  if (code === "PGRST202" || code === "42883" || code === "42703" || code === "PGRST204") return true;
  return /Could not find the function[\s\S]*erp_kv_cas|function public\.erp_kv_cas.*does not exist|column.*revision|revision.*does not exist/i.test(
    message,
  );
}
