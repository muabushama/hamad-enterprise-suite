/** موظفين اتحذفوا نهائي من الشيت (صف أحمر) — ما يرجعوش من السحابة ولا من الشيت ولا يتاخد كودهم تاني */
export const HR_PURGED_EMPLOYEES_KEY = "erp_hr_purged_employee_ids_v1";

type PurgedStore = { updatedAtMs: number; ids: Record<string, number> };

function readStore(): PurgedStore {
  if (typeof localStorage === "undefined") return { updatedAtMs: 0, ids: {} };
  try {
    const parsed = JSON.parse(localStorage.getItem(HR_PURGED_EMPLOYEES_KEY) || "null") as Partial<PurgedStore> | string[] | null;
    if (Array.isArray(parsed)) {
      return { updatedAtMs: 0, ids: Object.fromEntries(parsed.map((id) => [String(id), 1])) };
    }
    const ids: Record<string, number> = {};
    for (const [id, at] of Object.entries(parsed?.ids || {})) {
      const key = normalizePurgedId(id);
      if (key) ids[key] = Number(at) || 1;
    }
    return { updatedAtMs: Number(parsed?.updatedAtMs) || 0, ids };
  } catch {
    return { updatedAtMs: 0, ids: {} };
  }
}

export function normalizePurgedId(value?: string | null): string {
  return String(value ?? "").trim().toUpperCase();
}

export function loadPurgedEmployeeIds(): Set<string> {
  return new Set(Object.keys(readStore().ids));
}

export function isEmployeePurged(...ids: Array<string | null | undefined>): boolean {
  const purged = readStore().ids;
  return ids.some((id) => {
    const key = normalizePurgedId(id);
    return Boolean(key && purged[key]);
  });
}

/** القيمة الجاية من السحابة تتدمج مع المحلي — الحذف النهائي ما يتلغيش بقيمة أقدم */
export function mergePurgedStorageValue(remote?: string | null): string {
  const local = readStore();
  let incoming: Record<string, number> = {};
  let remoteAt = 0;
  try {
    const parsed = JSON.parse(remote || "null") as Partial<PurgedStore> | string[] | null;
    if (Array.isArray(parsed)) incoming = Object.fromEntries(parsed.map((id) => [normalizePurgedId(id), 1]));
    else {
      incoming = parsed?.ids || {};
      remoteAt = Number(parsed?.updatedAtMs) || 0;
    }
  } catch {
    incoming = {};
  }
  const ids = { ...local.ids };
  for (const [id, at] of Object.entries(incoming)) {
    const key = normalizePurgedId(id);
    if (key && !ids[key]) ids[key] = Number(at) || 1;
  }
  return JSON.stringify({ updatedAtMs: Math.max(local.updatedAtMs, remoteAt), ids });
}

export function markEmployeesPurged(ids: Array<string | null | undefined>) {
  if (typeof localStorage === "undefined") return;
  const store = readStore();
  const now = Date.now();
  let changed = false;
  for (const id of ids) {
    const key = normalizePurgedId(id);
    if (!key || store.ids[key]) continue;
    store.ids[key] = now;
    changed = true;
  }
  if (!changed) return;
  localStorage.setItem(HR_PURGED_EMPLOYEES_KEY, JSON.stringify({ updatedAtMs: now, ids: store.ids }));
}
