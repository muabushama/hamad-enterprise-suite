import { describe, expect, it } from "vitest";
import {
  LEAVES_KEY,
  loadLeaves,
  newLeaveId,
  saveLeaves,
} from "@/lib/leavesStorage";
import {
  applyTombstonesToValue,
  ERP_SYNC_TOMBSTONE_KEY,
  mergeSyncValues,
} from "@/lib/cloudSyncMerge";
import { HR_RESET_PUSH_KEY } from "@/lib/systemDataBackup";

describe("leave request sync", () => {
  it("issues unique ids that do not collide with wiped numeric requests", () => {
    const first = newLeaveId();
    const second = newLeaveId();
    expect(first).toMatch(/^LV-/);
    expect(second).toMatch(/^LV-/);
    expect(first).not.toBe(second);
    expect(Number.isFinite(Number(first))).toBe(false);
  });

  it("starts empty instead of injecting demo leave requests", () => {
    localStorage.removeItem(LEAVES_KEY);
    expect(loadLeaves()).toEqual([]);
  });

  it("stamps saved requests and clears matching tombstones", () => {
    localStorage.setItem(
      ERP_SYNC_TOMBSTONE_KEY,
      JSON.stringify({ [LEAVES_KEY]: { "1": 1_790_000_000_000, "LV-keep": 1_790_000_000_000 } }),
    );
    saveLeaves([
      {
        id: "LV-keep",
        employeeId: "EMP-009",
        employeeName: "موظف",
        type: "إجازة",
        from: "2026-10-12",
        to: "2026-10-13",
        days: 2,
        status: "pending",
        reason: "ظرف عائلي",
      },
    ]);
    const stored = JSON.parse(localStorage.getItem(LEAVES_KEY) || "[]") as Array<{
      id: string;
      updatedAtMs?: number;
    }>;
    expect(stored[0].id).toBe("LV-keep");
    expect(Number(stored[0].updatedAtMs)).toBeGreaterThan(0);
    const tombs = JSON.parse(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY) || "{}") as Record<
      string,
      Record<string, number>
    >;
    expect(tombs[LEAVES_KEY]?.["LV-keep"]).toBeUndefined();
    expect(tombs[LEAVES_KEY]?.["1"]).toBeUndefined();
    localStorage.removeItem(LEAVES_KEY);
    localStorage.removeItem(ERP_SYNC_TOMBSTONE_KEY);
  });

  it("drops reused numeric ids killed by HR wipe unless the new request is newer", () => {
    const dead = { [LEAVES_KEY]: { "1": 2000, "2": 2000 } };
    const reused = applyTombstonesToValue(
      LEAVES_KEY,
      JSON.stringify([{ id: 1, employeeId: "EMP-009", type: "إجازة" }]),
      dead,
    );
    expect(JSON.parse(reused)).toEqual([]);
    const stamped = applyTombstonesToValue(
      LEAVES_KEY,
      JSON.stringify([{ id: 1, employeeId: "EMP-009", type: "إجازة", updatedAtMs: 5000 }]),
      dead,
    );
    expect(JSON.parse(stamped)[0].id).toBe(1);
    const unique = applyTombstonesToValue(
      LEAVES_KEY,
      JSON.stringify([{ id: "LV-abc", employeeId: "EMP-009", type: "إجازة" }]),
      dead,
    );
    expect(JSON.parse(unique)[0].id).toBe("LV-abc");
  });

  it("lets a cloud employee request appear on an empty admin list", () => {
    localStorage.removeItem(HR_RESET_PUSH_KEY);
    const cloud = JSON.stringify([
      {
        id: "LV-emp-1",
        employeeId: "EMP-009",
        employeeName: "موظف",
        type: "إجازة",
        from: "2026-10-12",
        to: "2026-10-12",
        days: 1,
        status: "pending",
        reason: "راحة",
      },
    ]);
    const merged = JSON.parse(mergeSyncValues("[]", cloud, LEAVES_KEY, {}, "left") || "[]") as Array<{
      id: string;
    }>;
    expect(merged.some((row) => row.id === "LV-emp-1")).toBe(true);
    localStorage.setItem(HR_RESET_PUSH_KEY, "pending");
    expect(mergeSyncValues("[]", cloud, LEAVES_KEY, {}, "left")).toBe("[]");
    localStorage.removeItem(HR_RESET_PUSH_KEY);
  });
});
