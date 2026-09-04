import { describe, expect, it } from "vitest";
import {
  computeIslamAnnualBonus,
  computeIslamCommission,
  computeIslamSalary,
  islamAnnualTax,
  overtimeFromHours,
} from "@/lib/islamPayrollEngine";

describe("كشف مرتبات نموذج اسلام", () => {
  it("يحسب صف الموظف أ كما في الإكسيل (K/L/T/W/X/Y/AA/AB/AC/AD)", () => {
    const row = computeIslamSalary({
      name: "ا",
      insuredSalary: 2700,
      workerSalary: 3200,
      allowances: 700,
      workIncentive: 1100,
      monthlyReward: 1500,
      completionReward: 1500,
      extraDailyBonus: 2100,
      namedExtra: 100,
      withdrawals: 100,
      debtRepayment: 100,
      companyInsurance: 0,
      penaltyDays: 1,
      absenceDelayDays: 1,
      otherPenalty1: 100,
      otherPenalty2: 100,
      insuranceAmount: 850,
    });

    expect(row.totalExtra).toBe(6900);
    expect(row.grossDue).toBe(10100);
    expect(row.penaltyAbsenceValue).toBeCloseTo(776.9230769230769, 8);
    expect(row.totalDeducted).toBeCloseTo(1076.923076923077, 8);
    expect(row.netPaid).toBeCloseTo(9023.076923076924, 8);
    expect(row.monthlyExemption).toBeCloseTo(20000 / 12, 10);
    expect(row.monthlyTaxable).toBeCloseTo(7583.333333333334, 8);
    expect(row.annualTaxable).toBe(91000);
    expect(row.annualTax).toBe(7950);
    expect(row.monthlyTax).toBeCloseTo(662.5, 8);
    expect(row.martyrsWage).toBeCloseTo((10100 * 5) / 10000, 10);
  });

  it("يحسب صف الموظف ب (E فارغ → L = K فقط، AC=3660)", () => {
    const row = computeIslamSalary({
      name: "ب",
      insuredSalary: 2700,
      workerSalary: 0,
      allowances: 1700,
      workIncentive: 1700,
      monthlyReward: 1700,
      completionReward: 1600,
      extraDailyBonus: 1600,
      namedExtra: 0,
      withdrawals: 0,
      debtRepayment: 0,
      companyInsurance: 0,
      penaltyDays: 0,
      absenceDelayDays: 0,
      otherPenalty1: 0,
      otherPenalty2: 0,
      insuranceAmount: 850,
    });

    expect(row.totalExtra).toBe(8300);
    expect(row.grossDue).toBe(8300);
    expect(row.netPaid).toBe(8300);
    expect(row.annualTaxable).toBe(69400);
    expect(row.annualTax).toBe(3660);
    expect(row.monthlyTax).toBe(305);
  });

  it("لا يخصم الضريبة ولا التأمين من الصافي المنصرف", () => {
    const row = computeIslamSalary({
      name: "صافي",
      insuredSalary: 2700,
      workerSalary: 5000,
      allowances: 0,
      workIncentive: 0,
      monthlyReward: 0,
      completionReward: 0,
      extraDailyBonus: 0,
      namedExtra: 0,
      withdrawals: 200,
      debtRepayment: 0,
      companyInsurance: 999,
      penaltyDays: 0,
      absenceDelayDays: 0,
      otherPenalty1: 0,
      otherPenalty2: 0,
    });
    expect(row.netPaid).toBe(4800);
    expect(row.totalDeducted).toBe(200);
    expect(row.companyInsurance).toBe(999);
    expect(row.netPaid).toBe(row.grossDue - row.totalDeducted);
  });

  it("يطابق شرائح الضريبة السنوية عند العتبات", () => {
    expect(islamAnnualTax(40000)).toBe(0);
    expect(islamAnnualTax(40001)).toBeCloseTo(0.1, 8);
    expect(islamAnnualTax(55000)).toBe(1500);
    expect(islamAnnualTax(70000)).toBe(3750);
    expect(islamAnnualTax(200000)).toBe(29750);
    expect(islamAnnualTax(400000)).toBe(74750);
  });

  it("عمولة: F = D - E", () => {
    expect(computeIslamCommission(5000, 500).net).toBe(4500);
  });

  it("يحسب الضريبة من شرائح الإعدادات وليس أرقاماً ثابتة في الواجهة", () => {
    const custom = [
      { id: "x", from: 10_000, rate: 0.5, base: 100, excessFrom: 10_000 },
    ];
    expect(islamAnnualTax(20000, custom)).toBe(100 + 10000 * 0.5);
    expect(islamAnnualTax(91000)).toBe(7950);
  });

  it("يقبل نسب الحوافز السنوية من الإعدادات", () => {
    const row = computeIslamAnnualBonus(6000, { splitMonths: 6, retention: 0.5 });
    expect(row.monthlyShare).toBe(1000);
    expect(row.twelveMonthPayout).toBe(500);
  });

  it("يلغي حصة العامل في التأمينات إذا كان الراتب التأميني صفراً", () => {
    const row = computeIslamSalary({
      name: "صفر تأميني",
      insuredSalary: 0,
      workerSalary: 5000,
      allowances: 0,
      workIncentive: 0,
      monthlyReward: 0,
      completionReward: 0,
      extraDailyBonus: 0,
      namedExtra: 0,
      withdrawals: 0,
      debtRepayment: 0,
      companyInsurance: 0,
      penaltyDays: 0,
      absenceDelayDays: 0,
      otherPenalty1: 0,
      otherPenalty2: 0,
    });
    expect(row.insuranceAmount).toBe(0);
    expect(row.companyInsurance).toBe(0);
  });

  it("يحسب الإضافي على 30 يوماً ووردية 11 ساعة", () => {
    expect(overtimeFromHours(33000, 1, 30, 11)).toBe(100);
  });
});
