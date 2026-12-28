import { beforeEach, describe, expect, it } from "vitest";
import {
  compactAttendanceValue,
  compactStorageValue,
  recallAttendanceFull,
  resetAttendanceMemoryForTests,
} from "@/lib/localStorageQuota";
import { diffRemovedItemIds, prepareStoredArrayValue } from "@/lib/cloudSyncMerge";
import { loadAttendance, saveAttendance } from "@/lib/attendanceStorage";

const KEY = "erp_attendance_v2";

function isoOffset(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function row(id: string, daysAgo: number, extra?: Record<string, unknown>) {
  return {
    id,
    employeeId: "EMP-001",
    name: "أحمد",
    department: "مبيعات",
    checkIn: "08:00",
    checkOut: extra?.checkOut ?? "17:00",
    status: "active",
    date: isoOffset(daysAgo),
    updatedAtMs: Date.now() - daysAgo * 86_400_000,
    ...extra,
  };
}

describe("attendance local 90-day window", () => {
  beforeEach(() => {
    localStorage.clear();
    resetAttendanceMemoryForTests();
  });

  it("drops closed punches older than 90 days and keeps recent plus open sessions", () => {
    const rows = [row("old", 120), row("open", 200, { checkOut: "-" }), row("new", 3)];
    const compacted = JSON.parse(compactAttendanceValue(JSON.stringify(rows))) as Array<{ id: string }>;
    expect(compacted.map((r) => r.id).sort()).toEqual(["new", "open"]);
  });

  it("does not tombstone punches dropped only because they left the local window", () => {
    const previous = JSON.stringify([row("old", 120), row("new", 2)]);
    const next = compactAttendanceValue(previous);
    const tombs = diffRemovedItemIds(KEY, previous, next, Date.now());
    expect(tombs[KEY] || {}).toEqual({});
  });

  it("still tombstones a recent punch that was actually deleted", () => {
    const previous = JSON.stringify([row("keep", 2), row("gone", 1)]);
    const next = JSON.stringify([row("keep", 2)]);
    const tombs = diffRemovedItemIds(KEY, previous, next, 50);
    expect(tombs[KEY]?.gone).toBe(50);
  });

  it("keeps full history in memory after compacting localStorage", () => {
    const full = JSON.stringify([row("old", 120), row("new", 2)]);
    const stored = compactStorageValue(KEY, full);
    localStorage.setItem(KEY, stored);
    expect(JSON.parse(stored)).toHaveLength(1);
    expect(JSON.parse(recallAttendanceFull() || "[]")).toHaveLength(2);
    const loaded = loadAttendance();
    expect(loaded.map((r) => String(r.id)).sort()).toEqual(["new", "old"]);
  });

  it("prepareStoredArrayValue does not mark window compaction as deletes", () => {
    const previous = JSON.stringify([row("old", 150), row("new", 1)]);
    const prepared = prepareStoredArrayValue(KEY, previous, compactAttendanceValue(previous), {});
    expect(prepared.tombstonesChanged).toBe(false);
  });

  it("saveAttendance keeps today's punch on device even if older rows compact away", () => {
    saveAttendance([row("old", 140), row("today", 0)]);
    const disk = JSON.parse(localStorage.getItem(KEY) || "[]") as Array<{ id: string }>;
    expect(disk.some((r) => r.id === "today")).toBe(true);
    expect(loadAttendance().some((r) => String(r.id) === "old")).toBe(true);
  });
});
