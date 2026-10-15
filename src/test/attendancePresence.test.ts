import { describe, expect, it } from "vitest";
import {
  applyOfflineInternetCheckout,
  dueOfflineCheckouts,
  formatCountdown,
  OFFLINE_AUTO_CHECKOUT_MS,
  OFFLINE_CHECKOUT_NOTE,
  PRESENCE_STALE_MS,
  presenceWatch,
  type AttendancePresence,
} from "@/lib/attendancePresence";
import type { StoredAttendanceRow } from "@/lib/attendanceStorage";

function presence(partial: Partial<AttendancePresence> & Pick<AttendancePresence, "heartbeatAtMs">): AttendancePresence {
  return {
    id: "EMP-009",
    employeeId: "EMP-009",
    name: "موظف",
    sessionId: "ATT-1",
    workLocationId: "LOC-1",
    workLocationName: "المكتب",
    updatedAtMs: partial.heartbeatAtMs,
    ...partial,
  };
}

describe("attendance offline checkout", () => {
  it("keeps an employee online while the heartbeat is fresh", () => {
    const now = 10_000;
    expect(presenceWatch(presence({ heartbeatAtMs: now - 10_000 }), now).state).toBe("online");
  });

  it("starts a 5-minute countdown after the heartbeat goes stale", () => {
    const now = PRESENCE_STALE_MS + 60_000;
    const watch = presenceWatch(presence({ heartbeatAtMs: 0 }), now);
    expect(watch.state).toBe("offline-pending");
    if (watch.state !== "offline-pending") return;
    expect(watch.remainingMs).toBe(OFFLINE_AUTO_CHECKOUT_MS - 60_000);
    expect(formatCountdown(watch.remainingMs)).toBe("04:00");
  });

  it("marks checkout due after five offline minutes", () => {
    const now = PRESENCE_STALE_MS + OFFLINE_AUTO_CHECKOUT_MS + 1;
    expect(presenceWatch(presence({ heartbeatAtMs: 0 }), now).state).toBe("offline-due");
  });

  it("applies an internet-drop checkout only to the open office session", () => {
    const rows: StoredAttendanceRow[] = [
      {
        id: "ATT-1",
        employeeId: "EMP-009",
        name: "موظف",
        department: "المبيعات",
        checkIn: "08:00",
        checkOut: "-",
        status: "pending",
        date: "2026-10-10",
        workLocationId: "LOC-1",
      },
    ];
    const next = applyOfflineInternetCheckout(rows, "ATT-1", new Date("2026-10-10T08:20:00"));
    expect(next[0].checkOut).toBe("08:20");
    expect(next[0].checkOutLocation).toBe(OFFLINE_CHECKOUT_NOTE);
    expect(next[0].notes).toBe(OFFLINE_CHECKOUT_NOTE);
    expect(next[0].status).toBe("active");
  });

  it("lists only office sessions whose offline timer has finished", () => {
    const attendance: StoredAttendanceRow[] = [
      {
        id: "ATT-1",
        employeeId: "EMP-009",
        name: "موظف",
        department: "المبيعات",
        checkIn: "08:00",
        checkOut: "-",
        status: "pending",
        date: "2026-10-10",
        workLocationId: "LOC-1",
      },
    ];
    const pending = dueOfflineCheckouts(
      attendance,
      [presence({ heartbeatAtMs: 0 })],
      PRESENCE_STALE_MS + 30_000,
    );
    expect(pending).toEqual([]);
    const due = dueOfflineCheckouts(
      attendance,
      [presence({ heartbeatAtMs: 0 })],
      PRESENCE_STALE_MS + OFFLINE_AUTO_CHECKOUT_MS + 1,
    );
    expect(due.map((row) => row.employeeId)).toEqual(["EMP-009"]);
  });
});
