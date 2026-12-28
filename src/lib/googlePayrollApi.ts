import { ERP_CLOUD_ORIGIN } from "@/lib/cloudEndpoints";
import { supabase } from "@/integrations/supabase/client";

export type GoogleConnectionStatus = {
  configured: boolean;
  connected: boolean;
  email?: string;
  accountName?: string;
  connectedAt?: string;
  error?: string;
};

export type GoogleSheetValues = {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  title?: string;
  modifiedTime?: string;
  sheets: Array<{
    title: string;
    sheetId?: number;
    headers: string[];
    keyRow?: string[];
    headerBg?: string[];
    rowBg?: string[];
    rows: Array<Array<{ input: string; formula?: string; effective?: string }>>;
  }>;
};

export type GoogleSheetTarget = { spreadsheetId: string; tab?: string; sheetId?: number };

export function googleApiError(res: { ok: boolean }): string {
  return String((res as { error?: unknown }).error || "تعذر الاتصال بـ Google");
}

export function isGoogleAuthError(message?: string | null): boolean {
  return /منتهي أو ملغي|غير مربوط|invalid_grant|expired|revoked|unauthenticated|unauthorized|token has been/i.test(
    String(message || ""),
  );
}

type ApiOk<T> = { ok: true } & T;
type ApiErr = { ok: false; error: string; configured?: boolean; auth?: boolean };

async function endpoint(): Promise<string> {
  const url = import.meta.env.VITE_SUPABASE_URL;
  if (url) return `${String(url).replace(/\/$/, "")}/functions/v1/google-payroll`;
  if (ERP_CLOUD_ORIGIN) return `${ERP_CLOUD_ORIGIN}/api/google-payroll`;
  return "/api/google-payroll";
}

function anonKey() {
  return String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "");
}

export async function googlePayrollRequest<T>(action: string, body: Record<string, unknown> = {}): Promise<ApiOk<T> | ApiErr> {
  try {
    const url = `${await endpoint()}?action=${encodeURIComponent(action)}`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const key = anonKey();
    if (key) headers.Authorization = `Bearer ${key}`;
    headers.apikey = key;
    const workspace = import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
    const payload = { workspace, ...body };
    if (typeof payload.spreadsheetId === "string") {
      payload.spreadsheetId = parseGoogleSpreadsheetId(payload.spreadsheetId) || payload.spreadsheetId;
    }
    const res = await fetch(url, {
      method: action === "oauth_callback" ? "GET" : "POST",
      headers,
      body: action === "oauth_callback" ? undefined : JSON.stringify(payload),
    });
    const raw = await res.text();
    let data: ApiOk<T> | ApiErr | undefined;
    try {
      data = raw ? (JSON.parse(raw) as ApiOk<T> | ApiErr) : undefined;
    } catch {
      data = undefined;
    }
    if (!data || typeof data !== "object") {
      const error = res.ok ? "رد غير مفهوم من خدمة Google" : raw.trim().slice(0, 180) || `HTTP ${res.status}`;
      return { ok: false, error, auth: res.status === 401 || isGoogleAuthError(error) };
    }
    if (!res.ok && !("ok" in data)) {
      return { ok: false, error: `HTTP ${res.status}`, auth: res.status === 401 };
    }
    if (!data.ok && (res.status === 401 || data.auth || isGoogleAuthError(data.error))) {
      return { ...data, ok: false, auth: true };
    }
    return data;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "تعذر الاتصال بخدمة Google" };
  }
}

export async function googleConnectionStatus(): Promise<GoogleConnectionStatus> {
  const res = await googlePayrollRequest<GoogleConnectionStatus>("status");
  if (!res.ok) return { configured: res.configured !== false, connected: false, error: res.error };
  return res;
}

export async function startGoogleOAuth(returnTo: string) {
  return googlePayrollRequest<{ url: string }>("oauth_start", { returnTo });
}

export async function disconnectGoogleAccount() {
  return googlePayrollRequest("disconnect");
}

export async function createGooglePayrollSpreadsheet(input: {
  title: string;
  values: string[][] | Array<Array<string | number>>;
  locale?: string;
}) {
  return googlePayrollRequest<{ spreadsheetId: string; spreadsheetUrl: string }>("sheets_create", input);
}

export async function readGooglePayrollSpreadsheet(spreadsheetId: string, tab?: string, sheetId?: number) {
  return googlePayrollRequest<GoogleSheetValues>("sheets_get", { spreadsheetId, tab, sheetId });
}

/** كتابة عواميد السيستم (sys_*) وخانات الربط المخفية بس — السيرفر يرفض أي عمود تاني */
export async function writeGoogleSheetCells(
  target: GoogleSheetTarget,
  input: {
    ensureColumns?: Array<{ key: string; label: string }>;
    cells?: Array<{ employeeId: string; key: string; value: number | "" }>;
    identity?: Array<{ row: number; code?: string; name?: string; employeeId: string; payrollRowId?: string }>;
    netHeader?: string;
    refreshFinal?: boolean;
  },
) {
  return googlePayrollRequest<{ written: number; rejected: string[]; missing: string[]; columns: Record<string, number> }>(
    "sheets_write_cells",
    { ...target, ...input },
  );
}

/** حذف صفوف حمرا بس — السيرفر يتأكد من اللون والكود قبل المسح */
export async function deleteGoogleSheetRows(target: GoogleSheetTarget, rows: Array<{ row: number; employeeId: string; code?: string }>) {
  return googlePayrollRequest<{ deleted: string[]; skipped: string[] }>("sheets_delete_rows", { ...target, rows });
}

/** يحذف الصفوف المكررة بنفس الموظف ويبقي أول صف فقط */
export async function dedupeGoogleSheetEmployees(target: GoogleSheetTarget) {
  return googlePayrollRequest<{ deleted: number; rows: number[] }>("sheets_dedupe_employees", { ...target });
}

/** صف جديد لموظف من السيستم — بينسخ معادلات العميل من الصف اللي فوقه */
export async function appendGoogleSheetEmployee(
  target: GoogleSheetTarget,
  employee: { employeeId: string; payrollRowId?: string; code?: string; name?: string; jobTitle?: string; baseSalary?: string | number },
) {
  return googlePayrollRequest<{ existing: boolean; row: number }>("sheets_append_employee", { ...target, employee });
}

/** نداء رخيص لمعرفة إن الشيت اتعدل — بديل القراءة الكاملة في التسميع الحي */
export async function googleSheetModifiedTime(spreadsheetId: string) {
  return googlePayrollRequest<{ spreadsheetId: string; modifiedTime?: string; title?: string }>("sheets_meta", {
    spreadsheetId,
  });
}

export async function writeGooglePayrollSpreadsheet(input: {
  spreadsheetId: string;
  values: string[][] | Array<Array<string | number>>;
  tab?: string;
  lock?: boolean;
}) {
  return googlePayrollRequest("sheets_update", input);
}

export async function duplicateGooglePayrollSpreadsheet(spreadsheetId: string, title: string) {
  return googlePayrollRequest<{ spreadsheetId: string; spreadsheetUrl: string }>("sheets_duplicate", {
    spreadsheetId,
    title,
  });
}

export function googleSheetsOpenUrl(spreadsheetId: string) {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

/** يقبل اللينك الكامل أو الـ ID */
export function parseGoogleSpreadsheetId(input: string): string {
  const raw = String(input || "").trim().replace(/^['"]|['"]$/g, "");
  if (!raw) return "";
  const fromPath = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (fromPath?.[1]) return fromPath[1];
  const fromOpen = raw.match(/[?&]id=([a-zA-Z0-9-_]+)/i);
  if (fromOpen?.[1]) return fromOpen[1];
  const fromDocs = raw.match(/docs\.google\.com\/open\?id=([a-zA-Z0-9-_]+)/i);
  if (fromDocs?.[1]) return fromDocs[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(raw)) return raw;
  return "";
}

export async function supabaseSessionHint() {
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session);
  } catch {
    return false;
  }
}
