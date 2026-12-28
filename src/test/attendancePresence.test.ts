import { describe, expect, it } from "vitest";
import {
  applyOfflineInternetCheckout,
  dueOfflineCheckouts,
  formatCountdown,
  OFFLINE_AUTO_CHECKOUT_MS,
  OFFLINE_CHECKOUT_NOTE,
  PRESENCE_STALE_MS,
  presenceWatch,
  reopenInternetAutoCheckouts,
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
    expect(due).toEqual([]);
  });

  it("reopens today's internet auto-checkout without deleting the punch", () => {
    const rows: StoredAttendanceRow[] = [
      {
        id: "ATT-1",
        employeeId: "EMP-009",
        name: "موظف",
        department: "المبيعات",
        checkIn: "08:00",
        checkOut: "08:20",
        checkOutLocation: OFFLINE_CHECKOUT_NOTE,
        notes: OFFLINE_CHECKOUT_NOTE,
        status: "active",
        date: "2026-10-10",
      },
      {
        id: "ATT-2",
        employeeId: "EMP-010",
        name: "زميل",
        department: "المخازن",
        checkIn: "08:00",
        checkOut: "17:00",
        checkOutLocation: "30.0, 31.0 (مغادرة تلقائية ~120م)",
        status: "active",
        date: "2026-10-10",
      },
    ];
    const { rows: next, reopenedIds } = reopenInternetAutoCheckouts(rows, "2026-10-10");
    expect(next).toHaveLength(2);
    expect(reopenedIds).toEqual(["ATT-1"]);
    expect(next[0].checkOut).toBe("-");
    expect(next[0].checkOutLocation).toBeUndefined();
    expect(next[0].status).toBe("pending");
    expect(next[1].checkOut).toBe("17:00");
  });

  it("does not reopen an older auto-checkout when the employee already punched in again", () => {
    const rows: StoredAttendanceRow[] = [
      {
        id: "ATT-old",
        employeeId: "EMP-009",
        name: "موظف",
        department: "المبيعات",
        checkIn: "08:00",
        checkInAt: "2026-10-10T08:00:00.000Z",
        checkOut: "08:20",
        checkOutLocation: OFFLINE_CHECKOUT_NOTE,
        status: "active",
        date: "2026-10-10",
      },
      {
        id: "ATT-new",
        employeeId: "EMP-009",
        name: "موظف",
        department: "المبيعات",
        checkIn: "08:25",
        checkInAt: "2026-10-10T08:25:00.000Z",
        checkOut: "-",
        status: "pending",
        date: "2026-10-10",
      },
    ];
    const { rows: next, reopenedIds } = reopenInternetAutoCheckouts(rows, "2026-10-10");
    expect(reopenedIds).toEqual([]);
    expect(next[0].checkOut).toBe("08:20");
    expect(next[1].checkOut).toBe("-");
  });
});
