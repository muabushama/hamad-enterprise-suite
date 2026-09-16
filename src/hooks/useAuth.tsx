import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import {
  readDemoSession,
  writeDemoSession,
  tryDemoAdminLogin,
  tryDemoHrLogin,
  tryDemoEmployeeLogin,
  type DemoSession,
} from "@/lib/demoAuth";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { loadHrStaff, staffPermissionsOf } from "@/lib/hrStaffStorage";
import {
  allPermissionsGranted,
  emptyPermissions,
  type PermissionKey,
  type PermissionMap,
} from "@/lib/permissions";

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
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    setRoles(data?.map((r) => r.role) || []);
  };

  useEffect(() => {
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
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (!error && data.session) {
      writeDemoSession(null);
      setDemoSession(null);
      return { error: null };
    }

    const employees = loadEmployees(DEFAULT_EMPLOYEES);
    const hrList = loadHrStaff();
    const adminDemo = await tryDemoAdminLogin(email, password);
    const hrDemo = await tryDemoHrLogin(email, password, hrList);
    const empDemo = await tryDemoEmployeeLogin(email, password, employees);
    const demo = adminDemo ?? hrDemo ?? empDemo;
    if (demo) {
      writeDemoSession(demo);
      setDemoSession(demo);
      return { error: null };
    }

    return { error: error ?? new Error("بيانات الدخول غير صحيحة") };
  };

  const signOut = async () => {
    writeDemoSession(null);
    setDemoSession(null);
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setRoles([]);
  };

  const isAdmin =
    demoSession?.mode === "admin" || roles.includes("admin");
  const isHrStaff =
    demoSession?.mode === "hr" || roles.includes("hr");
  const isEmployee =
    demoSession?.mode === "employee" || roles.includes("employee");
  const isEmployeePortal =
    demoSession?.mode === "employee" ||
    (roles.includes("employee") && !isAdmin && !isHrStaff);
  const isHrPortal = isHrStaff && !isAdmin;
  const isManager = isAdmin || isHrStaff;

  const employeeId =
    demoSession?.mode === "employee"
      ? demoSession.employeeId
      : (user?.user_metadata as { employee_id?: string } | undefined)?.employee_id;

  const employeeName = demoSession?.mode === "employee" ? demoSession.employeeName : undefined;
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
