import { describe, expect, it } from "vitest";
import { computeLeaveBalance, MONTHLY_LEAVE_ACCRUAL, monthsElapsedThisYear } from "@/lib/leaveBalance";
import type { LeaveRecord } from "@/lib/leavesStorage";

describe("monthly casual leave accrual", () => {
  it("counts months from year start including the current month", () => {
    expect(monthsElapsedThisYear("2020-01-01", new Date("2026-10-15T12:00:00"))).toBe(10);
    expect(monthsElapsedThisYear("2026-03-20", new Date("2026-10-15T12:00:00"))).toBe(7);
  });

  it("shows earned as monthly accrual capped by annual days, not opening + accrual", () => {
    const asOf = new Date("2026-04-15T12:00:00");
    const bal = computeLeaveBalance({ annualLeaveDays: 15, joinDate: "2024-01-01" }, [], "EMP-1", asOf);
    expect(bal.monthsServed).toBe(4);
    expect(bal.accrued).toBe(4 * MONTHLY_LEAVE_ACCRUAL);
    expect(bal.earned).toBe(5);
    expect(bal.remaining).toBe(5);
    expect(bal.opening).toBe(15);
  });

  it("does not exceed the annual cap", () => {
    const asOf = new Date("2026-12-20T12:00:00");
    const bal = computeLeaveBalance({ annualLeaveDays: 15, joinDate: "2020-01-01" }, [], "EMP-1", asOf);
    expect(bal.accrued).toBe(15);
    expect(bal.earned).toBe(15);
  });

  it("subtracts approved leave days from the monthly remaining", () => {
    const asOf = new Date("2026-04-15T12:00:00");
    const leaves: LeaveRecord[] = [
      {
        id: "L1",
        employeeId: "EMP-1",
        employeeName: "أ",
        type: "إجازة",
        from: "2026-04-01",
        to: "2026-04-02",
        days: 2,
        status: "approved",
        payType: "paid",
      },
    ];
    const bal = computeLeaveBalance({ annualLeaveDays: 15, joinDate: "2024-01-01" }, leaves, "EMP-1", asOf);
    expect(bal.used).toBe(2);
    expect(bal.remaining).toBe(3);
  });
});
