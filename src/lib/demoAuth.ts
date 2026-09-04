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
export const OWNER_ADMIN_EMAIL = "pixel01tech@gmail.com";
export const OWNER_ADMIN_PASSWORD = "P@ss4417";

/** اسم قديم للتوافق — نفس بريد المدير */
export const DEMO_ADMIN_EMAIL = OWNER_ADMIN_EMAIL;

export function readDemoSession(): DemoSession | null {
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DemoSession;
  } catch {
    return null;
  }
}

export function writeDemoSession(s: DemoSession | null) {
  if (!s) sessionStorage.removeItem(DEMO_SESSION_KEY);
  else sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(s));
}

export interface EmployeeLoginRow {
  id: string;
  loginEmail?: string;
  loginPassword?: string;
  name: string;
}

export function tryDemoEmployeeLogin(
  email: string,
  password: string,
  employees: EmployeeLoginRow[]
): DemoSession | null {
  const e = email.trim().toLowerCase();
  const emp = employees.find(
    (x) =>
      x.loginEmail?.trim().toLowerCase() === e &&
      x.loginPassword &&
      x.loginPassword === password
  );
  if (!emp) return null;
  return {
    email: emp.loginEmail!,
    mode: "employee",
    employeeId: emp.id,
    employeeName: emp.name,
  };
}

export function tryDemoAdminLogin(email: string, password: string): DemoSession | null {
  if (
    email.trim().toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase() &&
    password === OWNER_ADMIN_PASSWORD
  ) {
    return { email: OWNER_ADMIN_EMAIL, mode: "admin" };
  }
  return null;
}

export interface HrStaffLoginRow {
  id: string;
  loginEmail: string;
  loginPassword: string;
  name: string;
}

export function tryDemoHrLogin(
  email: string,
  password: string,
  hrStaff: HrStaffLoginRow[]
): DemoSession | null {
  const e = email.trim().toLowerCase();
  const row = hrStaff.find(
    (x) => x.loginEmail.trim().toLowerCase() === e && x.loginPassword === password
  );
  if (!row) return null;
  return {
    email: row.loginEmail,
    mode: "hr",
    hrStaffId: row.id,
    hrStaffName: row.name,
  };
}
