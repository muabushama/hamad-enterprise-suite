import { describe, expect, it } from "vitest";
import {
  bumpPayrollRowVersion,
  isIncomingPayrollRowStale,
  payrollRowVersion,
  stampRowsAuthoritative,
} from "@/lib/payrollRowVersion";

describe("payroll row version", () => {
  it("rejects a lower incoming version", () => {
    expect(
      isIncomingPayrollRowStale(
        { id: "EMP-001", rowVersion: 16, updatedAtMs: 2000 },
        { id: "EMP-001", rowVersion: 15, updatedAtMs: 9000 },
      ),
    ).toBe(true);
  });

  it("accepts a newer incoming version", () => {
    expect(
      isIncomingPayrollRowStale(
        { id: "EMP-001", rowVersion: 16, updatedAtMs: 2000 },
        { id: "EMP-001", rowVersion: 17, updatedAtMs: 1000 },
      ),
    ).toBe(false);
  });

  it("bumps version and stamps source", () => {
    const next = bumpPayrollRowVersion({ id: "EMP-001", rowVersion: 3 }, "google_sheet", "hr");
    expect(payrollRowVersion(next)).toBe(4);
    expect(next.source).toBe("google_sheet");
    expect(next.updatedBy).toBe("hr");
  });

  it("xlsx replace raises version above the previous row", () => {
    const stamped = stampRowsAuthoritative(
      [{ id: "EMP-001", rowVersion: 4 }],
      [{ id: "EMP-001", rowVersion: 1 }],
      "xlsx",
      "tester",
    );
    expect(stamped[0].rowVersion).toBe(5);
    expect(stamped[0].source).toBe("xlsx");
  });
});
