import { describe, expect, it } from "vitest";
import {
  employeeLeaveTypeNames,
  isEmployeeHiddenLeaveName,
  isPermissionLeaveName,
  loadLeaveTypes,
  persistLeaveTypes,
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
    expect(names).not.toContain("راحة");
    expect(names).not.toContain("يخصم من الراتب");
    expect(names).not.toContain("ادارة العمل");
    localStorage.removeItem("erp_hr_leave_types_v1");
  });

  it("renames lateness to permission and shows it to the employee", () => {
    expect(isPermissionLeaveName("إذن")).toBe(true);
    expect(isPermissionLeaveName("تأخير")).toBe(true);
    saveLeaveTypes([
      { id: "LT-leave", name: "إجازة", kind: "leave", active: true, employeeVisible: true },
      { id: "LT-late", name: "تأخير", kind: "lateness", active: true, employeeVisible: true },
      { id: "LT-break", name: "راحة", kind: "early_leave", active: true, employeeVisible: true },
    ]);
    const names = employeeLeaveTypeNames();
    expect(names).toContain("إذن");
    expect(names).not.toContain("تأخير");
    expect(names).not.toContain("راحة");
    localStorage.removeItem("erp_hr_leave_types_v1");
  });

  it("filters leave types separately from permission types", () => {
    saveLeaveTypes([
      { id: "LT-leave", name: "إجازة", kind: "leave", active: true, employeeVisible: true },
      { id: "LT-personal", name: "إذن شخصي", kind: "early_leave", active: true, employeeVisible: true },
      { id: "LT-late", name: "إذن", kind: "lateness", active: true, employeeVisible: true },
    ]);
    expect(employeeLeaveTypeNames("leave")).toEqual(["إجازة"]);
    expect(employeeLeaveTypeNames("permission")).toContain("إذن شخصي");
    expect(employeeLeaveTypeNames("permission")).toContain("إذن");
    expect(employeeLeaveTypeNames("permission")).not.toContain("إجازة");
    localStorage.removeItem("erp_hr_leave_types_v1");
  });

  it("shows casual balance leave as إجازة on the employee request list", () => {
    saveLeaveTypes([
      { id: "LT-cas", name: "عارضة من رصيد الإجازات", kind: "leave", active: true, employeeVisible: true },
      { id: "LT-late", name: "إذن", kind: "lateness", active: true, employeeVisible: true },
      { id: "LT-break", name: "راحة", kind: "early_leave", active: true, employeeVisible: true },
    ]);
    const names = employeeLeaveTypeNames();
    expect(names).toContain("إجازة");
    expect(names).not.toContain("عارضة من رصيد الإجازات");
    expect(names).toContain("إذن");
    expect(names).not.toContain("راحة");
    localStorage.removeItem("erp_hr_leave_types_v1");
  });
});

describe("leave type persistence", () => {
  it("keeps renamed types after reload and does not re-inject deleted defaults", () => {
    persistLeaveTypes([
      { id: "LT-leave", name: "عارضة من رصيد الإجازات", kind: "leave", active: true, employeeVisible: true, notes: "معدل" },
      { id: "LT-late", name: "إذن", kind: "lateness", active: true, employeeVisible: false },
    ]);
    const loaded = loadLeaveTypes();
    expect(loaded.find((t) => t.id === "LT-leave")?.name).toBe("عارضة من رصيد الإجازات");
    expect(loaded.find((t) => t.id === "LT-leave")?.notes).toBe("معدل");
    expect(loaded.find((t) => t.id === "LT-late")?.employeeVisible).toBe(false);
    expect(loaded.some((t) => t.id === "LT-annual")).toBe(false);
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
