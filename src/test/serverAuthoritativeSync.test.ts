import { beforeEach, describe, expect, it } from "vitest";
import {
  applyRemoteSyncRows,
  collectLocalPushRows,
  getCloudSyncMetrics,
  installStorageCloudBridge,
  pinLocalSyncKey,
  writeLocalWithoutCloudPush,
} from "@/lib/cloudSync";
import { AUTHORITY_EPOCH, AUTHORITY_EPOCH_KEY, clearCommittedCache, peekCommitted } from "@/lib/erpCommittedCache";
import { durableSet, restoreDurableBackup } from "@/lib/durableLocalBackup";

const CATALOG = "erp_product_catalog_v1";
const INVOICES = "erp_sales_invoice_rows_v1";
const LAST_SEEN = "erp_cloud_sync_last_seen_v1";

function catalog(id: string, name: string) {
  return { id, nameAr: name, supplierCodes: [], barcodes: [], unitPiece: "قطعة", saleMode: "final", showInSales: true };
}

beforeEach(() => {
  clearCommittedCache();
  localStorage.clear();
});

describe("server-authoritative cloud apply", () => {
  it("replaces older local snapshots even when local meta is newer", () => {
    localStorage.setItem("erp_cloud_sync_meta_v1", JSON.stringify({ [CATALOG]: Date.now() + 86_400_000 }));
    localStorage.setItem(CATALOG, JSON.stringify([catalog("CAT-OLD", "قديم")]));
    applyRemoteSyncRows([
      {
        storage_key: CATALOG,
        value: JSON.stringify([catalog("CAT-NEW", "من السحابة")]),
        updated_at_ms: Date.now(),
      },
    ]);
    const rows = JSON.parse(localStorage.getItem(CATALOG) || "[]") as Array<{ id: string }>;
    expect(rows.map((row) => row.id)).toEqual(["CAT-NEW"]);
    expect(peekCommitted(CATALOG)).toContain("CAT-NEW");
  });

  it("does not drop a pending outbox mutation older remotes have not confirmed", () => {
    const pending = JSON.stringify([catalog("CAT-LOCAL", "لم يُرفع")]);
    localStorage.setItem(
      "erp_cloud_sync_outbox_v1",
      JSON.stringify({
        [CATALOG]: { kind: "set", value: pending, updated_at_ms: Date.now() },
      }),
    );
    localStorage.setItem(CATALOG, pending);
    applyRemoteSyncRows([
      {
        storage_key: CATALOG,
        value: JSON.stringify([catalog("CAT-CLOUD", "أقدم")]),
        updated_at_ms: Date.now() - 10_000,
      },
    ]);
    expect(JSON.parse(localStorage.getItem(CATALOG) || "[]").map((row: { id: string }) => row.id)).toEqual(["CAT-LOCAL"]);
    expect(JSON.parse(localStorage.getItem("erp_cloud_sync_outbox_v1") || "{}")[CATALOG].kind).toBe("set");
  });

  it("applies a successful empty remote list without requiring tombstones", () => {
    localStorage.setItem(INVOICES, JSON.stringify([{ id: "INV-010", customer: "قديم", amount: "10" }]));
    applyRemoteSyncRows([
      {
        storage_key: INVOICES,
        value: "[]",
        updated_at_ms: Date.now(),
      },
    ]);
    expect(JSON.parse(localStorage.getItem(INVOICES) || "[]")).toEqual([]);
  });

  it("does not resurrect a tombstoned id from local extras", () => {
    localStorage.setItem(INVOICES, JSON.stringify([{ id: "INV-GONE", customer: "محلي" }, { id: "INV-KEEP", customer: "باقي" }]));
    applyRemoteSyncRows([
      {
        storage_key: "erp_sync_tombstones_v1",
        value: JSON.stringify({ [INVOICES]: { "INV-GONE": Date.now() } }),
        updated_at_ms: Date.now(),
      },
      {
        storage_key: INVOICES,
        value: JSON.stringify([{ id: "INV-KEEP", customer: "باقي" }, { id: "INV-GONE", customer: "رجع" }]),
        updated_at_ms: Date.now(),
      },
    ]);
    const ids = (JSON.parse(localStorage.getItem(INVOICES) || "[]") as Array<{ id: string }>).map((row) => row.id);
    expect(ids).toEqual(["INV-KEEP"]);
  });

  it("collects only outbox keys for upload", () => {
    localStorage.setItem(CATALOG, JSON.stringify([catalog("CAT-DISK", "على الجهاز")]));
    expect(collectLocalPushRows().some((row) => row.key === CATALOG)).toBe(false);
    localStorage.setItem(
      "erp_cloud_sync_outbox_v1",
      JSON.stringify({
        [CATALOG]: {
          kind: "set",
          value: JSON.stringify([catalog("CAT-DISK", "على الجهاز")]),
          updated_at_ms: 1_700_000_000_000,
        },
      }),
    );
    expect(collectLocalPushRows().find((row) => row.key === CATALOG)?.updated_at_ms).toBe(1_700_000_000_000);
  });

  it("advances last_seen after applying remote that used to lose to localTs", () => {
    localStorage.setItem("erp_cloud_sync_meta_v1", JSON.stringify({ [CATALOG]: Date.now() + 50_000 }));
    localStorage.setItem(LAST_SEEN, "1");
    applyRemoteSyncRows([
      {
        storage_key: CATALOG,
        value: JSON.stringify([catalog("CAT-R", "سحابة")]),
        updated_at_ms: 2_000,
      },
    ]);
    expect(Number(localStorage.getItem(LAST_SEEN) || 0)).toBe(2_000);
  });

  it("lets a pin skip an echo but not a newer remote inside the pin window", () => {
    localStorage.setItem(CATALOG, JSON.stringify([catalog("CAT-1", "محلي")]));
    pinLocalSyncKey(CATALOG, 8_000);
    applyRemoteSyncRows([
      {
        storage_key: CATALOG,
        value: JSON.stringify([catalog("CAT-ECHO", "صدى")]),
        updated_at_ms: Date.now() - 50,
      },
    ]);
    expect(JSON.parse(localStorage.getItem(CATALOG) || "[]")[0].id).toBe("CAT-1");
    applyRemoteSyncRows([
      {
        storage_key: CATALOG,
        value: JSON.stringify([catalog("CAT-LIVE", "أحدث")]),
        updated_at_ms: Date.now() + 25,
      },
    ]);
    expect(JSON.parse(localStorage.getItem(CATALOG) || "[]")[0].id).toBe("CAT-LIVE");
  });

  it("writes restored durable keys without enqueueing the outbox", async () => {
    installStorageCloudBridge();
    writeLocalWithoutCloudPush(CATALOG, JSON.stringify([catalog("CAT-REST", "نسخة")]));
    expect(JSON.parse(localStorage.getItem("erp_cloud_sync_outbox_v1") || "{}")[CATALOG]).toBeUndefined();
    await durableSet(CATALOG, JSON.stringify([catalog("CAT-OLD", "قديم")]));
    await restoreDurableBackup({
      write: writeLocalWithoutCloudPush,
      skipKey: () => false,
    });
    expect(JSON.parse(localStorage.getItem("erp_cloud_sync_outbox_v1") || "{}")[CATALOG]).toBeUndefined();
  });

  it("does not restore business keys after the authority epoch is hydrated", async () => {
    localStorage.setItem(AUTHORITY_EPOCH_KEY, String(AUTHORITY_EPOCH));
    await durableSet(CATALOG, JSON.stringify([catalog("CAT-STALE", "نسخة قديمة")]));
    await restoreDurableBackup({
      write: writeLocalWithoutCloudPush,
      skipKey: (key) => Number(localStorage.getItem(AUTHORITY_EPOCH_KEY) || 0) >= AUTHORITY_EPOCH && key === CATALOG,
    });
    expect(localStorage.getItem(CATALOG)).toBeNull();
  });

  it("exposes DEV kv traffic counters", () => {
    const metrics = getCloudSyncMetrics();
    expect(metrics).toEqual(
      expect.objectContaining({
        calls: expect.any(Number),
        bytes: expect.any(Number),
        pulls: expect.any(Number),
        pushes: expect.any(Number),
      }),
    );
  });

  it("stores the authority epoch key locally without treating it as business data", () => {
    expect(AUTHORITY_EPOCH_KEY).toBe("erp_authority_epoch_v1");
  });
});
