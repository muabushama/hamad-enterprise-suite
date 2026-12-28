/** موظفين اتحذفوا نهائي من الشيت (صف أحمر) — ما يرجعوش من السحابة ولا من الشيت ولا يتاخد كودهم تاني */
export const HR_PURGED_EMPLOYEES_KEY = "erp_hr_purged_employee_ids_v1";

type PurgedStore = { updatedAtMs: number; ids: Record<string, number>; cleared?: Record<string, number> };

function readStore(): PurgedStore {
  if (typeof localStorage === "undefined") return { updatedAtMs: 0, ids: {} };
  try {
    const parsed = JSON.parse(localStorage.getItem(HR_PURGED_EMPLOYEES_KEY) || "null") as Partial<PurgedStore> | string[] | null;
    if (Array.isArray(parsed)) {
      return { updatedAtMs: 0, ids: Object.fromEntries(parsed.map((id) => [String(id), 1])), cleared: {} };
    }
    const ids: Record<string, number> = {};
    for (const [id, at] of Object.entries(parsed?.ids || {})) {
      const key = normalizePurgedId(id);
      if (key) ids[key] = Number(at) || 1;
    }
    const cleared: Record<string, number> = {};
    for (const [id, at] of Object.entries(parsed?.cleared || {})) {
      const key = normalizePurgedId(id);
      if (key) cleared[key] = Number(at) || 1;
    }
    return { updatedAtMs: Number(parsed?.updatedAtMs) || 0, ids, cleared };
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
  const incomingCleared: Record<string, number> = {};
  try {
    const parsed = JSON.parse(remote || "null") as Partial<PurgedStore> | null;
    for (const [id, at] of Object.entries(parsed?.cleared || {})) {
      const key = normalizePurgedId(id);
      if (key) incomingCleared[key] = Number(at) || 1;
    }
  } catch {
    /* قائمة قديمة من غير ختم إلغاء */
  }
  const cleared: Record<string, number> = { ...(local.cleared || {}) };
  for (const [id, at] of Object.entries(incomingCleared)) {
    cleared[id] = Math.max(cleared[id] || 0, Number(at) || 1);
  }
  const ids: Record<string, number> = {};
  for (const [id, at] of Object.entries({ ...incoming, ...local.ids })) {
    const key = normalizePurgedId(id);
    if (!key) continue;
    const purgeAt = Math.max(Number(at) || 1, Number(local.ids[key] || 0), Number(incoming[key] || incoming[id] || 0));
    if ((cleared[key] || 0) >= purgeAt) continue;
    ids[key] = purgeAt;
  }
  return JSON.stringify({ updatedAtMs: Math.max(local.updatedAtMs, remoteAt), ids, cleared });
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
  for (const id of ids) {
    const key = normalizePurgedId(id);
    if (key && store.cleared?.[key]) delete store.cleared[key];
  }
  localStorage.setItem(HR_PURGED_EMPLOYEES_KEY, JSON.stringify({ updatedAtMs: now, ids: store.ids, cleared: store.cleared || {} }));
}

/** صف لسه موجود في الشيت الحي: القائمة السودا ما تخفيهوش عن الموظفين */
export function unmarkEmployeesPurged(ids: Array<string | null | undefined>) {
  if (typeof localStorage === "undefined") return;
  const store = readStore();
  const now = Date.now();
  store.cleared = store.cleared || {};
  let changed = false;
  for (const id of ids) {
    const key = normalizePurgedId(id);
    if (!key) continue;
    if (store.ids[key]) {
      delete store.ids[key];
      changed = true;
    }
    if ((store.cleared[key] || 0) < now) {
      store.cleared[key] = now;
      changed = true;
    }
  }
  if (!changed) return;
  localStorage.setItem(HR_PURGED_EMPLOYEES_KEY, JSON.stringify({ updatedAtMs: now, ids: store.ids, cleared: store.cleared }));
}
