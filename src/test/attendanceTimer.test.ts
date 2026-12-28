import { describe, expect, it } from "vitest";
import { accumulatedShiftMs, aggregateDayMetrics, formatShiftElapsed } from "@/lib/attendanceSessions";
import { clockOnDay, nowClockWithSeconds, parseTimeToMinutes } from "@/lib/attendanceUtils";

describe("attendance timer", () => {
  it("reads HH:mm:ss without treating seconds as extra minutes", () => {
    expect(parseTimeToMinutes("08:05:17")).toBe(8 * 60 + 5);
    expect(parseTimeToMinutes("08:05")).toBe(8 * 60 + 5);
  });

  it("starts elapsed time from the actual punch instant, not the start of the minute", () => {
    const punchedAt = "2026-10-19T06:05:17.000Z";
    const start = clockOnDay("08:05", new Date("2026-10-19T08:05:37"), punchedAt);
    const later = new Date("2026-10-19T06:05:37.000Z");
    expect(start).not.toBeNull();
    expect(Math.round((later.getTime() - start!.getTime()) / 1000)).toBe(20);
  });

  it("writes a clock with seconds", () => {
    expect(nowClockWithSeconds(new Date(2026, 9, 19, 8, 5, 17))).toBe("08:05:17");
  });

  it("continues the shift timer after checkout then check-in", () => {
    const now = new Date(2026, 9, 24, 13, 10, 0);
    const ms = accumulatedShiftMs(
      [
        { checkIn: "08:00:00", checkOut: "10:00:00" },
        { checkIn: "12:00:00", checkOut: "" },
      ],
      now,
      { startTime: "08:00", endTime: "17:00" },
    );
    expect(Math.round(ms / 60000)).toBe(2 * 60 + 70);
    expect(formatShiftElapsed(ms)).toBe("03:10:00");
  });

  it("starts from zero after the shift ends and a new punch starts", () => {
    const now = new Date(2026, 9, 24, 18, 20, 0);
    const ms = accumulatedShiftMs(
      [
        { checkIn: "08:00:00", checkOut: "17:00:00" },
        { checkIn: "18:00:00", checkOut: "" },
      ],
      now,
      { startTime: "08:00", endTime: "17:00" },
    );
    expect(Math.round(ms / 60000)).toBe(20);
    expect(formatShiftElapsed(ms)).toBe("00:20:00");
  });

  it("does not double-count overlapping punches or mark night work as morning delay", () => {
    const m = aggregateDayMetrics(
      [
        { id: "1", employeeId: "E", name: "ت", department: "", checkIn: "20:33:06", checkOut: "20:38:31", status: "active", date: "2026-10-24" },
        { id: "2", employeeId: "E", name: "ت", department: "", checkIn: "20:33:10", checkOut: "20:36:06", status: "active", date: "2026-10-24" },
        { id: "3", employeeId: "E", name: "ت", department: "", checkIn: "20:54:28", checkOut: "20:57:46", status: "active", date: "2026-10-24" },
      ],
      { startTime: "08:00", endTime: "17:00" },
    );
    expect(m.netMin).toBe(8);
    expect(m.delayMin).toBe(0);
    expect(m.otMin).toBe(0);
  });
});
