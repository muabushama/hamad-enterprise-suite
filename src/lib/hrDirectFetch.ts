import { useEffect } from "react";
import {
  applyAuthoritativeSyncRows,
  applyRemoteSyncRows,
  clearLocalSyncKeys,
  ERP_CLOUD_SYNC_EVENT,
  isPayrollSheetSyncHeld,
  type CloudSyncKvRow,
} from "@/lib/cloudSync";
import { ATTENDANCE_KEY, ERP_ATTENDANCE_CHANGED_EVENT } from "@/lib/attendanceStorage";
import { ATTENDANCE_PRESENCE_KEY, ERP_ATTENDANCE_PRESENCE_EVENT } from "@/lib/attendancePresence";
import { durableDelete } from "@/lib/durableLocalBackup";
import { ERP_EMPLOYEES_CHANGED_EVENT, sanitizeEmployeesStorageValue } from "@/lib/employeesStorage";
import { ERP_GOOGLE_PAYROLL_EVENT } from "@/lib/googlePayrollStorage";
import { HR_DIRECT_FLAG_KEY, HR_DIRECT_KEYS } from "@/lib/hrDirectKeys";
import { HR_PURGED_EMPLOYEES_KEY, mergePurgedStorageValue } from "@/lib/hrPurgedEmployees";
import { ERP_PAYROLL_CHANGED_EVENT, isPayrollLocalEditFresh } from "@/lib/payrollStorage";

const ATTENDANCE_LIVE_KEYS = [ATTENDANCE_KEY, ATTENDANCE_PRESENCE_KEY] as const;
const PUNCH_SITE_KEYS = ["erp_employees_v1", "erp_hr_work_locations_v1", "erp_hr_shifts_v1"] as const;
const PUNCH_CONTEXT_KEYS = [...ATTENDANCE_LIVE_KEYS, ...PUNCH_SITE_KEYS] as const;

/** Legacy URL helper kept for tests; HR reads go through SQL hydrate. */
export function supabaseKvInUrl(baseUrl: string, workspaceId: string, keys: readonly string[]) {
  const origin = baseUrl.replace(/\/$/, "");
  const inList = keys.filter(Boolean).join(",");
  return `${origin}/rest/v1/erp_sync_kv?select=storage_key,value,updated_at_ms&workspace_id=eq.${encodeURIComponent(workspaceId)}&storage_key=in.(${inList})`;
}

export async function purgePoisonedHrCursor(): Promise<boolean> {
  if (typeof localStorage === "undefined") return false;
  if (localStorage.getItem(HR_DIRECT_FLAG_KEY) === "done") return false;
  clearLocalSyncKeys([...HR_DIRECT_KEYS], { clearLastSeen: true });
  await Promise.all(HR_DIRECT_KEYS.map((key) => durableDelete(key)));
  Storage.prototype.setItem.call(localStorage, HR_DIRECT_FLAG_KEY, "done");
  return true;
}

async function fetchKeysFromServer(keys: readonly string[]): Promise<CloudSyncKvRow[]> {
  const { hydrateDomain } = await import("@/lib/db/hydrate");
  const { committedMeta, peekCommitted } = await import("@/lib/erpCommittedCache");
  const rows: CloudSyncKvRow[] = [];
  for (const key of keys) {
    try {
      await hydrateDomain(key);
    } catch (error) {
      console.warn("[hrDirectFetch] SQL hydrate failed", key, error);
    }
    const value = peekCommitted(key);
    if (value == null) continue;
    rows.push({
      storage_key: key,
      value,
      updated_at_ms: committedMeta(key)?.updatedAtMs || Date.now(),
    });
  }
  return rows;
}

export async function fetchHrKeysFromServer(): Promise<CloudSyncKvRow[]> {
  return fetchKeysFromServer(HR_DIRECT_KEYS);
}

export async function refreshAttendanceFromServer(): Promise<CloudSyncKvRow[]> {
  const rows = await fetchKeysFromServer(PUNCH_CONTEXT_KEYS);
  const attendanceRows = rows.filter((row) =>
    (ATTENDANCE_LIVE_KEYS as readonly string[]).includes(row.storage_key),
  );
  const siteRows = rows.filter((row) => (PUNCH_SITE_KEYS as readonly string[]).includes(row.storage_key));
  if (attendanceRows.length) applyRemoteSyncRows(attendanceRows);
  if (siteRows.length) applyAuthoritativeSyncRows(siteRows);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ERP_ATTENDANCE_CHANGED_EVENT));
    window.dispatchEvent(new Event(ERP_ATTENDANCE_PRESENCE_EVENT));
    window.dispatchEvent(new Event(ERP_EMPLOYEES_CHANGED_EVENT));
    window.dispatchEvent(new Event(ERP_CLOUD_SYNC_EVENT));
  }
  return rows;
}

export function useAttendanceServerRefresh(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = async () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        await refreshAttendanceFromServer();
      } catch (error) {
        console.warn("[attendanceLive] refresh failed", error);
      }
    };
    void run();
    const onFocus = () => {
      void run();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);
}

function rowsSafeToApply(rows: CloudSyncKvRow[]): CloudSyncKvRow[] {
  const skipPayroll = isPayrollSheetSyncHeld() || isPayrollLocalEditFresh();
  if (!skipPayroll) return rows;
  return rows.filter(
    (row) => row.storage_key !== "erp_payroll_v1" && row.storage_key !== "erp_payroll_runs_v1",
  );
}

function notifyHrPages() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ERP_EMPLOYEES_CHANGED_EVENT));
  window.dispatchEvent(new Event(ERP_GOOGLE_PAYROLL_EVENT));
  window.dispatchEvent(new Event(ERP_PAYROLL_CHANGED_EVENT));
}

export async function refreshHrFromServer(): Promise<CloudSyncKvRow[]> {
  await purgePoisonedHrCursor();
  const rows = rowsSafeToApply(await fetchHrKeysFromServer()).map((row) => {
    if (row.storage_key === "erp_employees_v1") return { ...row, value: sanitizeEmployeesStorageValue(row.value) };
    if (row.storage_key === HR_PURGED_EMPLOYEES_KEY) return { ...row, value: mergePurgedStorageValue(row.value) };
    return row;
  });
  const attendanceRows = rows.filter((row) => ATTENDANCE_LIVE_KEYS.includes(row.storage_key as (typeof ATTENDANCE_LIVE_KEYS)[number]));
  const otherRows = rows.filter((row) => !ATTENDANCE_LIVE_KEYS.includes(row.storage_key as (typeof ATTENDANCE_LIVE_KEYS)[number]));
  if (attendanceRows.length) applyRemoteSyncRows(attendanceRows);
  applyAuthoritativeSyncRows(otherRows);
  notifyHrPages();
  if (attendanceRows.length && typeof window !== "undefined") {
    window.dispatchEvent(new Event(ERP_ATTENDANCE_CHANGED_EVENT));
    window.dispatchEvent(new Event(ERP_ATTENDANCE_PRESENCE_EVENT));
  }
  return rows;
}

export function useHrServerRefresh(enabled = true, onAfter?: (ok: boolean) => void) {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = async () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      let ok = false;
      try {
        await refreshHrFromServer();
        ok = true;
      } catch (error) {
        console.warn("[hrDirectFetch] refresh failed", error);
      } finally {
        if (!cancelled) onAfter?.(ok);
      }
    };
    void run();
    const onFocus = () => {
      void run();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, onAfter]);
}
