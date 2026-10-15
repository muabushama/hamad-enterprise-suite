import { describe, expect, it } from "vitest";
import {
  ATTENDANCE_KEY,
  loadAttendance,
  newAttendanceId,
  saveAttendance,
} from "@/lib/attendanceStorage";
import { nextAttendanceId } from "@/lib/attendanceSessions";
import {
  applyTombstonesToValue,
  ERP_SYNC_TOMBSTONE_KEY,
  mergeSyncValues,
} from "@/lib/cloudSyncMerge";
import { HR_RESET_PUSH_KEY } from "@/lib/systemDataBackup";

describe("attendance sync", () => {
  it("issues unique ids that do not collide with wiped numeric punches", () => {
    const first = newAttendanceId();
    const second = nextAttendanceId([]);
    expect(first).toMatch(/^ATT-/);
    expect(second).toMatch(/^ATT-/);
    expect(first).not.toBe(second);
    expect(Number.isFinite(Number(first))).toBe(false);
  });

  it("starts empty instead of injecting demo punches", () => {
    localStorage.removeItem(ATTENDANCE_KEY);
    expect(loadAttendance()).toEqual([]);
  });

  it("stamps saved punches and clears matching tombstones", () => {
    localStorage.setItem(
      ERP_SYNC_TOMBSTONE_KEY,
      JSON.stringify({ [ATTENDANCE_KEY]: { "1": 1_790_000_000_000, "ATT-keep": 1_790_000_000_000 } }),
    );
    saveAttendance([
      {
        id: "ATT-keep",
        employeeId: "EMP-009",
        name: "موظف",
        department: "المبيعات",
        checkIn: "09:00",
        checkOut: "-",
        status: "pending",
        date: "2026-10-10",
      },
    ]);
    const stored = JSON.parse(localStorage.getItem(ATTENDANCE_KEY) || "[]") as Array<{
      id: string;
      updatedAtMs?: number;
    }>;
    expect(stored[0].id).toBe("ATT-keep");
    expect(Number(stored[0].updatedAtMs)).toBeGreaterThan(0);
    const tombs = JSON.parse(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY) || "{}") as Record<
      string,
      Record<string, number>
    >;
    expect(tombs[ATTENDANCE_KEY]?.["ATT-keep"]).toBeUndefined();
    expect(tombs[ATTENDANCE_KEY]?.["1"]).toBeUndefined();
    localStorage.removeItem(ATTENDANCE_KEY);
    localStorage.removeItem(ERP_SYNC_TOMBSTONE_KEY);
  });

  it("drops reused numeric ids killed by HR wipe unless the new punch is newer", () => {
    const dead = { [ATTENDANCE_KEY]: { "1": 2000, "2": 2000 } };
    const reused = applyTombstonesToValue(
      ATTENDANCE_KEY,
      JSON.stringify([{ id: 1, employeeId: "EMP-009", checkIn: "08:00" }]),
      dead,
    );
    expect(JSON.parse(reused)).toEqual([]);
    const stamped = applyTombstonesToValue(
      ATTENDANCE_KEY,
      JSON.stringify([{ id: 1, employeeId: "EMP-009", checkIn: "08:00", updatedAtMs: 5000 }]),
      dead,
    );
    expect(JSON.parse(stamped)[0].id).toBe(1);
    const unique = applyTombstonesToValue(
      ATTENDANCE_KEY,
      JSON.stringify([{ id: "ATT-abc", employeeId: "EMP-009", checkIn: "08:00" }]),
      dead,
    );
    expect(JSON.parse(unique)[0].id).toBe("ATT-abc");
  });

  it("lets a cloud employee punch appear on an empty admin list", () => {
    localStorage.removeItem(HR_RESET_PUSH_KEY);
    const cloud = JSON.stringify([
      {
        id: "ATT-emp-1",
        employeeId: "EMP-009",
        name: "موظف",
        checkIn: "08:11",
        checkOut: "-",
        status: "pending",
        date: "2026-10-10",
      },
    ]);
    const merged = JSON.parse(mergeSyncValues("[]", cloud, ATTENDANCE_KEY, {}, "left") || "[]") as Array<{
      id: string;
    }>;
    expect(merged.some((row) => row.id === "ATT-emp-1")).toBe(true);
    localStorage.setItem(HR_RESET_PUSH_KEY, "pending");
    expect(mergeSyncValues("[]", cloud, ATTENDANCE_KEY, {}, "left")).toBe("[]");
    localStorage.removeItem(HR_RESET_PUSH_KEY);
  });
});
