import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import {
  readDemoSession,
  writeDemoSession,
  tryDemoAdminLogin,
  tryDemoHrLogin,
  tryDemoEmployeeLogin,
  normalizeLoginId,
  type DemoSession,
} from "@/lib/demoAuth";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { hasLocalEmployeeIdentity, tryPortalEmployeeLogin } from "@/lib/portalLogins";
import { employeeMatchesPayrollCode } from "@/lib/payrollRowMatch";
import { loadHrStaff, staffAccessScopeOf, staffPermissionsOf } from "@/lib/hrStaffStorage";
import {
  allPermissionsGranted,
  emptyAccessScope,
  emptyPermissions,
  type AccessScope,
  type PermissionKey,
  type PermissionMap,
} from "@/lib/permissions";
import { hydrateErpAccessToken, isErpAuthServerUnavailable, logoutErpAccess, persistErpAccess, serverAdminOrHrLogin, serverEmployeeLogin } from "@/lib/erpAccessClient";
import { isDeviceBindEnforced } from "@/lib/deviceBindSettings";
import { writeSessionIdentity } from "@/lib/sessionIdentity";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  demoSession: DemoSession | null;
  loading: boolean;
  roles: string[];
  isAdmin: boolean;
  /** دور موظف في النظام */
  isEmployee: boolean;
  /** واجهة موظف محدودة (طلباتي / حضوري) */
  isEmployeePortal: boolean;
  /** حساب موارد بشرية (صلاحيات قسم HR فقط) */
  isHrStaff: boolean;
  /** واجهة HR محدودة بمسارات الموارد البشرية */
  isHrPortal: boolean;
  /** مدير أو موارد بشرية — صلاحيات رواتب وتقارير HR */
  isManager: boolean;
  /** صلاحيات الوحدات — المدير يملك الكل */
  permissions: PermissionMap;
  /** تقييد الشاشات والمخازن/الفروع داخل القسم */
  accessScope: AccessScope;
  hasPermission: (key: PermissionKey) => boolean;
  employeeId: string | undefined;
  employeeName: string | undefined;
  hrStaffName: string | undefined;
  hrStaffId: string | undefined;
  displayEmail: string | undefined;
  isAuthenticated: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<string[]>([]);
  const [demoSession, setDemoSession] = useState<DemoSession | null>(() => readDemoSession());

  const fetchRoles = async (userId: string) => {
    try {
      const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
      if (error) {
        setRoles([]);
        return;
      }
      setRoles(data?.map((r) => r.role) || []);
    } catch {
      setRoles([]);
    }
  };

  useEffect(() => {
    hydrateErpAccessToken();
    const existing = readDemoSession();
    writeSessionIdentity(existing?.mode === "employee" ? existing.employeeId : null);
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, sess) => {
        setSession(sess);
        setUser(sess?.user ?? null);
        if (sess?.user) {
          setTimeout(() => fetchRoles(sess.user.id), 0);
        } else {
          setRoles([]);
        }
        setLoading(false);
      }
    );

    const sessionTimer = window.setTimeout(() => setLoading(false), 4000);
    supabase.auth.getSession().then(({ data: { session: sess } }) => {
      window.clearTimeout(sessionTimer);
      setSession(sess);
      setUser(sess?.user ?? null);
      if (sess?.user) {
        fetchRoles(sess.user.id);
      }
      setLoading(false);
    }).catch(() => {
      window.clearTimeout(sessionTimer);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signIn = async (email: string, password: string) => {
    persistErpAccess(null);
    writeDemoSession(null);
    writeSessionIdentity(null);
    setDemoSession(null);
    const employees = loadEmployees(DEFAULT_EMPLOYEES);
    const hrList = loadHrStaff();
    const localDemo =
      (await tryDemoAdminLogin(email, password)) ??
      (await tryDemoHrLogin(email, password, hrList)) ??
      (await tryPortalEmployeeLogin(email, password)) ??
      (await tryDemoEmployeeLogin(email, password, employees));
    if (localDemo) {
      try {
        if (localDemo.mode === "employee") {
          await serverEmployeeLogin(email, password);
        } else {
          await serverAdminOrHrLogin(email, password);
        }
      } catch (caught) {
        const serverDown = isErpAuthServerUnavailable(caught);
        if (localDemo.mode === "employee" && isDeviceBindEnforced() && !serverDown) {
          writeDemoSession(null);
          setDemoSession(null);
          persistErpAccess(null);
          return { error: caught instanceof Error ? caught : new Error("فشل التحقق من الخادم") };
        }
        if (localDemo.mode !== "employee") {
          persistErpAccess(null);
          return { error: caught instanceof Error ? caught : new Error("تعذر إنشاء جلسة الخادم") };
        }
      }
      writeDemoSession(localDemo);
      writeSessionIdentity(localDemo.mode === "employee" ? localDemo.employeeId : null);
      setDemoSession(localDemo);
      void import("@/lib/cloudSync")
        .then((mod) => mod.resumeCloudSyncAfterLogin())
        .catch(() => undefined);
      return { error: null };
    }

    try {
      const staff = await serverAdminOrHrLogin(email, password);
      const demo: DemoSession =
        staff.role === "admin"
          ? { email, mode: "admin" }
          : { email, mode: "hr", hrStaffId: staff.employeeId };
      writeDemoSession(demo);
      writeSessionIdentity(null);
      setDemoSession(demo);
      return { error: null };
    } catch {
      /* not staff */
    }

    try {
      const emp = await serverEmployeeLogin(email, password);
      const demo: DemoSession = { email, mode: "employee", employeeId: emp.employeeId };
      writeDemoSession(demo);
      writeSessionIdentity(emp.employeeId);
      setDemoSession(demo);
      return { error: null };
    } catch (caught) {
      if (hasLocalEmployeeIdentity(email, employees)) {
        return {
          error: caught instanceof Error ? caught : new Error("كلمة المرور غير صحيحة لحساب الموظف."),
        };
      }
      const code = (caught as Error & { code?: string }).code;
      if (code === "NO_DEVICE_BRIDGE" || code === "device_bound") {
        return { error: caught instanceof Error ? caught : new Error("تعذر ربط الجهاز") };
      }
    }

    let data: { session?: unknown } | null = null;
    let error: Error | null = null;
    try {
      const result = await supabase.auth.signInWithPassword({ email, password });
      data = result.data;
      error = result.error;
    } catch (caught) {
      error = caught instanceof Error ? caught : new Error("تعذر الاتصال بخادم الدخول");
    }
    if (!error && data?.session) {
      const emp = employees.find(
        (x) => normalizeLoginId(x.loginEmail || "") === normalizeLoginId(email),
      );
      if (emp) {
        const demo = {
          email: emp.loginEmail || email,
          mode: "employee" as const,
          employeeId: emp.id,
          employeeName: emp.name,
        };
        writeDemoSession(demo);
        writeSessionIdentity(emp.id);
        setDemoSession(demo);
      } else {
        writeDemoSession(null);
        writeSessionIdentity(null);
        setDemoSession(null);
      }
      return { error: null };
    }

    return { error: error ?? new Error("بيانات الدخول غير صحيحة") };
  };

  const signOut = async () => {
    writeDemoSession(null);
    writeSessionIdentity(null);
    setDemoSession(null);
    try {
      await logoutErpAccess();
    } catch {
      /* ignore */
    }
    try {
      await supabase.auth.signOut();
    } catch {
      /* new or empty Supabase project should not block local logout */
    }
    setUser(null);
    setSession(null);
    setRoles([]);
  };

  const isAdmin =
    demoSession?.mode === "admin" || roles.includes("admin");
  const isHrStaff =
    demoSession?.mode === "hr" || roles.includes("hr");
  const matchedEmployee =
    !isAdmin && !isHrStaff
      ? loadEmployees(DEFAULT_EMPLOYEES).find((x) => {
          const mail = normalizeLoginId(user?.email || demoSession?.email || "");
          if (!mail) return false;
          return (
            normalizeLoginId(x.loginEmail || "") === mail ||
            normalizeLoginId(x.id) === mail ||
            employeeMatchesPayrollCode(x, mail)
          );
        })
      : undefined;
  const isEmployee =
    demoSession?.mode === "employee" || roles.includes("employee") || Boolean(matchedEmployee);
  const isEmployeePortal =
    demoSession?.mode === "employee" ||
    Boolean(matchedEmployee) ||
    (roles.includes("employee") && !isAdmin && !isHrStaff);
  const isHrPortal = isHrStaff && !isAdmin;
  const isManager = isAdmin || isHrStaff;

  const employeeId =
    demoSession?.mode === "employee"
      ? demoSession.employeeId
      : (user?.user_metadata as { employee_id?: string } | undefined)?.employee_id ||
        matchedEmployee?.id;

  const employeeName =
    demoSession?.mode === "employee" ? demoSession.employeeName : matchedEmployee?.name;
  const hrStaffId =
    demoSession?.mode === "hr"
      ? demoSession.hrStaffId
      : (user?.user_metadata as { hr_staff_id?: string } | undefined)?.hr_staff_id;
  const hrStaffName =
    demoSession?.mode === "hr"
      ? demoSession.hrStaffName
      : (user?.user_metadata as { hr_staff_name?: string } | undefined)?.hr_staff_name;

  const staffRow =
    !isAdmin && hrStaffId ? loadHrStaff().find((x) => x.id === hrStaffId) : undefined;
  const permissions: PermissionMap = isAdmin
    ? allPermissionsGranted()
    : isHrStaff
      ? staffPermissionsOf(staffRow)
      : emptyPermissions(false);
  const accessScope: AccessScope = isAdmin ? emptyAccessScope() : staffAccessScopeOf(staffRow);

  const hasPermission = (key: PermissionKey) => isAdmin || permissions[key] === true;

  const displayEmail = user?.email ?? demoSession?.email;

  const isAuthenticated = !!user || !!demoSession;

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        demoSession,
        loading,
        roles,
        isAdmin,
        isEmployee,
        isEmployeePortal,
        isHrStaff,
        isHrPortal,
        isManager,
        permissions,
        accessScope,
        hasPermission,
        employeeId,
        employeeName,
        hrStaffName,
        hrStaffId,
        displayEmail,
        isAuthenticated,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
