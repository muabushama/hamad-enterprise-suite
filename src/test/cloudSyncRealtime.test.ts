import { describe, expect, it } from "vitest";
import {
  buildCloudPullSpec,
  erpSyncRealtimeChannelName,
  nextRealtimeBackoffMs,
  queueCloudPush,
} from "@/lib/cloudSync";
import { refreshPosLiveQtyFromStorage } from "@/lib/posLiveStock";

describe("realtime sync pull targeting", () => {
  it("uses last_seen for incremental workspace reads and ignores it for a full pull", () => {
    expect(buildCloudPullSpec(true, undefined, 1_700_000_000_000)).toEqual({
      mode: "since",
      since: 1_700_000_000_000,
    });
    expect(buildCloudPullSpec(false, undefined, 1_700_000_000_000)).toEqual({ mode: "full" });
    expect(buildCloudPullSpec(true, undefined, 0)).toEqual({ mode: "full" });
  });

  it("fetches only requested keys instead of the whole ERP workspace", () => {
    expect(buildCloudPullSpec(true, ["erp_stock_movements_v1", "erp_inventory_v1", "erp_stock_movements_v1"], 9)).toEqual({
      mode: "keys",
      keys: ["erp_stock_movements_v1", "erp_inventory_v1"],
    });
  });

  it("keeps a stable workspace-specific realtime channel name", () => {
    expect(erpSyncRealtimeChannelName("eltemna-group")).toBe("erp-sync-eltemna-group");
    expect(erpSyncRealtimeChannelName("eltemna-group")).toBe(erpSyncRealtimeChannelName("eltemna-group"));
  });

  it("backs off reconnects without disabling postgres changes", () => {
    expect(nextRealtimeBackoffMs(0)).toBe(1500);
    expect(nextRealtimeBackoffMs(1)).toBe(3000);
    expect(nextRealtimeBackoffMs(8)).toBe(30000);
  });

  it("does not queue ordinary POS cart holds for cloud write", () => {
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
    queueCloudPush(
      "erp_sales_stock_holds_v1",
      JSON.stringify([
        {
          id: "H-1",
          sessionId: "HOLD-abc",
          lineId: "L1",
          sku: "SKU-1",
          productName: "صنف",
          qty: 1,
          createdAt: "2026-01-01",
        },
      ]),
    );
    const outbox = JSON.parse(localStorage.getItem("erp_cloud_sync_outbox_v1") || "{}") as Record<string, unknown>;
    expect(outbox["erp_sales_stock_holds_v1"]).toBeUndefined();
    localStorage.removeItem("erp_cloud_sync_outbox_v1");
  });

  it("refreshes only the requested live qty keys", () => {
    const map = { "SKU-KEEP": 9, "SKU-HIT": 4 };
    const next = refreshPosLiveQtyFromStorage(map, [{ sku: "SKU-KEEP" }]);
    expect(next["SKU-KEEP"]).toBeDefined();
    expect(next["SKU-HIT"]).toBe(4);
  });
});
