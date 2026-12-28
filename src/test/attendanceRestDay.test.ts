import { beforeEach, describe, expect, it } from "vitest";
import { buildAttendanceSummaries, todayAttendanceCounts, workingDaysInWeek } from "@/lib/attendanceBoard";
import { DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { loadHrPolicy, saveHrPolicy } from "@/lib/hrPolicyStorage";

const emp = DEFAULT_EMPLOYEES[0];

function summaries(todayIso: string) {
  const day = new Date(`${todayIso}T12:00:00`);
  return buildAttendanceSummaries({
    employees: [emp],
    shifts: [],
    attendance: [],
    weekDate: day,
    monthDate: day,
    monthRef: todayIso.slice(0, 7),
    todayIso,
    employeeIds: [emp.id],
  });
}

describe("friday and official rest days", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not mark an employee without a punch as absent on Friday", () => {
    const rows = summaries("2026-10-16");
    expect(rows[0]?.todayStatus).toBe("rest");
    expect(todayAttendanceCounts(rows).absentCount).toBe(0);
    expect(todayAttendanceCounts(rows).restCount).toBe(1);
  });

  it("marks an employee without a punch as absent on Sunday", () => {
    const rows = summaries("2026-10-18");
    expect(rows[0]?.todayStatus).toBe("absent");
    expect(todayAttendanceCounts(rows).absentCount).toBe(1);
    expect(todayAttendanceCounts(rows).restCount).toBe(0);
  });

  it("treats an official rest holiday like Friday", () => {
    const policy = loadHrPolicy();
    saveHrPolicy({
      ...policy,
      companyHolidays: [
        {
          id: "h-test",
          name: "عطلة اختبار",
          kind: "custom",
          startDate: "2026-10-19",
          endDate: "2026-10-19",
          salaryMultiplierIfWorked: 2,
          isWorkDay: false,
        },
      ],
    });
    const rows = summaries("2026-10-19");
    expect(rows[0]?.todayStatus).toBe("rest");
    expect(workingDaysInWeek(new Date("2026-10-19T12:00:00"))).toBeLessThan(6);
  });
});
