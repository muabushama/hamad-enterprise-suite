import { getErpAccessToken, setErpAccessToken } from "@/integrations/supabase/client";
import { canonicalDevicePayloadJson } from "@/lib/employeeDeviceAccess";
import { ensureDeviceKey, getDeviceMeta, hasSecureDeviceBridge, signDevicePayload } from "@/lib/appDeviceBridge";
import { isDeviceBindEnforced } from "@/lib/deviceBindSettings";

const ACCESS_KEY = "erp_access_jwt";
const REFRESH_KEY = "erp_refresh_token";

const FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/erp-access`;
const ANON = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export type ErpAccessSession = {
  accessToken: string;
  refreshToken: string;
  role: "admin" | "hr" | "employee";
  employeeId?: string;
  deviceId?: string;
};

function storageGet(key: string): string {
  try {
    return sessionStorage.getItem(key) || localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function storageSet(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function storageRemove(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function readStored(): ErpAccessSession | null {
  try {
    const accessToken = storageGet(ACCESS_KEY);
    const refreshToken = storageGet(REFRESH_KEY);
    if (!accessToken || !refreshToken) return null;
    const payload = decodeJwt(accessToken);
    return {
      accessToken,
      refreshToken,
      role: (payload.app_role as ErpAccessSession["role"]) || "employee",
      employeeId: payload.employee_id as string | undefined,
      deviceId: payload.device_id as string | undefined,
    };
  } catch {
    return null;
  }
}

function decodeJwt(token: string): Record<string, unknown> {
  const part = token.split(".")[1];
  if (!part) return {};
  const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
  const payload = JSON.parse(json) as Record<string, unknown>;
  const meta =
    payload.app_metadata && typeof payload.app_metadata === "object" && !Array.isArray(payload.app_metadata)
      ? (payload.app_metadata as Record<string, unknown>)
      : {};
  return { ...meta, ...payload };
}

export function persistErpAccess(session: ErpAccessSession | null) {
  if (!session) {
    storageRemove(ACCESS_KEY);
    storageRemove(REFRESH_KEY);
    setErpAccessToken(null);
    return;
  }
  storageSet(ACCESS_KEY, session.accessToken);
  storageSet(REFRESH_KEY, session.refreshToken);
  setErpAccessToken(session.accessToken);
  resumeCloudAfterAccess();
}

export function hydrateErpAccessToken(options?: { resumeCloud?: boolean }) {
  const s = readStored();
  setErpAccessToken(s?.accessToken || null);
  if (options?.resumeCloud !== false && s?.accessToken) resumeCloudAfterAccess();
  return s;
}

export function isErpAuthServerUnavailable(error: unknown): boolean {
  const status = Number((error as { status?: number } | null)?.status || 0);
  if (status === 0 || status === 404 || status === 408 || status === 429 || status >= 500) return true;
  const msg = error instanceof Error ? error.message : String(error || "");
  return /failed to fetch|networkerror|load failed|cors|missing jwt|erp_access_sessions|relation .* does not exist|فشل الاتصال|فشل التحقق من الخادم/i.test(
    msg,
  );
}

async function callFn(body: Record<string, unknown>, accessToken?: string | null) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: ANON,
    Authorization: `Bearer ${accessToken || ANON}`,
  };
  let res: Response;
  try {
    res = await fetch(FN_URL, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (caught) {
    const err = new Error(caught instanceof Error ? caught.message : "فشل الاتصال بالخادم");
    (err as Error & { status?: number }).status = 0;
    (err as Error & { code?: string }).code = "NETWORK";
    throw err;
  }
  const json = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
    accessToken?: string;
    refreshToken?: string;
    role?: ErpAccessSession["role"];
    employeeId?: string;
    deviceId?: string;
    challengeId?: string;
    nonce?: string;
    exp?: number;
    action?: "register" | "login";
    keyId?: string;
    device?: Record<string, unknown> | null;
  };
  if (!res.ok) {
    const err = new Error(json.message || json.error || "فشل التحقق من الخادم");
    (err as Error & { status?: number }).status = res.status;
    (err as Error & { code?: string }).code = json.error;
    throw err;
  }
  return json;
}

function resumeCloudAfterAccess() {
  void import("@/lib/cloudSync")
    .then((mod) => mod.resumeCloudSyncAfterLogin())
    .catch(() => undefined);
}

export async function serverAdminOrHrLogin(login: string, password: string): Promise<ErpAccessSession> {
  const json = await callFn({ op: "staffLogin", login, password });
  if (!json.accessToken || !json.refreshToken || !json.role) throw new Error("جلسة غير مكتملة");
  const session: ErpAccessSession = {
    accessToken: json.accessToken,
    refreshToken: json.refreshToken,
    role: json.role,
    employeeId: json.employeeId,
  };
  persistErpAccess(session);
  return session;
}

export async function serverEmployeeLogin(login: string, password: string): Promise<ErpAccessSession> {
  if (!isDeviceBindEnforced()) {
    const json = await callFn({ op: "employeePasswordLogin", login, password });
    if (!json.accessToken || !json.refreshToken) throw new Error("جلسة الموظف غير مكتملة");
    const session: ErpAccessSession = {
      accessToken: json.accessToken,
      refreshToken: json.refreshToken,
      role: "employee",
      employeeId: json.employeeId,
    };
    persistErpAccess(session);
    return session;
  }
  if (!hasSecureDeviceBridge()) {
    const err = new Error("دخول الموظف متاح فقط من تطبيق أندرويد المعتمد.");
    (err as Error & { code?: string }).code = "NO_DEVICE_BRIDGE";
    throw err;
  }
  const challenge = await callFn({ op: "employeeChallenge", login, password });
  if (!challenge.challengeId || !challenge.nonce || !challenge.exp || !challenge.action || !challenge.employeeId) {
    throw new Error("تحدي الجهاز غير مكتمل");
  }
  const { publicKey, keyId } = await ensureDeviceKey();
  const payloadJson = canonicalDevicePayloadJson({
    v: 1,
    employeeId: challenge.employeeId,
    action: challenge.action,
    challengeId: challenge.challengeId,
    nonce: challenge.nonce,
    exp: challenge.exp,
    keyId: challenge.keyId || keyId,
  });
  const signature = await signDevicePayload(payloadJson);
  const meta = await getDeviceMeta();
  const json = await callFn({
    op: "employeeFinish",
    challengeId: challenge.challengeId,
    publicKey,
    keyId,
    signature,
    payloadJson,
    deviceModel: meta.deviceModel,
    androidVersion: meta.androidVersion,
  });
  if (!json.accessToken || !json.refreshToken) throw new Error("جلسة الموظف غير مكتملة");
  const session: ErpAccessSession = {
    accessToken: json.accessToken,
    refreshToken: json.refreshToken,
    role: "employee",
    employeeId: json.employeeId,
    deviceId: json.deviceId,
  };
  persistErpAccess(session);
  return session;
}

export async function refreshErpAccess(): Promise<ErpAccessSession | null> {
  const stored = readStored();
  if (!stored) return null;
  const json = await callFn({ op: "refresh", refreshToken: stored.refreshToken });
  if (!json.accessToken || !json.refreshToken || !json.role) return null;
  const session: ErpAccessSession = {
    accessToken: json.accessToken,
    refreshToken: json.refreshToken,
    role: json.role,
    employeeId: json.employeeId,
    deviceId: json.deviceId,
  };
  persistErpAccess(session);
  return session;
}

export async function logoutErpAccess() {
  const stored = readStored();
  try {
    if (stored) await callFn({ op: "logout", refreshToken: stored.refreshToken }, stored.accessToken);
  } catch {
    /* local logout still proceeds */
  }
  persistErpAccess(null);
}

export async function adminResetEmployeeDevice(employeeId: string) {
  const stored = readStored();
  if (!stored?.accessToken) throw new Error("يلزم دخول المدير من الخادم");
  await callFn({ op: "adminResetDevice", employeeId }, stored.accessToken);
}

export async function fetchEmployeeDeviceStatus(employeeId: string) {
  const stored = readStored();
  if (!stored?.accessToken) return null;
  try {
    const json = await callFn({ op: "deviceStatus", employeeId }, stored.accessToken);
    return json.device || null;
  } catch {
    return null;
  }
}

export function currentErpAccess(): ErpAccessSession | null {
  return readStored();
}
