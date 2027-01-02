import { describe, expect, it } from "vitest";
import {
  applyRemoteSyncRows,
  collectLocalPushRows,
  holdPayrollSheetSync,
  installStorageCloudBridge,
  isLocalSyncKeyPinned,
  isPayrollSheetSyncHeld,
  nextRealtimeBackoffMs,
  pinLocalSyncKey,
  queueCloudPush,
  releasePayrollSheetSync,
  withApplyingRemote,
} from "@/lib/cloudSync";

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

  it("queues employee writes even while a cloud pull is applying", () => {
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
    const value = JSON.stringify([{ id: "EMP-099", name: "موظف جديد" }]);
    withApplyingRemote(() => {
      queueCloudPush("erp_employees_v1", value);
    });
    const outbox = JSON.parse(localStorage.getItem("erp_cloud_sync_outbox_v1") || "{}") as Record<
      string,
      { kind?: string; value?: string }
    >;
    expect(outbox["erp_employees_v1"]?.kind).toBe("set");
    expect(outbox["erp_employees_v1"]?.value).toBe(value);
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
  });

  it("keeps a local employee setItem in the outbox during a remote apply", () => {
    installStorageCloudBridge();
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
    const value = JSON.stringify([{ id: "EMP-100", name: "إضافة أثناء السحب" }]);
    withApplyingRemote(() => {
      localStorage.setItem("erp_employees_v1", value);
    });
    const outbox = JSON.parse(localStorage.getItem("erp_cloud_sync_outbox_v1") || "{}") as Record<
      string,
      { kind?: string }
    >;
    expect(outbox["erp_employees_v1"]?.kind).toBe("set");
    expect(JSON.parse(localStorage.getItem("erp_employees_v1") || "[]").some((row: { id: string }) => row.id === "EMP-100")).toBe(true);
    localStorage.removeItem("erp_employees_v1");
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
  });

  it("applies a newer committed cloud employee list even while a local pin is active", () => {
    installStorageCloudBridge();
    localStorage.setItem(
      "erp_employees_v1",
      JSON.stringify([{ id: "EMP-018", name: "موظف 18", salary: "9500", salaryCode: "EMP-018", status: "active" }]),
    );
    pinLocalSyncKey("erp_employees_v1");
    expect(isLocalSyncKeyPinned("erp_employees_v1")).toBe(true);
    applyRemoteSyncRows([
      {
        storage_key: "erp_employees_v1",
        value: JSON.stringify([{ id: "EMP-018", name: "موظف 18", salary: "8000", salaryCode: "EMP-018", status: "active" }]),
        updated_at_ms: Date.now() + 60_000,
      },
    ]);
    expect(JSON.parse(localStorage.getItem("erp_employees_v1") || "[]").find((row: { id: string }) => row.id === "EMP-018")?.salary).toBe("8000");
    localStorage.removeItem("erp_employees_v1");
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
  });

  it("merges a newer cloud employee into a stale local list when not pinned", () => {
    pinLocalSyncKey("erp_employees_v1", 0);
    expect(isLocalSyncKeyPinned("erp_employees_v1")).toBe(false);
    installStorageCloudBridge();
    localStorage.setItem(
      "erp_employees_v1",
      JSON.stringify([{ id: "EMP-001", name: "قديم", salary: "1000", status: "active" }]),
    );
    applyRemoteSyncRows([
      {
        storage_key: "erp_employees_v1",
        value: JSON.stringify([
          { id: "EMP-001", name: "قديم", salary: "1000", status: "active" },
          { id: "EMP-200", name: "موظف جديد", salary: "5000", status: "active" },
        ]),
        updated_at_ms: Date.now() + 60_000,
      },
    ]);
    const ids = (JSON.parse(localStorage.getItem("erp_employees_v1") || "[]") as Array<{ id: string }>).map((row) => row.id);
    expect(ids).toContain("EMP-200");
    localStorage.removeItem("erp_employees_v1");
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
  });

  it("does not upload catalog data that is not in the outbox", () => {
    localStorage.setItem(
      "erp_product_catalog_v1",
      JSON.stringify([{ id: "CAT-LOCAL", nameAr: "منتج محلي" }]),
    );
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
    localStorage.removeItem("erp_cloud_sync_meta_v1");
    expect(collectLocalPushRows().some((row) => row.key === "erp_product_catalog_v1")).toBe(false);
    localStorage.removeItem("erp_product_catalog_v1");
  });

  it("does not queue a local employees push when sync meta is missing", () => {
    localStorage.setItem(
      "erp_employees_v1",
      JSON.stringify([{ id: "EMP-018", name: "موظف 18", salary: "8000", status: "active" }]),
    );
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
    localStorage.removeItem("erp_cloud_sync_meta_v1");
    expect(collectLocalPushRows().some((row) => row.key === "erp_employees_v1")).toBe(false);
    localStorage.setItem("erp_cloud_sync_meta_v1", JSON.stringify({ erp_employees_v1: 1_700_000_000_000 }));
    expect(collectLocalPushRows().some((row) => row.key === "erp_employees_v1")).toBe(false);
    localStorage.setItem(
      "erp_cloud_sync_outbox_v1",
      JSON.stringify({
        erp_employees_v1: {
          kind: "set",
          value: JSON.stringify([{ id: "EMP-018", name: "موظف 18", salary: "8000", status: "active" }]),
          updated_at_ms: 1_700_000_000_000,
        },
      }),
    );
    expect(collectLocalPushRows().find((row) => row.key === "erp_employees_v1")?.updated_at_ms).toBe(1_700_000_000_000);
    localStorage.removeItem("erp_employees_v1");
    localStorage.removeItem("erp_cloud_sync_meta_v1");
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
  });

  it("keeps an incoming app punch while local attendance is pinned", () => {
    installStorageCloudBridge();
    localStorage.setItem(
      "erp_attendance_v2",
      JSON.stringify([
        {
          id: "ATT-old",
          employeeId: "EMP-AH",
          name: "عبدالحميد تست",
          checkIn: "13:00",
          checkOut: "23:00",
          date: "2026-10-18",
          status: "active",
        },
      ]),
    );
    pinLocalSyncKey("erp_attendance_v2", 20_000);
    applyRemoteSyncRows([
      {
        storage_key: "erp_attendance_v2",
        value: JSON.stringify([
          {
            id: "ATT-old",
            employeeId: "EMP-AH",
            name: "عبدالحميد تست",
            checkIn: "13:00",
            checkOut: "23:00",
            date: "2026-10-18",
            status: "active",
          },
          {
            id: "ATT-new",
            employeeId: "EMP-AH",
            name: "عبدالحميد تست",
            checkIn: "02:10:05",
            checkOut: "-",
            date: "2026-10-19",
            status: "pending",
          },
        ]),
        updated_at_ms: Date.now(),
      },
    ]);
    const rows = JSON.parse(localStorage.getItem("erp_attendance_v2") || "[]") as Array<{ id: string }>;
    expect(rows.some((row) => row.id === "ATT-new")).toBe(true);
    localStorage.removeItem("erp_attendance_v2");
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
  });
});
