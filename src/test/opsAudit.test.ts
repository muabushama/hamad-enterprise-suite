import { beforeEach, describe, expect, it } from "vitest";
import { applyAdminLeaveEdit } from "@/lib/leavesStorage";
import { DEMO_SESSION_KEY } from "@/lib/demoAuth";
import { loadOpsAudit, logOps, resolveOpsActor } from "@/lib/opsAudit";

describe("ops audit", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("records the user and the leave duration change", () => {
    const prev = {
      id: "LV-9",
      employeeId: "EMP-1",
      employeeName: "موظف",
      type: "إجازة",
      from: "2026-10-01",
      to: "2026-10-03",
      days: 3,
      status: "pending" as const,
    };
    const next = applyAdminLeaveEdit(prev, { days: 1, to: "2026-10-01" }, "خالد HR");
    logOps({
      module: "الإجازات",
      action: "تعديل",
      recordId: String(prev.id),
      by: "خالد HR",
      summary: next.adminNote || "تعديل مدة",
      before: prev,
      after: next,
    });
    const rows = loadOpsAudit();
    expect(rows[0]?.by).toBe("خالد HR");
    expect(rows[0]?.summary).toContain("من 3 أيام إلى 1 يوم");
    expect(next.requestedDays).toBe(3);
    expect(next.days).toBe(1);
  });

  it("fills the current session user when the caller sends a generic name", () => {
    sessionStorage.setItem(
      DEMO_SESSION_KEY,
      JSON.stringify({ email: "hr@example.com", mode: "hr", hrStaffName: "منى HR" }),
    );
    expect(resolveOpsActor("admin")).toBe("منى HR");
    logOps({ module: "السلف", action: "اعتماد", recordId: "ADV-1", summary: "اعتماد سلفة" });
    expect(loadOpsAudit()[0]?.by).toBe("منى HR");
  });
});
