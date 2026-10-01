import { describe, expect, it } from "vitest";
import { holdPayrollSheetSync, isPayrollSheetSyncHeld, nextRealtimeBackoffMs, releasePayrollSheetSync } from "@/lib/cloudSync";

describe("payroll sheet sync hold", () => {
  it("does not release until the matching operation finishes", () => {
    expect(isPayrollSheetSyncHeld()).toBe(false);
    holdPayrollSheetSync();
    holdPayrollSheetSync();
    expect(isPayrollSheetSyncHeld()).toBe(true);
    releasePayrollSheetSync(false);
    expect(isPayrollSheetSyncHeld()).toBe(true);
    releasePayrollSheetSync(false);
    expect(isPayrollSheetSyncHeld()).toBe(false);
  });

  it("backs off realtime reconnects instead of looping immediately", () => {
    expect(nextRealtimeBackoffMs(0)).toBe(1500);
    expect(nextRealtimeBackoffMs(1)).toBe(3000);
    expect(nextRealtimeBackoffMs(8)).toBe(30000);
  });
});
