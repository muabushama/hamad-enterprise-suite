import { beforeEach, describe, expect, it } from "vitest";
import { loadShifts, nextShiftId, saveShifts, upsertShift } from "@/lib/shiftsStorage";

describe("shifts storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("adds a new shift without overwriting the existing list", () => {
    saveShifts([
      { id: "SH-1", name: "صباحي", startTime: "08:00", endTime: "19:00" },
    ]);
    const id = nextShiftId(loadShifts());
    expect(id).not.toBe("SH-1");
    expect(
      upsertShift({
        id,
        name: "شيفت جديد",
        startTime: "10:00",
        endTime: "18:00",
        split: true,
        startTime2: "20:00",
        endTime2: "23:00",
      }),
    ).toBe(true);

    const rows = loadShifts();
    expect(rows).toHaveLength(2);
    expect(rows.some((s) => s.id === "SH-1")).toBe(true);
    const added = rows.find((s) => s.id === id);
    expect(added?.name).toBe("شيفت جديد");
    expect(added?.split).toBe(true);
    expect(added?.startTime2).toBe("20:00");
  });
});
