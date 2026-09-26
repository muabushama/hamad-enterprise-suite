import { DEFAULT_EMPLOYEES, loadEmployees, saveEmployees } from "@/lib/employeesStorage";
import { loadHrStaff, saveHrStaff } from "@/lib/hrStaffStorage";
import { hashAccountPassword } from "@/lib/demoAuth";
import { hydratePortalLoginsFromEmployees } from "@/lib/portalLogins";

/**
 * ترحيل كلمات المرور المخزَّنة نصّاً إلى بصمات.
 *
 * تسجيل الدخول يقبل النص الصريح للصفوف غير المرحَّلة، فالترحيل لا يحبس أحداً خارج
 * النظام؛ لكنه يزيل النص من التخزين ومن حمولة المزامنة.
 */
export async function migratePlaintextPasswords(): Promise<number> {
  let migrated = 0;

  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const nextEmployees = await Promise.all(
    employees.map(async (emp) => {
      if (!emp.loginPassword || emp.loginPasswordHash) return emp;
      migrated += 1;
      const { loginPassword, ...rest } = emp;
      return { ...rest, loginPasswordHash: await hashAccountPassword(loginPassword) };
    })
  );
  if (migrated > 0) saveEmployees(nextEmployees);
  hydratePortalLoginsFromEmployees(nextEmployees);

  const staff = loadHrStaff();
  let staffMigrated = 0;
  const nextStaff = await Promise.all(
    staff.map(async (row) => {
      if (!row.loginPassword || row.loginPasswordHash) return row;
      staffMigrated += 1;
      return {
        ...row,
        loginPassword: "",
        loginPasswordHash: await hashAccountPassword(row.loginPassword),
      };
    })
  );
  if (staffMigrated > 0) saveHrStaff(nextStaff);

  return migrated + staffMigrated;
}
