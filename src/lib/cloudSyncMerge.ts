/** دمج مزامنة المصفوفات: اتحاد بالإضافة + شواهد حذف حتى لا ترجع الصفوف المحذوفة. */

export const ERP_SYNC_TOMBSTONE_KEY = "erp_sync_tombstones_v1";

export type TombstoneMap = Record<string, Record<string, number>>;

const LOGIN_FIELDS = ["loginEmail", "loginPassword", "loginPasswordHash"] as const;

export function isAbsentSyncValue(value?: string | null): boolean {
  if (value == null) return true;
  const text = String(value).trim();
  return !text || text === "null";
}

export function parseTombstoneMap(raw?: string | null): TombstoneMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: TombstoneMap = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof val === "number" && Number.isFinite(val)) {
        const split = key.indexOf("::");
        if (split > 0) {
          const storageKey = key.slice(0, split);
          const id = key.slice(split + 2);
          if (!storageKey || !id) continue;
          out[storageKey] = out[storageKey] || {};
          out[storageKey][id] = val;
        }
        continue;
      }
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      out[key] = out[key] || {};
      for (const [id, ts] of Object.entries(val as Record<string, unknown>)) {
        const n = Number(ts);
        if (!id || !Number.isFinite(n)) continue;
        out[key][id] = n;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function stringifyTombstoneMap(map: TombstoneMap): string {
  return JSON.stringify(map);
}

export function mergeTombstoneMaps(left: TombstoneMap, right: TombstoneMap): TombstoneMap {
  const out: TombstoneMap = {};
  for (const src of [left, right]) {
    for (const [storageKey, ids] of Object.entries(src)) {
      if (!out[storageKey]) out[storageKey] = {};
      for (const [id, ts] of Object.entries(ids)) {
        out[storageKey][id] = Math.max(out[storageKey][id] || 0, ts);
      }
    }
  }
  return out;
}

export function syncItemKey(item: unknown, index: number): string {
  if (item && typeof item === "object") {
    const row = item as Record<string, unknown>;
    const id = row.id ?? row.sku ?? row.code ?? row.key ?? row.invoiceId ?? row.productId ?? row.employeeId;
    if (id != null && String(id)) return String(id);
  }
  return `anon:${index}:${JSON.stringify(item)}`;
}

export function diffRemovedItemIds(
  storageKey: string,
  previousRaw: string | null | undefined,
  nextRaw: string,
  ts = Date.now()
): TombstoneMap {
  if (storageKey === ERP_SYNC_TOMBSTONE_KEY) return {};
  try {
    const next = JSON.parse(nextRaw) as unknown;
    if (!Array.isArray(next)) return {};
    const nextIds = new Set(next.map((item, index) => syncItemKey(item, index)));
    let previous: unknown[] = [];
    if (previousRaw && !isAbsentSyncValue(previousRaw)) {
      const parsed = JSON.parse(previousRaw) as unknown;
      if (Array.isArray(parsed)) previous = parsed;
    }
    const removed: Record<string, number> = {};
    previous.forEach((item, index) => {
      const id = syncItemKey(item, index);
      if (id.startsWith("anon:")) return;
      if (!nextIds.has(id)) removed[id] = ts;
    });
    if (!Object.keys(removed).length) return {};
    return { [storageKey]: removed };
  } catch {
    return {};
  }
}

export function applyTombstonesToValue(storageKey: string, raw: string, tombstones: TombstoneMap): string {
  if (storageKey === ERP_SYNC_TOMBSTONE_KEY) return raw;
  const dead = tombstones[storageKey];
  if (!dead || !Object.keys(dead).length) return raw;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return raw;
    const next = parsed.filter((item, index) => {
      const id = syncItemKey(item, index);
      return !dead[id];
    });
    return next.length === parsed.length ? raw : JSON.stringify(next);
  } catch {
    return raw;
  }
}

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function mergeArrays(a: unknown[], b: unknown[]): unknown[] {
  const map = new Map<string, unknown>();
  a.forEach((item, index) => map.set(syncItemKey(item, index), item));
  b.forEach((item, index) => {
    const key = syncItemKey(item, index);
    const prev = map.get(key);
    if (prev && typeof prev === "object" && item && typeof item === "object") {
      map.set(key, mergeRecord(prev as Record<string, unknown>, item as Record<string, unknown>));
    } else {
      map.set(key, item);
    }
  });
  return [...map.values()];
}

export function mergeSyncValues(
  local: string | null | undefined,
  cloud: string | null | undefined,
  storageKey: string,
  tombstones: TombstoneMap
): string | null {
  if (storageKey === ERP_SYNC_TOMBSTONE_KEY) {
    return stringifyTombstoneMap(mergeTombstoneMaps(parseTombstoneMap(local), parseTombstoneMap(cloud)));
  }
  if (isAbsentSyncValue(cloud)) {
    return local == null ? null : applyTombstonesToValue(storageKey, local, tombstones);
  }
  if (isAbsentSyncValue(local)) {
    return applyTombstonesToValue(storageKey, String(cloud), tombstones);
  }
  try {
    const a = JSON.parse(local as string) as unknown;
    const b = JSON.parse(cloud as string) as unknown;
    if (Array.isArray(a) && Array.isArray(b)) {
      return applyTombstonesToValue(storageKey, JSON.stringify(mergeArrays(a, b)), tombstones);
    }
    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        const lv = a[key];
        const rv = b[key];
        if (lv === undefined) out[key] = rv;
        else if (rv === undefined) out[key] = lv;
        else if (Array.isArray(lv) && Array.isArray(rv)) out[key] = mergeArrays(lv, rv);
        else if (isPlainObject(lv) && isPlainObject(rv)) {
          const nested = mergeSyncValues(JSON.stringify(lv), JSON.stringify(rv), `${storageKey}::${key}`, tombstones);
          out[key] = nested != null ? JSON.parse(nested) : rv;
        } else {
          out[key] = rv;
        }
      }
      return applyTombstonesToValue(storageKey, JSON.stringify(out), tombstones);
    }
  } catch {
    /* scalar / non-JSON: last cloud write wins */
  }
  return applyTombstonesToValue(storageKey, String(cloud), tombstones);
}

export function prepareStoredArrayValue(
  storageKey: string,
  previousRaw: string | null | undefined,
  nextRaw: string,
  tombstones: TombstoneMap,
  ts = Date.now()
): { value: string; tombstones: TombstoneMap; tombstonesChanged: boolean } {
  const extra = diffRemovedItemIds(storageKey, previousRaw, nextRaw, ts);
  const merged = mergeTombstoneMaps(tombstones, extra);
  const value = applyTombstonesToValue(storageKey, nextRaw, merged);
  return {
    value,
    tombstones: merged,
    tombstonesChanged: JSON.stringify(tombstones) !== JSON.stringify(merged),
  };
}
