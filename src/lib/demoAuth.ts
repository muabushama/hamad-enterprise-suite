import { isRememberSession } from "@/lib/loginRemember";

export const DEMO_SESSION_KEY = "erp_demo_session";

export type DemoSession = {
  email: string;
  mode: "admin" | "employee" | "hr";
  employeeId?: string;
  employeeName?: string;
  hrStaffId?: string;
  hrStaffName?: string;
};

/** حساب المدير العام (دخول احتياطي عند فشل Supabase، أو بدون خادم). لا يُعرض على شاشة الدخول. */
export const OWNER_ADMIN_EMAIL =
  import.meta.env.VITE_OWNER_ADMIN_EMAIL || "pixel01tech@gmail.com";

/**
 * لا تُخزَّن كلمة المرور نصّاً — الحزمة المنشورة عامة ويمكن لأي زائر تنزيلها وقراءتها.
 * نتحقق من بصمة SHA-256 مملّحة بدلاً من ذلك. لتغيير كلمة المرور اضبط
 * VITE_OWNER_ADMIN_PASSWORD_HASH ببصمة sha256(`${OWNER_PASSWORD_SALT}:${كلمة المرور}`).
 */
const OWNER_PASSWORD_SALT = "eltemna-erp-owner-v1";
const OWNER_ADMIN_PASSWORD_HASH =
  import.meta.env.VITE_OWNER_ADMIN_PASSWORD_HASH ||
  "d79b603d14a8fa432596973dc57baf5a658ff7033e6511793731859cf507ab82";

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** مقارنة بزمن ثابت حتى لا تسرّب المدة أي معلومة عن البصمة. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyOwnerPassword(password: string): Promise<boolean> {
  try {
    const hash = await sha256Hex(`${OWNER_PASSWORD_SALT}:${password}`);
    return timingSafeEqual(hash, OWNER_ADMIN_PASSWORD_HASH);
  } catch {
    return false;
  }
}

/**
 * بصمة كلمة مرور حساب موظف أو موارد بشرية.
 *
 * كلمات المرور كانت تُخزَّن نصّاً في localStorage وتُزامَن إلى السحابة، فأي وصول
 * للتخزين أو لنقطة المزامنة كان يكشف كل حسابات النظام دفعة واحدة.
 */
const ACCOUNT_PASSWORD_SALT = "eltemna-erp-account-v1";

function fallbackAccountHash(value: string): string {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const parts: string[] = [];
  let x = h >>> 0;
  for (let i = 0; i < 8; i += 1) {
    x = Math.imul(x ^ (x >>> 16), 2246822507) >>> 0;
    parts.push(x.toString(16).padStart(8, "0"));
  }
  return `fnv1:${parts.join("")}`;
}

export async function hashAccountPassword(password: string): Promise<string> {
  const salted = `${ACCOUNT_PASSWORD_SALT}:${password}`;
  try {
    if (crypto?.subtle?.digest) return await sha256Hex(salted);
  } catch {
    /* some WebViews lack SubtleCrypto */
  }
  return fallbackAccountHash(salted);
}

export function normalizeLoginId(value: string): string {
  return String(value || "")
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .trim()
    .toLowerCase();
}

export function accountHasLogin(
  row: { loginEmail?: string; loginPassword?: string; loginPasswordHash?: string } | undefined,
): boolean {
  if (!normalizeLoginId(row?.loginEmail || "")) return false;
  return Boolean(row.loginPasswordHash || row.loginPassword);
}

/** يقبل البصمة أولًا، ويقبل النص الصريح للصفوف غير المرحَّلة. */
export async function matchesAccountPassword(
  input: string,
  row: { loginPasswordHash?: string; loginPassword?: string },
): Promise<boolean> {
  if (row.loginPasswordHash) {
    try {
      if (timingSafeEqual(await hashAccountPassword(input), row.loginPasswordHash)) return true;
    } catch {
      /* fall through to plaintext */
    }
  }
  return Boolean(row.loginPassword && row.loginPassword === input);
}

/** اسم قديم للتوافق — نفس بريد المدير */
export const DEMO_ADMIN_EMAIL = OWNER_ADMIN_EMAIL;

export function readDemoSession(): DemoSession | null {
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_KEY) || localStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DemoSession;
  } catch {
    return null;
  }
}

export function writeDemoSession(s: DemoSession | null) {
  if (!s) {
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    try {
      localStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      /* ignore */
    }
    return;
  }
  const payload = JSON.stringify(s);
  sessionStorage.setItem(DEMO_SESSION_KEY, payload);
  try {
    const persist = isRememberSession();
    if (persist) localStorage.setItem(DEMO_SESSION_KEY, payload);
    else localStorage.removeItem(DEMO_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export interface EmployeeLoginRow {
  id: string;
  loginEmail?: string;
  loginPassword?: string;
  loginPasswordHash?: string;
  name: string;
}

export async function tryDemoEmployeeLogin(
  email: string,
  password: string,
  employees: EmployeeLoginRow[]
): Promise<DemoSession | null> {
  const e = normalizeLoginId(email);
  const candidates = employees.filter(
    (x) => normalizeLoginId(x.loginEmail || "") === e || normalizeLoginId(x.id) === e,
  );
  for (const emp of candidates) {
    if (await matchesAccountPassword(password, emp)) {
      return {
        email: emp.loginEmail!,
        mode: "employee",
        employeeId: emp.id,
        employeeName: emp.name,
      };
    }
  }
  return null;
}

export async function tryDemoAdminLogin(
  email: string,
  password: string
): Promise<DemoSession | null> {
  if (email.trim().toLowerCase() !== OWNER_ADMIN_EMAIL.toLowerCase()) return null;
  if (!(await verifyOwnerPassword(password))) return null;
  return { email: OWNER_ADMIN_EMAIL, mode: "admin" };
}

export interface HrStaffLoginRow {
  id: string;
  loginEmail: string;
  loginPassword: string;
  loginPasswordHash?: string;
  name: string;
}

export async function tryDemoHrLogin(
  email: string,
  password: string,
  hrStaff: HrStaffLoginRow[]
): Promise<DemoSession | null> {
  const e = normalizeLoginId(email);
  const candidates = hrStaff.filter((x) => normalizeLoginId(x.loginEmail) === e);
  for (const row of candidates) {
    if (await matchesAccountPassword(password, row)) {
      return {
        email: row.loginEmail,
        mode: "hr",
        hrStaffId: row.id,
        hrStaffName: row.name,
      };
    }
  }
  return null;
}
