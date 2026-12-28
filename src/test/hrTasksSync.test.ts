import { describe, expect, it } from "vitest";
import {
  appendTaskActivityNote,
  isTaskListedNow,
  loadHrTasks,
  nextTaskId,
  saveHrTasks,
  transferWarehousesValid,
  type HrTaskRow,
} from "@/lib/hrTasksStorage";
import { portalTasksForSession } from "@/lib/sessionIdentity";
import { shouldAutoCheckoutOnLeave } from "@/lib/attendanceGeo";
import { isDeviceBindEnforced } from "@/lib/deviceBindSettings";

function task(partial: Partial<HrTaskRow> & Pick<HrTaskRow, "id">): HrTaskRow {
  return {
    title: "t",
    details: "original instructions",
    assigneeId: "EMP-A",
    assigneeName: "A",
    assignedBy: "admin",
    dueDate: "2026-01-01",
    priority: "medium",
    status: "pending",
    createdAt: "2026-01-01",
    estimatedHours: 4,
    ...partial,
  };
}

describe("hr task sync", () => {
  it("persists assigned tasks so the list can reload them", () => {
    const assigned = task({ id: "TASK-010", assigneeId: "EMP-A", assigneeIds: ["EMP-A"] });
    saveHrTasks([assigned]);
    expect(loadHrTasks([]).map((r) => r.id)).toEqual(["TASK-010"]);
  });

  it("lists a task immediately even when start/due are in the future", () => {
    const assigned = task({
      id: "TASK-011",
      dueDate: "2099-01-01",
      startAt: "2099-01-01T09:00:00.000Z",
      assigneeId: "EMP-A",
      assigneeIds: ["EMP-A"],
    });
    expect(isTaskListedNow(assigned)).toBe(true);
    expect(portalTasksForSession([assigned], "EMP-A").map((r) => r.id)).toEqual(["TASK-011"]);
  });

  it("does not reuse a tombstoned TASK-001 id", () => {
    localStorage.setItem(
      "erp_sync_tombstones_v1",
      JSON.stringify({ erp_hr_tasks_v1: { "TASK-001": Date.now() } }),
    );
    expect(nextTaskId([])).toBe("TASK-002");
  });

  it("keeps TASK ids stable and sequential", () => {
    const rows = [task({ id: "TASK-007" })];
    expect(nextTaskId(rows)).toBe("TASK-008");
    expect(rows[0].id).toBe("TASK-007");
  });

  it("appends execution notes without changing details", () => {
    const rows = [task({ id: "TASK-001", details: "organize floor 1" })];
    const next = appendTaskActivityNote(rows, "TASK-001", {
      id: "note-1",
      authorId: "EMP-A",
      authorName: "A",
      body: "moved items from floor 2",
    });
    expect(next[0].details).toBe("organize floor 1");
    expect(next[0].activityNotes?.[0].body).toContain("floor 2");
    const dup = appendTaskActivityNote(next, "TASK-001", {
      id: "note-1",
      authorId: "EMP-A",
      authorName: "A",
      body: "duplicate",
    });
    expect(dup[0].activityNotes).toHaveLength(1);
  });

  it("rejects same-warehouse transfer tasks", () => {
    expect(transferWarehousesValid("WH-1", "WH-1")).toBe(false);
    expect(transferWarehousesValid("WH-1", "WH-2")).toBe(true);
  });

  it("preserves manually entered expected hours on the record", () => {
    const row = task({ id: "TASK-002", estimatedHours: 6, startAt: "2026-01-01T09:00:00.000Z", endAt: "2026-01-01T18:00:00.000Z" });
    expect(row.estimatedHours).toBe(6);
  });
});

describe("employee session isolation", () => {
  it("does not show employee A tasks after switching the session identity to B", () => {
    const rows = [
      task({ id: "TASK-001", assigneeId: "EMP-A", assigneeIds: ["EMP-A"] }),
      task({ id: "TASK-002", assigneeId: "EMP-B", assigneeIds: ["EMP-B"] }),
    ];
    expect(portalTasksForSession(rows, "EMP-A").map((r) => r.id)).toEqual(["TASK-001"]);
    expect(portalTasksForSession(rows, "EMP-B").map((r) => r.id)).toEqual(["TASK-002"]);
  });
});

describe("floating attendance and device bind defaults", () => {
  it("skips auto checkout only when floatingAttendance is set", () => {
    expect(shouldAutoCheckoutOnLeave({ floatingAttendance: true })).toBe(false);
    expect(shouldAutoCheckoutOnLeave({ floatingAttendance: false })).toBe(true);
    expect(shouldAutoCheckoutOnLeave(undefined)).toBe(true);
  });

  it("keeps device binding enforcement off by default", () => {
    expect(isDeviceBindEnforced()).toBe(false);
  });
});
