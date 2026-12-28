import { describe, expect, it } from "vitest";
import { applyShiftEndAutoCheckouts, SHIFT_END_CHECKOUT_NOTE } from "@/lib/shiftAutoCheckout";
import { punchRadiusMeters, validatePunchAtAnyLocation } from "@/lib/attendanceGeo";
import type { StoredAttendanceRow } from "@/lib/attendanceStorage";
import type { StoredEmployee } from "@/lib/employeesStorage";
import type { WorkShift } from "@/lib/shiftsStorage";
import type { WorkLocation } from "@/lib/workLocationsStorage";

const emp = {
  id: "EMP-009",
  name: "موظف",
  department: "المبيعات",
  status: "active",
  shiftId: "SH-1",
} as StoredEmployee;

const morning: WorkShift = { id: "SH-1", name: "صباحي", startTime: "08:00", endTime: "17:00" };
const night: WorkShift = { id: "SH-2", name: "مسائي", startTime: "16:00", endTime: "03:00" };

function openRow(partial: Partial<StoredAttendanceRow>): StoredAttendanceRow {
  return {
    id: "ATT-1",
    employeeId: "EMP-009",
    name: "موظف",
    department: "المبيعات",
    checkIn: "08:05",
    checkOut: "-",
    status: "pending",
    date: "2026-12-26",
    ...partial,
  };
}

describe("shift-end auto checkout", () => {
  it("closes an open morning session after 17:00", () => {
    const row = openRow({ checkInAt: "2026-12-26T08:05:00.000+02:00" });
    const { closedIds, rows } = applyShiftEndAutoCheckouts(
      [row],
      [emp],
      [morning],
      new Date("2026-12-26T17:01:00+02:00"),
    );
    expect(closedIds).toEqual(["ATT-1"]);
    expect(rows[0].checkOut).not.toBe("-");
    expect(rows[0].checkOutLocation).toBe(SHIFT_END_CHECKOUT_NOTE);
  });

  it("does not close during the shift", () => {
    const row = openRow({ checkInAt: "2026-12-26T08:05:00.000+02:00" });
    const { closedIds } = applyShiftEndAutoCheckouts(
      [row],
      [emp],
      [morning],
      new Date("2026-12-26T16:50:00+02:00"),
    );
    expect(closedIds).toEqual([]);
  });

  it("does not close a session when the employee has no shift", () => {
    const row = openRow({ checkInAt: "2026-12-26T08:05:00.000+02:00" });
    const { closedIds } = applyShiftEndAutoCheckouts(
      [row],
      [{ ...emp, shiftId: undefined }],
      [morning],
      new Date("2026-12-26T19:10:00+02:00"),
    );
    expect(closedIds).toEqual([]);
  });

  it("closes only the logged-in employee's session", () => {
    const other = openRow({ id: "ATT-2", employeeId: "EMP-OTHER", checkInAt: "2026-12-26T08:05:00.000+02:00" });
    const mine = openRow({ checkInAt: "2026-12-26T08:05:00.000+02:00" });
    const { closedIds } = applyShiftEndAutoCheckouts(
      [mine, other],
      [emp, { ...emp, id: "EMP-OTHER" }],
      [morning],
      new Date("2026-12-26T17:01:00+02:00"),
      "EMP-009",
    );
    expect(closedIds).toEqual(["ATT-1"]);
  });

  it("closes an overnight shift after 03:00 the next day", () => {
    const nightEmp = { ...emp, shiftId: "SH-2" };
    const row = openRow({
      checkIn: "16:10",
      checkInAt: "2026-12-26T16:10:00.000+02:00",
    });
    const { closedIds } = applyShiftEndAutoCheckouts(
      [row],
      [nightEmp],
      [night],
      new Date("2026-12-27T03:05:00+02:00"),
    );
    expect(closedIds).toEqual(["ATT-1"]);
  });
});

describe("mobile punch radius", () => {
  it("uses the configured 100m workplace radius", () => {
    expect(punchRadiusMeters({ radiusMeters: 100 })).toBe(100);
    const office: WorkLocation = {
      id: "LOC-1",
      name: "المكتب",
      kind: "office",
      lat: "30.000000",
      lng: "31.000000",
      radiusMeters: 100,
    };
    const inside = validatePunchAtAnyLocation("30.000500, 31.000000", [office]);
    expect(inside.ok).toBe(true);
    const outside = validatePunchAtAnyLocation("30.001538, 31.000000", [office]);
    expect(outside.ok).toBe(false);
  });
});
