import { describe, expect, it } from "vitest";
import {
  absenceDeductionFromTotal,
  DEFAULT_KPI_SETTINGS,
  KPI_AXIS_KEYS,
  finalKpiScore,
  latePermissionDeductionFromTotal,
  otherKpiDeductionsFromPool,
  totalWeight,
} from "@/lib/hrKpiSettings";
import { deductionFromCut, percentFromCut } from "@/lib/hrKpiStorage";

const OTHER_FULL = 70;

describe("KPI attendance policy — deductions from total 100%", () => {
  it("allows 0–5 absence days with no cut", () => {
    expect(absenceDeductionFromTotal(0)).toBe(0);
    expect(absenceDeductionFromTotal(4)).toBe(0);
    expect(absenceDeductionFromTotal(5)).toBe(0);
  });

  it("cuts 5% of total KPI on the 6th absence day", () => {
    expect(absenceDeductionFromTotal(6)).toBe(5);
  });

  it("adds 10% more on the 7th day (cumulative 15%)", () => {
    expect(absenceDeductionFromTotal(7)).toBe(15);
  });

  it("freezes extra absence days until the >7 rule is defined", () => {
    expect(absenceDeductionFromTotal(8)).toBe(15);
    expect(absenceDeductionFromTotal(9)).toBe(15);
    expect(absenceDeductionFromTotal(12)).toBe(15);
    expect(absenceDeductionFromTotal(8)).toBe(absenceDeductionFromTotal(7));
  });

  it("allows 6 combined late+permission hours with no cut", () => {
    expect(latePermissionDeductionFromTotal(4, 2).deduction).toBe(0);
    expect(latePermissionDeductionFromTotal(6, 0).extraHours).toBe(0);
    expect(latePermissionDeductionFromTotal(0, 6).deduction).toBe(0);
  });

  it("cuts 5% of total KPI for the first extra hour", () => {
    const r = latePermissionDeductionFromTotal(5, 2);
    expect(r.totalDelayHours).toBe(7);
    expect(r.extraHours).toBe(1);
    expect(r.deduction).toBe(5);
  });

  it("cuts 10% of total KPI for two extra hours", () => {
    const r = latePermissionDeductionFromTotal(8, 0);
    expect(r.extraHours).toBe(2);
    expect(r.deduction).toBe(10);
  });

  it("cuts 15% of total KPI for the third extra hour", () => {
    const r = latePermissionDeductionFromTotal(6, 3);
    expect(r.totalDelayHours).toBe(9);
    expect(r.extraHours).toBe(3);
    expect(r.deduction).toBe(15);
  });

  it("matches the spec examples for final score when other bands are full", () => {
    const otherCut = otherKpiDeductionsFromPool(OTHER_FULL, OTHER_FULL);
    expect(otherCut).toBe(0);

    expect(finalKpiScore(absenceDeductionFromTotal(6), 0, otherCut)).toBe(95);
    expect(finalKpiScore(absenceDeductionFromTotal(7), 0, otherCut)).toBe(85);
    expect(finalKpiScore(0, latePermissionDeductionFromTotal(5, 2).deduction, otherCut)).toBe(95);
    expect(finalKpiScore(0, latePermissionDeductionFromTotal(8, 0).deduction, otherCut)).toBe(90);
  });

  it("does not add absence cut after day 7 even if other bands are full", () => {
    const otherCut = 0;
    expect(finalKpiScore(absenceDeductionFromTotal(8), 0, otherCut)).toBe(85);
    expect(finalKpiScore(absenceDeductionFromTotal(12), 0, otherCut)).toBe(
      finalKpiScore(absenceDeductionFromTotal(7), 0, otherCut),
    );
  });

  it("subtracts other KPI deductions from the remaining 70%", () => {
    expect(otherKpiDeductionsFromPool(70, 70)).toBe(0);
    expect(otherKpiDeductionsFromPool(70, 60)).toBe(10);
    expect(finalKpiScore(5, 5, 10)).toBe(80);
  });

  it("locks four KPI bands totaling 100", () => {
    expect(KPI_AXIS_KEYS).toEqual(["attendance", "punctuality", "workErrors", "tasks"]);
    expect(DEFAULT_KPI_SETTINGS.weights).toEqual({
      attendance: 15,
      punctuality: 15,
      workErrors: 40,
      tasks: 30,
    });
    expect(totalWeight(DEFAULT_KPI_SETTINGS.weights)).toBe(100);
  });
});

describe("KPI manual cuts — percent or amount from salary", () => {
  it("uses a percent cut as-is", () => {
    expect(percentFromCut({ mode: "percent", value: 10 }, 8000)).toBe(10);
    expect(deductionFromCut({ mode: "percent", value: 10 }, 8000, 40)).toBe(10);
  });

  it("converts an amount to percent of salary", () => {
    expect(percentFromCut({ mode: "amount", value: 800 }, 8000)).toBe(10);
    expect(deductionFromCut({ mode: "amount", value: 800 }, 8000, 40)).toBe(10);
  });

  it("caps the cut at the band weight", () => {
    expect(deductionFromCut({ mode: "percent", value: 50 }, 8000, 40)).toBe(40);
    expect(deductionFromCut({ mode: "amount", value: 5000 }, 8000, 30)).toBe(30);
  });

  it("does not convert amount without a salary", () => {
    expect(percentFromCut({ mode: "amount", value: 500 }, 0)).toBe(0);
    expect(deductionFromCut({ mode: "amount", value: 500 }, 0, 40)).toBe(0);
  });
});
