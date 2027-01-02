import type { StoredEmployee } from "@/lib/employeesStorage";
import type { PayrollStoredRow } from "@/lib/payrollStorage";
import type {
  AnnualIncentiveRow,
  CommissionStoredRow,
  CustomPayrollItem,
  EmployeeDebt,
} from "@/lib/payrollIslamStorage";
import type { StoredAttendanceRow } from "@/lib/attendanceStorage";
import { computeIslamAnnualBonus, computeIslamCommission, fmtMoney, n } from "@/lib/islamPayrollEngine";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export const PAYROLL_DEMO_KEY = "erp_payroll_demo_bundle_v1";
export const PAYROLL_DEMO_PREFIX = "DEMO-ISL-";

export function isPayrollDemoId(id?: string | null): boolean {
  return Boolean(id && id.startsWith(PAYROLL_DEMO_PREFIX));
}

export type PayrollDemoBundle = {
  employees: StoredEmployee[];
  payrollByPeriod: Record<string, PayrollStoredRow[]>;
  commissionsByPeriod: Record<string, CommissionStoredRow[]>;
  annualByYear: Record<string, AnnualIncentiveRow[]>;
  debts: EmployeeDebt[];
  customItems: CustomPayrollItem[];
  attendance: StoredAttendanceRow[];
};

const emptyBundle = (): PayrollDemoBundle => ({
  employees: [],
  payrollByPeriod: {},
  commissionsByPeriod: {},
  annualByYear: {},
  debts: [],
  customItems: [],
  attendance: [],
});

export function loadPayrollDemoBundle(): PayrollDemoBundle | null {
  try {
    const raw = readBusinessRaw(PAYROLL_DEMO_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PayrollDemoBundle;
    if (!p || !Array.isArray(p.employees) || p.employees.length === 0) return null;
    return {
      ...emptyBundle(),
      ...p,
      payrollByPeriod: p.payrollByPeriod || {},
      commissionsByPeriod: p.commissionsByPeriod || {},
      annualByYear: p.annualByYear || {},
      debts: p.debts || [],
      customItems: p.customItems || [],
      attendance: p.attendance || [],
    };
  } catch {
    return null;
  }
}

function saveBundle(bundle: PayrollDemoBundle) {
  void writeBusinessRaw(PAYROLL_DEMO_KEY, JSON.stringify(bundle));
}

export function hasPayrollDemoData(): boolean {
  return (loadPayrollDemoBundle()?.employees.length || 0) > 0;
}

export function getDemoPayrollRows(periodKey: string): PayrollStoredRow[] {
  return loadPayrollDemoBundle()?.payrollByPeriod[periodKey] || [];
}

export function setDemoPayrollRows(periodKey: string, rows: PayrollStoredRow[]) {
  const bundle = loadPayrollDemoBundle() || emptyBundle();
  if (bundle.employees.length === 0 && rows.length === 0) return;
  bundle.payrollByPeriod[periodKey] = rows.filter((r) => isPayrollDemoId(r.id));
  saveBundle(bundle);
}

export function getDemoCommissions(periodKey: string): CommissionStoredRow[] {
  const bundle = loadPayrollDemoBundle();
  if (!bundle) return [];
  return bundle.commissionsByPeriod[periodKey] || [];
}

export function setDemoCommissions(periodKey: string, rows: CommissionStoredRow[]) {
  const bundle = loadPayrollDemoBundle();
  if (!bundle) return;
  bundle.commissionsByPeriod[periodKey] = rows.filter((r) => isPayrollDemoId(r.id));
  saveBundle(bundle);
}

export function getDemoAnnual(year: number | string): AnnualIncentiveRow[] {
  const bundle = loadPayrollDemoBundle();
  if (!bundle) return [];
  return bundle.annualByYear[String(year)] || [];
}

export function setDemoAnnual(year: number | string, rows: AnnualIncentiveRow[]) {
  const bundle = loadPayrollDemoBundle();
  if (!bundle) return;
  bundle.annualByYear[String(year)] = rows.filter((r) => isPayrollDemoId(r.id));
  saveBundle(bundle);
}

export function getDemoDebts(): EmployeeDebt[] {
  return loadPayrollDemoBundle()?.debts || [];
}

export function setDemoDebts(rows: EmployeeDebt[]) {
  const bundle = loadPayrollDemoBundle();
  if (!bundle) return;
  bundle.debts = rows.filter((r) => isPayrollDemoId(r.employeeId));
  saveBundle(bundle);
}

export function getDemoCustomItems(): CustomPayrollItem[] {
  return loadPayrollDemoBundle()?.customItems || [];
}

export function getDemoAttendance(): StoredAttendanceRow[] {
  return loadPayrollDemoBundle()?.attendance || [];
}

export function notifyPayrollDemoChanged() {
  window.dispatchEvent(new Event(ERP_CLOUD_SYNC_EVENT));
}

function demoEmployee(
  id: string,
  name: string,
  position: string,
  salary: string,
): StoredEmployee {
  return {
    id,
    name: `تجريبي — ${name}`,
    department: "تجريبي",
    position,
    phone: "01000000000",
    salary,
    joinDate: "2025-01-01",
    status: "active",
    isDemo: true,
    notes: "موظف تجريبي لكشف المرتبات — لا يخص بيانات النظام",
  };
}

export function seedPayrollDemoData(periodKey: string): { count: number } {
  const year = periodKey.slice(0, 4);
  const [y, m] = periodKey.split("-").map(Number);
  const employees: StoredEmployee[] = [
    demoEmployee(`${PAYROLL_DEMO_PREFIX}001`, "أ (نموذج اسلام)", "محاسب", "3,200"),
    demoEmployee(`${PAYROLL_DEMO_PREFIX}002`, "ب (نموذج اسلام)", "مندوب", "0"),
    demoEmployee(`${PAYROLL_DEMO_PREFIX}003`, "ج (راتب متوسط)", "مشرف مبيعات", "8,000"),
  ];

  const payroll: PayrollStoredRow[] = [
    {
      id: `${PAYROLL_DEMO_PREFIX}001`,
      name: employees[0].name,
      code: "1",
      jobTitle: employees[0].position,
      isDemo: true,
      insuredSalary: "2700",
      baseSalary: "3200",
      allowance1: "700",
      incentiveFixed: "1100",
      bonuses: "1500",
      grants: "1500",
      overtimePay: "2100",
      workRelated: "100",
      withdrawals: "100",
      debtRepayment: "100",
      companyInsurance: "0",
      penaltyDays: "1",
      absenceDelayDays: "1",
      branchPenalty1: "100",
      branchPenalty2: "100",
      insuranceAmount: "850",
      incentives: "1100",
      deductions: "0",
      extraIncentive: "0",
      extraDeduction: "0",
      tax: "0",
      insurance: "0",
      net: "0",
      otherNotes: "بيانات تجريبية من نموذج اسلام — الصف أ",
    },
    {
      id: `${PAYROLL_DEMO_PREFIX}002`,
      name: employees[1].name,
      code: "2",
      jobTitle: employees[1].position,
      isDemo: true,
      insuredSalary: "2700",
      baseSalary: "0",
      allowance1: "1700",
      incentiveFixed: "1700",
      bonuses: "1700",
      grants: "1600",
      overtimePay: "1600",
      workRelated: "0",
      withdrawals: "0",
      debtRepayment: "0",
      companyInsurance: "0",
      penaltyDays: "0",
      absenceDelayDays: "0",
      branchPenalty1: "0",
      branchPenalty2: "0",
      insuranceAmount: "850",
      incentives: "1700",
      deductions: "0",
      extraIncentive: "0",
      extraDeduction: "0",
      tax: "0",
      insurance: "0",
      net: "0",
      otherNotes: "بيانات تجريبية من نموذج اسلام — الصف ب",
    },
    {
      id: `${PAYROLL_DEMO_PREFIX}003`,
      name: employees[2].name,
      code: "3",
      jobTitle: employees[2].position,
      isDemo: true,
      insuredSalary: "2700",
      baseSalary: "8000",
      allowance1: "500",
      incentiveFixed: "400",
      bonuses: "300",
      grants: "0",
      overtimePay: "200",
      workRelated: "0",
      withdrawals: "250",
      debtRepayment: "150",
      companyInsurance: "0",
      penaltyDays: "0",
      absenceDelayDays: "2",
      branchPenalty1: "0",
      branchPenalty2: "0",
      insuranceAmount: "",
      incentives: "400",
      deductions: "0",
      extraIncentive: "0",
      extraDeduction: "0",
      tax: "0",
      insurance: "0",
      net: "0",
      otherNotes: "موظف تجريبي إضافي لاختبار الضريبة والغياب",
    },
  ];

  const commissions: CommissionStoredRow[] = [
    {
      id: `${PAYROLL_DEMO_PREFIX}001`,
      code: "1",
      name: employees[0].name,
      jobTitle: employees[0].position,
      commission: "5000",
      adminDeduction: "500",
      deductionReason: "",
      net: fmtMoney(computeIslamCommission(5000, 500).net),
      periodKey,
    },
    {
      id: `${PAYROLL_DEMO_PREFIX}002`,
      code: "2",
      name: employees[1].name,
      jobTitle: employees[1].position,
      commission: "5000",
      adminDeduction: "500",
      deductionReason: "",
      net: fmtMoney(computeIslamCommission(5000, 500).net),
      periodKey,
    },
    {
      id: `${PAYROLL_DEMO_PREFIX}003`,
      code: "3",
      name: employees[2].name,
      jobTitle: employees[2].position,
      commission: "1200",
      adminDeduction: "0",
      deductionReason: "لا يوجد خصم هذا الشهر",
      net: fmtMoney(1200),
      periodKey,
    },
  ];

  const annualBonus = computeIslamAnnualBonus(5000);
  const annual: AnnualIncentiveRow[] = employees.map((e, i) => ({
    id: e.id,
    code: String(i + 1),
    name: e.name,
    jobTitle: e.position,
    performanceRate: i === 2 ? "80" : "100",
    bonusAmount: i === 2 ? "3000" : "5000",
    monthlyShare: fmtMoney(i === 2 ? computeIslamAnnualBonus(3000).monthlyShare : annualBonus.monthlyShare),
    twelveMonthPayout: fmtMoney(i === 2 ? computeIslamAnnualBonus(3000).twelveMonthPayout : annualBonus.twelveMonthPayout),
    year: n(year),
  }));

  const day = String(Math.min(5, new Date(y, m, 0).getDate())).padStart(2, "0");
  const date = `${periodKey}-${day}`;
  const attendance: StoredAttendanceRow[] = [
    {
      id: 91001,
      employeeId: `${PAYROLL_DEMO_PREFIX}001`,
      name: employees[0].name,
      department: "تجريبي",
      checkIn: "08:00",
      checkOut: "17:00",
      status: "active",
      date,
    },
    {
      id: 91002,
      employeeId: `${PAYROLL_DEMO_PREFIX}003`,
      name: employees[2].name,
      department: "تجريبي",
      checkIn: "-",
      checkOut: "-",
      status: "inactive",
      date,
    },
  ];

  const bundle: PayrollDemoBundle = {
    employees,
    payrollByPeriod: { [periodKey]: payroll },
    commissionsByPeriod: { [periodKey]: commissions },
    annualByYear: { [year]: annual },
    debts: [
      {
        id: `${PAYROLL_DEMO_PREFIX}DEBT-1`,
        employeeId: `${PAYROLL_DEMO_PREFIX}001`,
        employeeName: employees[0].name,
        total: "1200",
        paid: "300",
        monthlyInstallment: "100",
        remaining: "900",
        startDate: `${year}-01-01`,
        endDate: `${year}-12-31`,
        notes: "سلفة تجريبية",
      },
    ],
    customItems: [
      {
        id: `${PAYROLL_DEMO_PREFIX}ITEM-1`,
        name: "بدل هاتف (تجريبي)",
        kind: "addition",
        entersInsurance: false,
        entersTax: true,
        monthly: true,
        amountMode: "fixed",
        defaultAmount: "150",
        applyTo: "selected",
        employeeIds: [`${PAYROLL_DEMO_PREFIX}003`],
        active: true,
      },
    ],
    attendance,
  };

  saveBundle(bundle);
  notifyPayrollDemoChanged();
  return { count: employees.length };
}

export function clearPayrollDemoData(): void {
  localStorage.removeItem(PAYROLL_DEMO_KEY);
  notifyPayrollDemoChanged();
}
