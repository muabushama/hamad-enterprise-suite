import { DEFAULT_EMPLOYEES, loadEmployees, saveEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { n as parseNum } from "@/lib/islamPayrollEngine";

/**
 * إصلاح رواتب أُتلفت بسبب تخزينها بصيغة toLocaleString("ar-EG").
 *
 * الأعطال الناتجة: "٨٬٠٠٠" (أرقام عربية) أو "ليس رقمًا" (NaN) أو "٠" أو "".
 * القيمة الأصلية لا يمكن استرجاعها من سجل الموظف نفسه، لذا نبحث عنها في
 * صفوف المرتبات ثم في دورات المرتبات المحفوظة.
 */

const PAYROLL_KEY = "erp_payroll_v1";
const PAYROLL_RUNS_KEY = "erp_payroll_runs_v1";

export type SalaryRepairReport = {
  scanned: number;
  normalized: number;
  recovered: number;
  unrecoverable: { id: string; name: string; previous: string }[];
};

/** الراتب غير صالح إذا لم يُنتج رقماً موجباً. */
function isUnusable(salary: unknown): boolean {
  return parseNum(String(salary ?? "")) <= 0;
}

/** الراتب مخزَّن بصيغة عرض (أرقام عربية أو فاصلة) بدل رقم خام. */
function needsNormalizing(salary: unknown): boolean {
  const raw = String(salary ?? "");
  if (!raw) return false;
  return /[^\d.]/.test(raw) && parseNum(raw) > 0;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** أعلى راتب أساسي موجب مسجَّل لهذا الموظف في تاريخ المرتبات. */
function recoverFromPayroll(employeeId: string): number {
  let best = 0;

  const rows = readJson<{ id?: string; baseSalary?: string }[]>(PAYROLL_KEY);
  if (Array.isArray(rows)) {
    for (const r of rows) {
      if (r?.id === employeeId) best = Math.max(best, parseNum(r.baseSalary));
    }
  }

  const runs = readJson<Record<string, { rows?: { id?: string; baseSalary?: string }[] }>>(PAYROLL_RUNS_KEY);
  if (runs && typeof runs === "object") {
    for (const run of Object.values(runs)) {
      for (const r of run?.rows ?? []) {
        if (r?.id === employeeId) best = Math.max(best, parseNum(r.baseSalary));
      }
    }
  }

  return best;
}

/**
 * يفحص كل الموظفين ويصلح ما يمكن إصلاحه. آمن للتكرار (idempotent):
 * لا يمس راتباً صالحاً ولا يستبدل قيمة موجبة بصفر.
 */
export function repairEmployeeSalaries(): SalaryRepairReport {
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const report: SalaryRepairReport = { scanned: employees.length, normalized: 0, recovered: 0, unrecoverable: [] };
  let changed = false;

  const next: StoredEmployee[] = employees.map((emp) => {
    if (isUnusable(emp.salary)) {
      const recovered = recoverFromPayroll(emp.id);
      if (recovered > 0) {
        report.recovered += 1;
        changed = true;
        return { ...emp, salary: String(recovered) };
      }
      report.unrecoverable.push({ id: emp.id, name: emp.name, previous: String(emp.salary ?? "") });
      return emp;
    }

    if (needsNormalizing(emp.salary)) {
      report.normalized += 1;
      changed = true;
      return { ...emp, salary: String(parseNum(emp.salary)) };
    }

    return emp;
  });

  if (changed) saveEmployees(next);
  return report;
}

/**
 * يشغّل الإصلاح عند الإقلاع وبعد كل مزامنة.
 *
 * لا يُكتفى بتشغيلة واحدة: المزامنة السحابية قد تجلب نسخة تالفة من جهاز آخر
 * بعد انتهاء الإصلاح، فيلزم إعادة الفحص. الدالة آمنة للتكرار ولا تكتب شيئاً
 * ما لم تجد ما تصلحه.
 */
export function runSalaryRepair(): SalaryRepairReport | null {
  try {
    return repairEmployeeSalaries();
  } catch {
    return null;
  }
}
