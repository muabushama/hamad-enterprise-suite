const KEY = "erp_login_remember_v1";

export type RememberedLogin = { email: string; password: string };

export function loadRememberedLogin(): RememberedLogin | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedLogin>;
    const email = String(parsed.email || "").trim();
    const password = String(parsed.password || "");
    if (!email) return null;
    return { email, password };
  } catch {
    return null;
  }
}

export function saveRememberedLogin(email: string, password: string) {
  localStorage.setItem(KEY, JSON.stringify({ email: email.trim(), password }));
}

export function clearRememberedLogin() {
  localStorage.removeItem(KEY);
}
