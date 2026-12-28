import { describe, expect, it } from "vitest";
import { EGYPT_OFFICIAL_HOLIDAYS, holidayMatchKey, isPaidWeeklyOrOfficialRest, mergeEgyptHolidays } from "@/lib/egyptHolidays";

describe("egypt official holidays", () => {
  it("merges bundled holidays without duplicating existing names/dates", () => {
    const first = mergeEgyptHolidays([]);
    expect(first.added).toBe(EGYPT_OFFICIAL_HOLIDAYS.length);
    const second = mergeEgyptHolidays(first.next);
    expect(second.added).toBe(0);
    expect(second.next).toHaveLength(first.next.length);
  });

  it("keeps custom holidays when downloading official ones", () => {
    const custom = {
      id: "h-custom",
      name: "عطلة الشركة",
      kind: "custom" as const,
      startDate: "2026-12-31",
      endDate: "2026-12-31",
      salaryMultiplierIfWorked: 1,
      isWorkDay: false,
    };
    const merged = mergeEgyptHolidays([custom]);
    expect(merged.next.some((h) => holidayMatchKey(h) === holidayMatchKey(custom))).toBe(true);
    expect(merged.next.length).toBe(EGYPT_OFFICIAL_HOLIDAYS.length + 1);
  });

  it("treats Friday and official rest holidays as paid rest", () => {
    const holidays = [{ startDate: "2026-01-25", endDate: "2026-01-25", isWorkDay: false }];
    expect(isPaidWeeklyOrOfficialRest("2026-10-16", holidays)).toBe(true);
    expect(isPaidWeeklyOrOfficialRest("2026-01-25", holidays)).toBe(true);
    expect(isPaidWeeklyOrOfficialRest("2026-01-26", holidays)).toBe(false);
  });
});
