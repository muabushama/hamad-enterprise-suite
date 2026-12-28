import { describe, expect, it } from "vitest";
import { addClockMinutes, defaultPermissionWindow, parseFlexibleClock, shiftUsualTimes } from "@/lib/shiftClock";

describe("shiftClock", () => {
  it("parses dropdown and typed clocks including 12-hour", () => {
    expect(parseFlexibleClock("10:00")).toBe("10:00");
    expect(parseFlexibleClock("1:30 PM")).toBe("13:30");
    expect(parseFlexibleClock("1:30 م")).toBe("13:30");
    expect(parseFlexibleClock("10:00 AM")).toBe("10:00");
    expect(parseFlexibleClock("12:15 ص")).toBe("00:15");
  });

  it("builds usual shift times from the employee shift start", () => {
    const times = shiftUsualTimes({ id: "SH-1", name: "صباحي", startTime: "10:00", endTime: "18:00" }, 60);
    expect(times[0]).toBe("10:00");
    expect(times).toContain("13:00");
    expect(times.at(-1)).toBe("18:00");
  });

  it("defaults permission window to the shift start", () => {
    expect(defaultPermissionWindow({ id: "s", name: "s", startTime: "10:00", endTime: "19:00" })).toEqual({
      fromTime: "10:00",
      toTime: "11:00",
    });
    expect(addClockMinutes("10:00", 90)).toBe("11:30");
  });
});
