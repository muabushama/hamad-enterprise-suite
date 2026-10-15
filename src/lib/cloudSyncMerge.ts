import { isHrOperationalKey, isHrResetPushPending, isGooglePayrollResetPushPending, isGooglePayrollWipeKey, isGooglePayrollCleared, hrResetAtMs, isProductWipeKey, isProductsResetPushPending } from "@/lib/systemDataBackup";

/** دمج مزامنة المصفوفات: اتحاد بالإضافة + شواهد حذف حتى لا ترجع الصفوف المحذوفة. */

export const ERP_SYNC_TOMBSTONE_KEY = "erp_sync_tombstones_v1";
/** قائمة الحذف في الشيت — آخر كتابة تكسب، وإلا الاسترجاع بيرجع من السحابة */
export const PAYROLL_SHEET_REMOVED_SYNC_KEY = "erp_payroll_sheet_removed_v1";

export type TombstoneMap = Record<string, Record<string, number>>;

const LOGIN_FIELDS = ["loginEmail", "loginPassword", "loginPasswordHash"] as const;

export function payrollRemovedUpdatedAt(raw?: string | null): number {
  if (!raw) return 0;
  try {
    const parsed = JSON.parse(raw) as { updatedAtMs?: unknown };
    const ts = Number(parsed?.updatedAtMs);
    return Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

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

export function addTombstoneIds(storageKey: string, ids: string[], ts = Date.now()) {
  if (typeof localStorage === "undefined" || !storageKey) return;
  const incoming = [...new Set(ids.map((id) => String(id || "").trim()).filter(Boolean))];
  if (!incoming.length) return;
  const extra: TombstoneMap = { [storageKey]: {} };
  for (const id of incoming) extra[storageKey][id] = ts;
  const merged = mergeTombstoneMaps(parseTombstoneMap(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY)), extra);
  localStorage.setItem(ERP_SYNC_TOMBSTONE_KEY, stringifyTombstoneMap(merged));
}

export function isIdTombstoned(storageKey: string, id?: string | null): boolean {
  if (!id) return false;
  const dead = parseTombstoneMap(typeof localStorage === "undefined" ? null : localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY))[storageKey] || {};
  const deadAt = Number(dead[String(id)] || 0);
  if (!deadAt) return false;
  const resetAt = hrResetAtMs();
  return !(resetAt > 0 && deadAt < resetAt);
}

export function unmarkTombstoneIds(storageKey: string, ids: string[]) {
  if (typeof localStorage === "undefined" || !storageKey) return;
  const drop = new Set(ids.map((id) => String(id || "").trim()).filter(Boolean));
  if (!drop.size) return;
  const map = parseTombstoneMap(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY));
  const current = map[storageKey];
  if (!current) return;
  for (const id of drop) delete current[id];
  if (!Object.keys(current).length) delete map[storageKey];
  localStorage.setItem(ERP_SYNC_TOMBSTONE_KEY, stringifyTombstoneMap(map));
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
  const resetAt = isHrOperationalKey(storageKey.split("::")[0] || storageKey) ? hrResetAtMs() : 0;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return raw;
    const next = parsed.filter((item, index) => {
      const id = syncItemKey(item, index);
      const deadAt = Number(dead[id] || 0);
      if (!deadAt) return true;
      if (resetAt > 0 && deadAt < resetAt) return true;
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const rowTs = Number((item as { updatedAtMs?: unknown }).updatedAtMs);
        if (Number.isFinite(rowTs) && rowTs > deadAt) return true;
      }
      return false;
    });
    return next.length === parsed.length ? raw : JSON.stringify(next);
  } catch {
    return raw;
  }
}

export type MergePreferred = "left" | "right";

function rowUpdatedAtMs(row: Record<string, unknown>): number {
  const ts = Number(row.updatedAtMs);
  return Number.isFinite(ts) && ts > 0 ? ts : 0;
}

function rowWithoutStamp(row: Record<string, unknown>): Record<string, unknown> {
  const next = { ...row };
  delete next.updatedAtMs;
  return next;
}

/** Newer `updatedAtMs` wins. Unstamped rows fall back to `preferred`. */
function mergeRecord(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
  preferred: MergePreferred = "right",
): Record<string, unknown> {
  const leftTs = rowUpdatedAtMs(left);
  const rightTs = rowUpdatedAtMs(right);
  let newer = right;
  let older = left;
  if (leftTs > rightTs) {
    newer = left;
    older = right;
  } else if (rightTs > leftTs) {
    newer = right;
    older = left;
  } else if (preferred === "left") {
    newer = left;
    older = right;
  }
  const merged = { ...older, ...newer };
  for (const field of LOGIN_FIELDS) {
    const newerVal = String(newer[field] ?? "").trim();
    const olderVal = String(older[field] ?? "").trim();
    if (!newerVal && olderVal) merged[field] = older[field];
  }
  for (const field of ["imageUrl", "imageUrl2"] as const) {
    const newerImg = String(newer[field] || "");
    const olderImg = String(older[field] || "");
    if (newerImg.startsWith("http")) merged[field] = newerImg;
    else if (olderImg.startsWith("http") && newerImg.startsWith("data:")) merged[field] = olderImg;
  }
  return merged;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function mergeArrays(a: unknown[], b: unknown[], preferred: MergePreferred = "right"): unknown[] {
  const map = new Map<string, unknown>();
  a.forEach((item, index) => map.set(syncItemKey(item, index), item));
  b.forEach((item, index) => {
    const key = syncItemKey(item, index);
    const prev = map.get(key);
    if (prev && typeof prev === "object" && !Array.isArray(prev) && item && typeof item === "object" && !Array.isArray(item)) {
      map.set(key, mergeRecord(prev as Record<string, unknown>, item as Record<string, unknown>, preferred));
    } else if (prev && preferred === "left") {
      map.set(key, prev);
    } else {
      map.set(key, item);
    }
  });
  return [...map.values()];
}

export function stampChangedArrayItems(
  previousRaw: string | null | undefined,
  nextRaw: string,
  ts = Date.now(),
): string {
  try {
    const next = JSON.parse(nextRaw) as unknown;
    if (!Array.isArray(next) || !next.some((item) => item && typeof item === "object" && !Array.isArray(item))) {
      return nextRaw;
    }
    let previous: unknown[] = [];
    if (previousRaw && !isAbsentSyncValue(previousRaw)) {
      const parsed = JSON.parse(previousRaw) as unknown;
      if (Array.isArray(parsed)) previous = parsed;
    }
    const prevMap = new Map<string, unknown>();
    previous.forEach((item, index) => prevMap.set(syncItemKey(item, index), item));
    let mutated = false;
    const stamped = next.map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return item;
      const row = item as Record<string, unknown>;
      const prev = prevMap.get(syncItemKey(item, index));
      if (!prev || typeof prev !== "object" || Array.isArray(prev)) {
        if (rowUpdatedAtMs(row)) return item;
        mutated = true;
        return { ...row, updatedAtMs: ts };
      }
      const prevRow = prev as Record<string, unknown>;
      if (JSON.stringify(rowWithoutStamp(prevRow)) === JSON.stringify(rowWithoutStamp(row))) {
        return item;
      }
      mutated = true;
      return { ...row, updatedAtMs: ts };
    });
    return mutated ? JSON.stringify(stamped) : nextRaw;
  } catch {
    return nextRaw;
  }
}

export function isEmptySyncContainer(value?: string | null): boolean {
  if (value == null) return false;
  const text = String(value).trim();
  return text === "[]" || text === "{}";
}

export function googlePayrollRunsAreBlank(raw?: string | null): boolean {
  if (!raw || isEmptySyncContainer(raw)) return true;
  try {
    const runs = JSON.parse(raw) as unknown;
    if (!runs || typeof runs !== "object" || Array.isArray(runs)) return false;
    return Object.values(runs).every((run) => {
      if (!run || typeof run !== "object") return true;
      const row = run as { spreadsheetId?: string; rows?: unknown[] };
      return !row.spreadsheetId && !(Array.isArray(row.rows) && row.rows.length);
    });
  } catch {
    return false;
  }
}

function wipedGoogleSpreadsheetIds(): string[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem("erp_google_payroll_wiped_sheets_v1") || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.map((id) => String(id || "").trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function sanitizeGooglePayrollRunsValue(raw?: string | null): string {
  if (!raw || isEmptySyncContainer(raw)) return raw || "{}";
  try {
    const runs = JSON.parse(raw) as unknown;
    if (!runs || typeof runs !== "object" || Array.isArray(runs)) return raw;
    const wiped = new Set(wipedGoogleSpreadsheetIds());
    const out: Record<string, unknown> = {};
    for (const [period, value] of Object.entries(runs as Record<string, Record<string, unknown>>)) {
      if (!value || typeof value !== "object") continue;
      const next: Record<string, unknown> = { ...value };
      const sheetId = String(next.spreadsheetId || "");
      if (sheetId && wiped.has(sheetId)) {
        delete next.spreadsheetId;
        delete next.spreadsheetUrl;
        delete next.lastSyncedRows;
        delete next.lastSyncedHash;
      }
      const rows = Array.isArray(next.rows) ? next.rows : [];
      next.rows = rows.filter((row) => {
        if (!row || typeof row !== "object") return false;
        const item = row as { employeeId?: string; id?: string; code?: string };
        return !isIdTombstoned("erp_employees_v1", item.employeeId) && !isIdTombstoned("erp_employees_v1", item.id);
      });
      if (isGooglePayrollCleared() && !next.spreadsheetId && !(next.rows as unknown[]).length) continue;
      out[period] = next;
    }
    return JSON.stringify(out);
  } catch {
    return raw || "{}";
  }
}

function isHrEmptyLocalWin(
  storageKey: string,
  local: string | null | undefined,
  preferred: MergePreferred,
  cloud?: string | null,
): boolean {
  const rootKey = storageKey.split("::")[0] || storageKey;
  const localRaw = local == null ? null : String(local);
  if (storageKey === "erp_google_payroll_v1" && googlePayrollRunsAreBlank(localRaw)) {
    if (isGooglePayrollResetPushPending()) return true;
    if (isGooglePayrollCleared()) {
      if (cloud == null || isAbsentSyncValue(cloud)) return true;
      return googlePayrollRunsAreBlank(sanitizeGooglePayrollRunsValue(cloud));
    }
  }
  if (!localRaw || !isEmptySyncContainer(localRaw)) return false;
  if (isProductWipeKey(rootKey) && isProductsResetPushPending()) return true;
  if (
    rootKey === "erp_employees_v1" ||
    rootKey === "erp_attendance_v2" ||
    rootKey.startsWith("erp_attendance") ||
    rootKey === "erp_leaves_v1"
  ) {
    return isHrResetPushPending();
  }
  if (!isHrOperationalKey(rootKey) && !isHrOperationalKey(storageKey)) return false;
  if (preferred === "left" || isHrResetPushPending()) return true;
  return isGooglePayrollWipeKey(rootKey) && isGooglePayrollResetPushPending();
}

export function mergeSyncValues(
  local: string | null | undefined,
  cloud: string | null | undefined,
  storageKey: string,
  tombstones: TombstoneMap,
  preferred: MergePreferred = "right",
): string | null {
  if (storageKey === ERP_SYNC_TOMBSTONE_KEY) {
    return stringifyTombstoneMap(mergeTombstoneMaps(parseTombstoneMap(local), parseTombstoneMap(cloud)));
  }
  if (storageKey === PAYROLL_SHEET_REMOVED_SYNC_KEY) {
    const leftTs = payrollRemovedUpdatedAt(local);
    const rightTs = payrollRemovedUpdatedAt(cloud);
    if (leftTs || rightTs) {
      const winner = leftTs >= rightTs ? local : cloud;
      return isAbsentSyncValue(winner) ? null : String(winner);
    }
    const winner = preferred === "left" ? local : cloud;
    if (isAbsentSyncValue(winner)) {
      return preferred === "left" ? (isAbsentSyncValue(cloud) ? null : String(cloud)) : local == null ? null : String(local);
    }
    return String(winner);
  }
  if (isHrEmptyLocalWin(storageKey, local == null ? null : String(local), preferred, cloud == null ? null : String(cloud))) {
    const kept = local == null || local === "" ? "{}" : String(local);
    return storageKey === "erp_google_payroll_v1" || storageKey.startsWith("erp_google_payroll_v1::")
      ? sanitizeGooglePayrollRunsValue(kept)
      : kept;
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
      return applyTombstonesToValue(storageKey, JSON.stringify(mergeArrays(a, b, preferred)), tombstones);
    }
    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        const lv = a[key];
        const rv = b[key];
        if (lv === undefined) out[key] = rv;
        else if (rv === undefined) out[key] = lv;
        else if (Array.isArray(lv) && Array.isArray(rv)) out[key] = mergeArrays(lv, rv, preferred);
        else if (isPlainObject(lv) && isPlainObject(rv)) {
          const nested = mergeSyncValues(
            JSON.stringify(lv),
            JSON.stringify(rv),
            `${storageKey}::${key}`,
            tombstones,
            preferred,
          );
          out[key] = nested != null ? JSON.parse(nested) : preferred === "left" ? lv : rv;
        } else {
          out[key] = preferred === "left" ? lv : rv;
        }
      }
      const merged = applyTombstonesToValue(storageKey, JSON.stringify(out), tombstones);
      return storageKey === "erp_google_payroll_v1" ? sanitizeGooglePayrollRunsValue(merged) : merged;
    }
  } catch {
    /* scalar / non-JSON: last write on the preferred side wins */
  }
  const fallback = preferred === "left" && local != null ? String(local) : String(cloud);
  const applied = applyTombstonesToValue(storageKey, fallback, tombstones);
  return storageKey === "erp_google_payroll_v1" ? sanitizeGooglePayrollRunsValue(applied) : applied;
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
  const filtered = applyTombstonesToValue(storageKey, nextRaw, merged);
  const value = stampChangedArrayItems(previousRaw, filtered, ts);
  return {
    value,
    tombstones: merged,
    tombstonesChanged: JSON.stringify(tombstones) !== JSON.stringify(merged),
  };
}
