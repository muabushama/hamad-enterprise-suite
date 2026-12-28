/** مفتاح قديم كان يحفظ إيميل وباسورد آخر دخول ويتزامن على كل الأجهزة — ممنوع إعادة استخدامه */
export const LOGIN_REMEMBER_KEY = "erp_login_remember_v1";
export const LOGIN_REMEMBER_ID_KEY = "erp_login_remember_id_v2";
export const LOGIN_REMEMBER_SESSION_KEY = "erp_login_remember_session_v2";
const CLOUD_WIPED_FLAG = "erp_login_remember_purged_v1";

export function purgeRememberedLogin() {
  try {
    localStorage.removeItem(LOGIN_REMEMBER_KEY);
  } catch {
    /* ignore */
  }
}

function readJson(key: string): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** يحفظ كود/بريد الدخول على نفس الجهاز فقط — بدون كلمة مرور */
export function readRememberedLoginId(): string {
  const row = readJson(LOGIN_REMEMBER_ID_KEY);
  if (row && typeof row.password === "string" && row.password) {
    try {
      localStorage.removeItem(LOGIN_REMEMBER_ID_KEY);
    } catch {
      /* ignore */
    }
    return "";
  }
  const id = String(row?.loginId || row?.email || "").trim();
  return id;
}

export function writeRememberedLoginId(loginId: string | null) {
  try {
    if (!loginId?.trim()) {
      localStorage.removeItem(LOGIN_REMEMBER_ID_KEY);
      return;
    }
    localStorage.setItem(LOGIN_REMEMBER_ID_KEY, JSON.stringify({ loginId: loginId.trim() }));
  } catch {
    /* ignore */
  }
}

export function isRememberSession(): boolean {
  try {
    return localStorage.getItem(LOGIN_REMEMBER_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function setRememberSession(on: boolean) {
  try {
    if (on) localStorage.setItem(LOGIN_REMEMBER_SESSION_KEY, "1");
    else localStorage.removeItem(LOGIN_REMEMBER_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function rememberedLoginNeedsCloudWipe() {
  try {
    return localStorage.getItem(CLOUD_WIPED_FLAG) !== "1";
  } catch {
    return true;
  }
}

export function markRememberedLoginCloudWiped() {
  try {
    localStorage.setItem(CLOUD_WIPED_FLAG, "1");
  } catch {
    /* ignore */
  }
}
