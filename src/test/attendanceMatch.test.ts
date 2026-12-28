import { describe, expect, it } from "vitest";
import { buildAttendanceSummaries } from "@/lib/attendanceBoard";
import { isPunchOnDay, ownerEmployeeId } from "@/lib/attendanceMatch";
import { localIsoDate } from "@/lib/attendanceUtils";
import type { StoredEmployee } from "@/lib/employeesStorage";

const emp = {
  id: "EMP-AH",
  name: "عبدالحميد تست",
  department: "إداري",
  position: "",
  phone: "",
  salary: "0",
  joinDate: "2026-01-01",
  status: "active",
  loginEmail: "abdelhamid@test.local",
  salaryCode: "AH-1",
} as StoredEmployee;

describe("attendance matching for admin board", () => {
  it("attaches an app punch saved under another id when the name matches", () => {
    const day = localIsoDate();
    const rows = buildAttendanceSummaries({
      employees: [emp],
      shifts: [],
      attendance: [
        {
          id: "ATT-app",
          employeeId: "USR:abdelhamid@test.local",
          name: "عبدالحميد تست",
          department: "إداري",
          checkIn: "14:10:05",
          checkOut: "-",
          status: "pending",
          date: day,
        },
      ],
      weekDate: new Date(`${day}T12:00:00`),
      monthDate: new Date(`${day}T12:00:00`),
      monthRef: day.slice(0, 7),
      todayIso: day,
      employeeIds: [emp.id],
    });
    expect(rows[0]?.todayCheckIn).toBe("14:10:05");
    expect(rows[0]?.todayStatus).toBe("late");
  });

  it("treats a UTC date from last night as today when local day already rolled over", () => {
    const localToday = localIsoDate();
    const utcToday = new Date().toISOString().slice(0, 10);
    expect(
      isPunchOnDay({ date: utcToday, checkInAt: undefined }, localToday),
    ).toBe(true);
    expect(ownerEmployeeId({ employeeId: "AH-1", name: "عبدالحميد تست" }, [emp])).toBe("EMP-AH");
    expect(ownerEmployeeId({ employeeId: "USR:abdelhamid@test.local", name: "" }, [emp])).toBe("EMP-AH");
  });
});
