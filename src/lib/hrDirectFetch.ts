import { useEffect } from "react";
import { supabaseKv } from "@/integrations/supabase/client";
import { ERP_CLOUD_ORIGIN, ERP_SYNC_API_URL } from "@/lib/cloudEndpoints";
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
import { coerceSyncValue } from "@/lib/cloudSyncMerge";
import { HR_DIRECT_FLAG_KEY, HR_DIRECT_KEYS } from "@/lib/hrDirectKeys";
import { HR_PURGED_EMPLOYEES_KEY, mergePurgedStorageValue } from "@/lib/hrPurgedEmployees";
import { ERP_PAYROLL_CHANGED_EVENT, isPayrollLocalEditFresh } from "@/lib/payrollStorage";

const WORKSPACE_ID = import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseKv as any;
const HR_POLL_MS = 20_000;
const ATTENDANCE_POLL_MS = 12_000;
const ATTENDANCE_LIVE_KEYS = [ATTENDANCE_KEY, ATTENDANCE_PRESENCE_KEY] as const;
const PUNCH_SITE_KEYS = ["erp_employees_v1", "erp_hr_work_locations_v1", "erp_hr_shifts_v1"] as const;
const PUNCH_CONTEXT_KEYS = [...ATTENDANCE_LIVE_KEYS, ...PUNCH_SITE_KEYS] as const;

function cacheBustUrl(url: string) {
  const join = url.includes("?") ? "&" : "?";
  return `${url}${join}t=${Date.now()}`;
}

/** PostgREST `in` list: unquoted identifiers. Do not add `t=` — unknown params become column filters and 400. */
export function supabaseKvInUrl(baseUrl: string, workspaceId: string, keys: readonly string[]) {
  const origin = baseUrl.replace(/\/$/, "");
  const inList = keys.filter(Boolean).join(",");
  return `${origin}/rest/v1/erp_sync_kv?select=storage_key,value,updated_at_ms&workspace_id=eq.${encodeURIComponent(workspaceId)}&storage_key=in.(${inList})`;
}

function supabaseHeaders(): Record<string, string> {
  const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "");
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
  };
}

function apiHeaders(): Record<string, string> {
  const token = import.meta.env.VITE_ERP_API_TOKEN;
  return {
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchJson(url: string, headers: Record<string, string>, timeoutMs = 20_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { cache: "no-store", headers, signal: controller.signal });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { response, body };
  } finally {
    clearTimeout(timer);
  }
}

function asRows(raw: unknown, keys: readonly string[] = HR_DIRECT_KEYS): CloudSyncKvRow[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { keys?: unknown })?.keys) ? (raw as { keys: unknown[] }).keys : [];
  const wanted = new Set<string>(keys);
  const rows: CloudSyncKvRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as { storage_key?: unknown; value?: unknown; updated_at_ms?: unknown };
    const key = String(row.storage_key || "");
    if (!wanted.has(key)) continue;
    rows.push({
      storage_key: key,
      value: coerceSyncValue(row.value) ?? "",
      updated_at_ms: Number(row.updated_at_ms) || 0,
    });
  }
  return rows;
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
  const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const supabaseKey = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "");
  if (supabaseUrl && supabaseKey) {
    try {
      const { data, error } = await db
        .from("erp_sync_kv")
        .select("storage_key,value,updated_at_ms")
        .eq("workspace_id", WORKSPACE_ID)
        .in("storage_key", [...keys]);
      if (!error && data) {
        const rows = asRows(data, keys);
        if (rows.length || Array.isArray(data)) return rows;
      }
    } catch (error) {
      console.warn("[hrDirectFetch] supabase client read failed", error);
    }
    const { response, body } = await fetchJson(supabaseKvInUrl(supabaseUrl, WORKSPACE_ID, keys), supabaseHeaders());
    if (response.ok) return asRows(body, keys);
  }

  if (ERP_CLOUD_ORIGIN || ERP_SYNC_API_URL) {
    const url = cacheBustUrl(`${ERP_SYNC_API_URL}?workspace=${encodeURIComponent(WORKSPACE_ID)}`);
    const { response, body } = await fetchJson(url, apiHeaders());
    if (response.ok) return asRows(body, keys);
  }

  throw new Error("تعذر جلب بيانات الموارد البشرية من السحابة");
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
    const timer = setInterval(() => {
      void run();
    }, ATTENDANCE_POLL_MS);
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
      clearInterval(timer);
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
    const timer = setInterval(() => {
      void run();
    }, HR_POLL_MS);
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
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, onAfter]);
}
