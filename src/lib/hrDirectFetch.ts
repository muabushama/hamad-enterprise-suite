import { useEffect } from "react";
import { ERP_CLOUD_ORIGIN, ERP_SYNC_API_URL } from "@/lib/cloudEndpoints";
import {
  applyAuthoritativeSyncRows,
  clearLocalSyncKeys,
  isPayrollSheetSyncHeld,
  type CloudSyncKvRow,
} from "@/lib/cloudSync";
import { durableDelete } from "@/lib/durableLocalBackup";
import { ERP_EMPLOYEES_CHANGED_EVENT, sanitizeEmployeesStorageValue } from "@/lib/employeesStorage";
import { ERP_GOOGLE_PAYROLL_EVENT } from "@/lib/googlePayrollStorage";
import { HR_DIRECT_FLAG_KEY, HR_DIRECT_KEYS } from "@/lib/hrDirectKeys";
import { HR_PURGED_EMPLOYEES_KEY, mergePurgedStorageValue } from "@/lib/hrPurgedEmployees";
import { ERP_PAYROLL_CHANGED_EVENT, isPayrollLocalEditFresh } from "@/lib/payrollStorage";

const WORKSPACE_ID = import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
const HR_POLL_MS = 15_000;

function cacheBustUrl(url: string) {
  const join = url.includes("?") ? "&" : "?";
  return `${url}${join}t=${Date.now()}`;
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

async function fetchJson(url: string, headers: Record<string, string>, timeoutMs = 8000) {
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

function asRows(raw: unknown): CloudSyncKvRow[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { keys?: unknown })?.keys) ? (raw as { keys: unknown[] }).keys : [];
  const wanted = new Set<string>(HR_DIRECT_KEYS);
  const rows: CloudSyncKvRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as { storage_key?: unknown; value?: unknown; updated_at_ms?: unknown };
    const key = String(row.storage_key || "");
    if (!wanted.has(key)) continue;
    rows.push({
      storage_key: key,
      value: row.value == null ? "" : String(row.value),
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

export async function fetchHrKeysFromServer(): Promise<CloudSyncKvRow[]> {
  const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const supabaseKey = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "");
  if (supabaseUrl && supabaseKey) {
    const inList = HR_DIRECT_KEYS.map((key) => `"${key}"`).join(",");
    const url = cacheBustUrl(
      `${supabaseUrl}/rest/v1/erp_sync_kv?select=storage_key,value,updated_at_ms&workspace_id=eq.${encodeURIComponent(WORKSPACE_ID)}&storage_key=in.(${inList})`,
    );
    const { response, body } = await fetchJson(url, supabaseHeaders());
    if (response.ok) return asRows(body);
  }

  if (ERP_CLOUD_ORIGIN || ERP_SYNC_API_URL) {
    const url = cacheBustUrl(`${ERP_SYNC_API_URL}?workspace=${encodeURIComponent(WORKSPACE_ID)}`);
    const { response, body } = await fetchJson(url, apiHeaders());
    if (response.ok) return asRows(body);
  }

  throw new Error("تعذر جلب بيانات الموارد البشرية من السحابة");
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
  applyAuthoritativeSyncRows(rows);
  notifyHrPages();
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
