import { beforeEach, describe, expect, it } from "vitest";
import {
  applyUnusedPermissionReturn,
  canRequestPermissionHours,
  permissionHoursCharged,
  weekStartSaturday,
} from "@/lib/permissionBalance";
import { applyAdminLeaveEdit, persistLeaves, type LeaveRecord } from "@/lib/leavesStorage";
import { saveHrPolicy, loadHrPolicy } from "@/lib/hrPolicyStorage";

function permission(partial: Partial<LeaveRecord>): LeaveRecord {
  return {
    id: partial.id || "LV-1",
    employeeId: "EMP-1",
    employeeName: "موظف",
    type: "إذن شخصي",
    from: "2026-10-12",
    to: "2026-10-12",
    days: 0,
    status: "approved",
    category: "time_off",
    hours: 3,
    requestedHours: 3,
    fromTime: "10:00",
    toTime: "13:00",
    ...partial,
  };
}

describe("weekly permission balance", () => {
  beforeEach(() => {
    localStorage.clear();
    const p = loadHrPolicy();
    saveHrPolicy({ ...p, weeklyPermissionHours: 6 });
  });

  it("starts the week on Saturday", () => {
    expect(weekStartSaturday("2026-10-15")).toBe("2026-10-10");
  });

  it("blocks when weekly 6 hours are exhausted", () => {
    persistLeaves([permission({ hours: 6, requestedHours: 6, fromTime: "09:00", toTime: "15:00" })]);
    const gate = canRequestPermissionHours("EMP-1", "2026-10-12", 1);
    expect(gate.ok).toBe(false);
    expect(gate.remainingHours).toBe(0);
  });

  it("returns unused hours when the employee comes back early", () => {
    persistLeaves([permission({})]);
    const updated = applyUnusedPermissionReturn("EMP-1", "2026-10-12", "12:00");
    expect(updated?.usedHours).toBe(2);
    expect(updated?.returnedHours).toBe(1);
    const gate = canRequestPermissionHours("EMP-1", "2026-10-12", 4);
    expect(gate.ok).toBe(true);
    expect(gate.summary.usedHours).toBe(2);
  });

  it("reclassifies type without changing charged hours", () => {
    const row = permission({});
    const next = applyAdminLeaveEdit(row, { type: "إذن إداري" }, "admin");
    expect(next.type).toBe("إذن إداري");
    expect(next.requestedHours).toBe(3);
    expect(permissionHoursCharged(next)).toBe(3);
    expect(next.adminNote).toContain("إذن إداري");
  });
});
