import { isHrOperationalKey, isHrResetPushPending, isGooglePayrollResetPushPending, isGooglePayrollWipeKey, isGooglePayrollCleared, hrResetAtMs } from "@/lib/systemDataBackup";
import { uniqueRowsByPayrollIdentity } from "@/lib/payrollRowMatch";
import { isAttendanceOutsideLocalWindow } from "@/lib/localStorageQuota";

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

export function coerceSyncValue(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

/** Unwrap jsonb / double-encoded JSON / { items|rows|value: [...] } into the inner value. */
export function unwrapSyncJson(raw?: unknown): unknown {
  let value: unknown = raw;
  for (let i = 0; i < 4; i += 1) {
    if (typeof value !== "string") break;
    const text = value.trim();
    if (!text || text === "null") return null;
    try {
      value = JSON.parse(text);
    } catch {
      return i === 0 ? raw : value;
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of ["items", "rows", "keys", "value"]) {
      const inner = obj[key];
      if (Array.isArray(inner)) return inner;
      if (inner == null) continue;
      const nested = unwrapSyncJson(inner);
      if (Array.isArray(nested)) return nested;
    }
  }
  return value;
}

export function parseSyncObjectArray(raw?: unknown): Array<Record<string, unknown>> {
  const parsed = unwrapSyncJson(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item));
}

function rowMatchesId(row: Record<string, unknown>, id: string) {
  return String(row.id ?? "").trim() === id || String(row.employeeId ?? "").trim() === id;
}

export function syncValueRecordIds(raw?: unknown): string[] {
  const ids = new Set<string>();
  for (const row of parseSyncObjectArray(raw)) {
    const id = String(row.id ?? "").trim();
    const employeeId = String(row.employeeId ?? "").trim();
    if (id) ids.add(id);
    if (employeeId) ids.add(employeeId);
  }
  return [...ids];
}

export function attendanceValueHasRequired(raw: unknown, requiredIds: Array<string | number> = []): boolean {
  const needed = requiredIds.map((id) => String(id ?? "").trim()).filter(Boolean);
  const rows = parseSyncObjectArray(raw);
  if (!needed.length) return rows.length > 0;
  return needed.every((id) => rows.some((row) => rowMatchesId(row, id)));
}

export function normalizeAttendanceValue(raw?: unknown): string {
  return JSON.stringify(parseSyncObjectArray(raw));
}

/** Keep required punch/employee rows even if merge or tombstones dropped them. */
export function ensureRecordIdsInValue(
  base: string | null | undefined,
  source: string | null | undefined,
  requiredIds: Array<string | number> = [],
): string {
  const needed = requiredIds.map((id) => String(id ?? "").trim()).filter(Boolean);
  const baseRows = parseSyncObjectArray(base);
  const sourceRows = parseSyncObjectArray(source);
  if (!needed.length) return JSON.stringify(baseRows.length ? baseRows : sourceRows);
  const extra: Array<Record<string, unknown>> = [];
  for (const id of needed) {
    if (baseRows.some((row) => rowMatchesId(row, id))) continue;
    const row = sourceRows.find((item) => rowMatchesId(item, id));
    if (!row) continue;
    extra.push(row);
  }
  return JSON.stringify([...extra, ...baseRows]);
}

export function isAbsentSyncValue(value?: string | null): boolean {
  if (value == null) return true;
  const text = String(value).trim();
  return !text || text === "null";
}

export function isCloudWipeSentinel(value?: string | null): boolean {
  const text = String(value || "").trim();
  if (!text) return false;
  if (text === '{"_wiped":true}') return true;
  try {
    const parsed = JSON.parse(text) as { _wiped?: unknown };
    return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed._wiped === true);
  } catch {
    return false;
  }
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
  const wanted = String(id).trim();
  const deadAt = Number(dead[wanted] || dead[wanted.toUpperCase()] || dead[wanted.toLowerCase()] || 0);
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
  const aliases = new Set([...drop].flatMap((id) => [id, id.toUpperCase(), id.toLowerCase()]));
  for (const id of Object.keys(current)) {
    if (aliases.has(id) || aliases.has(id.toUpperCase()) || aliases.has(id.toLowerCase())) delete current[id];
  }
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
    const attendanceLike = row.checkIn != null || row.checkInAt != null || row.checkOut != null;
    const id = attendanceLike
      ? row.id
      : row.id ?? row.sku ?? row.code ?? row.key ?? row.invoiceId ?? row.productId ?? row.employeeId;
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
      if (!nextIds.has(id)) {
        if (storageKey === "erp_attendance_v2" && isAttendanceOutsideLocalWindow(item)) return;
        removed[id] = ts;
      }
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
  const olderOut = String(older.checkOut ?? "").trim();
  const mergedOut = String(merged.checkOut ?? "").trim();
  if (olderOut && olderOut !== "-" && (!mergedOut || mergedOut === "-") && rowUpdatedAtMs(older) >= rowUpdatedAtMs(newer)) {
    merged.checkOut = older.checkOut;
    if (older.checkOutAt != null) merged.checkOutAt = older.checkOutAt;
    if (older.checkOutLocation != null) merged.checkOutLocation = older.checkOutLocation;
    if (older.status) merged.status = older.status;
  }
  for (const field of LOGIN_FIELDS) {
    const newerVal = String(newer[field] ?? "").trim();
    const olderVal = String(older[field] ?? "").trim();
    if (!newerVal && olderVal) merged[field] = older[field];
  }
  const newerHasSites = Array.isArray(newer.workLocationIds);
  if (newerHasSites) {
    merged.workLocationIds = newer.workLocationIds;
    merged.primaryWorkLocationId = newer.primaryWorkLocationId;
    merged.defaultAttendanceLocationId = newer.defaultAttendanceLocationId;
  } else if (Array.isArray(older.workLocationIds)) {
    merged.workLocationIds = older.workLocationIds;
    if (older.primaryWorkLocationId != null) merged.primaryWorkLocationId = older.primaryWorkLocationId;
    if (older.defaultAttendanceLocationId != null) merged.defaultAttendanceLocationId = older.defaultAttendanceLocationId;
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
      next.rows = uniqueRowsByPayrollIdentity(
        rows.filter((row) => {
          if (!row || typeof row !== "object") return false;
          const item = row as { employeeId?: string; id?: string; code?: string };
          return !isIdTombstoned("erp_employees_v1", item.employeeId) && !isIdTombstoned("erp_employees_v1", item.id);
        }) as Array<{ employeeId?: string; id?: string; code?: string; name?: string }>,
      );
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
  // قائمة منتجات فاضية محلية متكسبش على منتجات السحابة — ده كان بيمسح الكتالوج.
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
