import { describe, expect, it } from "vitest";
import {
  ATTENDANCE_KEY,
  loadAttendance,
  newAttendanceId,
  saveAttendance,
} from "@/lib/attendanceStorage";
import { HR_DIRECT_KEYS } from "@/lib/hrDirectKeys";
import { nextAttendanceId } from "@/lib/attendanceSessions";
import {
  applyTombstonesToValue,
  attendanceValueHasRequired,
  ensureRecordIdsInValue,
  ERP_SYNC_TOMBSTONE_KEY,
  mergeSyncValues,
  normalizeAttendanceValue,
  syncValueRecordIds,
  unwrapSyncJson,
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

  it("does not collapse two punches for the same employee into one row", () => {
    const merged = JSON.parse(
      mergeSyncValues(
        JSON.stringify([
          {
            id: "ATT-old",
            employeeId: "EMP-AH",
            name: "عبدالحميد تست",
            checkIn: "13:00",
            checkOut: "23:00",
            date: "2026-10-18",
          },
        ]),
        JSON.stringify([
          {
            id: "ATT-new",
            employeeId: "EMP-AH",
            name: "عبدالحميد تست",
            checkIn: "02:10:05",
            checkOut: "-",
            date: "2026-10-19",
          },
        ]),
        ATTENDANCE_KEY,
        {},
        "right",
      ) || "[]",
    ) as Array<{ id: string }>;
    expect(merged.map((row) => row.id).sort()).toEqual(["ATT-new", "ATT-old"]);
  });

  it("pulls attendance with the other HR keys", () => {
    expect(HR_DIRECT_KEYS).toContain("erp_attendance_v2");
    expect(HR_DIRECT_KEYS).toContain("erp_attendance_presence_v1");
  });

  it("keeps a local checkout when the cloud copy is still open at the same stamp", () => {
    const merged = JSON.parse(
      mergeSyncValues(
        JSON.stringify([
          {
            id: "ATT-open",
            employeeId: "EMP-AH",
            checkIn: "08:00",
            checkOut: "17:05",
            checkOutAt: "2026-10-24T17:05:00.000Z",
            status: "active",
            date: "2026-10-24",
            updatedAtMs: 1000,
          },
        ]),
        JSON.stringify([
          {
            id: "ATT-open",
            employeeId: "EMP-AH",
            checkIn: "08:00",
            checkOut: "-",
            status: "pending",
            date: "2026-10-24",
            updatedAtMs: 1000,
          },
        ]),
        ATTENDANCE_KEY,
        {},
        "right",
      ) || "[]",
    ) as Array<{ checkOut: string; status: string }>;
    expect(merged[0].checkOut).toBe("17:05");
    expect(merged[0].status).toBe("active");
  });

  it("puts a dropped punch back into the merged payload", () => {
    const punch = {
      id: "ATT-live",
      employeeId: "EMP-AH",
      name: "عبدالحميد تست",
      checkIn: "02:10:05",
      checkOut: "-",
      date: "2026-10-19",
    };
    const merged = ensureRecordIdsInValue(
      JSON.stringify([{ id: "ATT-old", employeeId: "EMP-AH", checkIn: "13:00" }]),
      JSON.stringify([punch]),
      ["ATT-live"],
    );
    expect(syncValueRecordIds(merged)).toContain("ATT-live");
    expect(syncValueRecordIds(merged)).toContain("ATT-old");
  });

  it("reads punch ids from a JSON column object, not String(object)", () => {
    expect(syncValueRecordIds([{ id: "ATT-live" }, { id: "ATT-2" }])).toEqual(["ATT-live", "ATT-2"]);
    expect(syncValueRecordIds(JSON.stringify([{ id: "ATT-live" }]))).toEqual(["ATT-live"]);
    expect(syncValueRecordIds(String([{ id: "ATT-live" }]))).toEqual([]);
  });

  it("reads punches from wrapped, double-encoded, and jsonb-like values", () => {
    const punch = { id: "ATT-live", employeeId: "EMP-AH", checkIn: "02:10:05", date: "2026-10-22" };
    expect(unwrapSyncJson({ items: [punch] })).toEqual([punch]);
    expect(syncValueRecordIds({ items: [punch] })).toEqual(expect.arrayContaining(["ATT-live", "EMP-AH"]));
    expect(syncValueRecordIds(JSON.stringify(JSON.stringify([punch])))).toContain("ATT-live");
    expect(syncValueRecordIds({ value: JSON.stringify([punch]) })).toContain("ATT-live");
    expect(attendanceValueHasRequired({ rows: [punch] }, ["EMP-AH"])).toBe(true);
    expect(normalizeAttendanceValue({ items: [punch] })).toBe(JSON.stringify([punch]));
    const injected = ensureRecordIdsInValue({ items: [{ id: "ATT-old", employeeId: "EMP-1" }] }, JSON.stringify([punch]), [
      "ATT-live",
    ]);
    expect(attendanceValueHasRequired(injected, ["ATT-live"])).toBe(true);
  });

});
