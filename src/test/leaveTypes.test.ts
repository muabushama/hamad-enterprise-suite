import { describe, expect, it } from "vitest";
import {
  employeeLeaveTypeNames,
  isEmployeeHiddenLeaveName,
  isPermissionLeaveName,
  saveLeaveTypes,
} from "@/lib/leaveTypesStorage";
import { hoursBetweenTimes, leaveTimerLabel } from "@/lib/leavesStorage";

describe("employee leave type options", () => {
  it("hides salary-deduction and work-management types from the employee request list", () => {
    expect(isEmployeeHiddenLeaveName("يخصم من الراتب")).toBe(true);
    expect(isEmployeeHiddenLeaveName("ادارة العمل")).toBe(true);
    expect(isEmployeeHiddenLeaveName("اداره العمل")).toBe(true);
    expect(isEmployeeHiddenLeaveName("إجازة")).toBe(false);
    expect(isEmployeeHiddenLeaveName("راحة")).toBe(false);

    saveLeaveTypes([
      { id: "LT-leave", name: "إجازة", kind: "leave", active: true, employeeVisible: true },
      { id: "LT-cut", name: "يخصم من الراتب", kind: "leave", deductsPay: true, active: true, employeeVisible: true },
      { id: "LT-work-admin", name: "ادارة العمل", kind: "leave", active: true, employeeVisible: true },
      { id: "LT-break", name: "راحة", kind: "early_leave", active: true, employeeVisible: true },
    ]);

    const names = employeeLeaveTypeNames();
    expect(names).toContain("إجازة");
    expect(names).toContain("راحة");
    expect(names).not.toContain("يخصم من الراتب");
    expect(names).not.toContain("ادارة العمل");
    localStorage.removeItem("erp_hr_leave_types_v1");
  });

  it("renames lateness to permission and shows it to the employee", () => {
    expect(isPermissionLeaveName("إذن")).toBe(true);
    expect(isPermissionLeaveName("تأخير")).toBe(true);
    saveLeaveTypes([
      { id: "LT-leave", name: "إجازة", kind: "leave", active: true, employeeVisible: true },
      { id: "LT-late", name: "تأخير", kind: "lateness", active: true, employeeVisible: false },
      { id: "LT-break", name: "راحة", kind: "early_leave", active: true, employeeVisible: true },
    ]);
    const names = employeeLeaveTypeNames();
    expect(names).toContain("إذن");
    expect(names).not.toContain("تأخير");
    localStorage.removeItem("erp_hr_leave_types_v1");
  });
});

describe("permission clock range", () => {
  it("computes hours from start to end clock", () => {
    expect(hoursBetweenTimes("09:00", "11:30")).toBe(2.5);
    expect(hoursBetweenTimes("14:00", "14:00")).toBe(0);
    expect(hoursBetweenTimes("16:00", "09:00")).toBe(0);
  });

  it("labels the permission range for admin and employee lists", () => {
    expect(
      leaveTimerLabel({
        type: "إذن",
        category: "time_off",
        fromTime: "09:00",
        toTime: "11:00",
      }),
    ).toBe("من 09:00 إلى 11:00");
  });
});
