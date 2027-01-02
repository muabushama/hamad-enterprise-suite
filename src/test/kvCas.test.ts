import { beforeEach, describe, expect, it } from "vitest";
import { rebaseCommittedValue } from "@/lib/kvCas";
import { ERP_SYNC_TOMBSTONE_KEY } from "@/lib/cloudSyncMerge";

const INVOICES = "erp_sales_invoice_rows_v1";
const INVENTORY = "erp_inventory_v1";

describe("CAS conflict rebase", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps concurrent creates under the same key", () => {
    const server = JSON.stringify([{ id: "REC-A", name: "A", updatedAtMs: 10 }]);
    const local = JSON.stringify([{ id: "REC-B", name: "B", updatedAtMs: 11 }]);
    const merged = JSON.parse(rebaseCommittedValue(INVOICES, server, local, {})) as Array<{ id: string }>;
    expect(merged.map((row) => row.id).sort()).toEqual(["REC-A", "REC-B"]);
  });

  it("keeps a deletion and an edit of a different record", () => {
    const server = JSON.stringify([
      { id: "REC-A", name: "A", updatedAtMs: 10 },
      { id: "REC-B", name: "B-edit", updatedAtMs: 20 },
    ]);
    const local = JSON.stringify([{ id: "REC-B", name: "B", updatedAtMs: 10 }]);
    const tombs = { [INVOICES]: { "REC-A": 30 } };
    const merged = JSON.parse(rebaseCommittedValue(INVOICES, server, local, tombs)) as Array<{ id: string; name: string }>;
    expect(merged).toEqual([{ id: "REC-B", name: "B-edit", updatedAtMs: 20 }]);
  });

  it("does not let a stale inventory snapshot clobber checkout qty", () => {
    const server = JSON.stringify([{ id: "LAST-1", productCode: "LAST-1", qty: 0, updatedAtMs: 50 }]);
    const local = JSON.stringify([
      { id: "LAST-1", productCode: "LAST-1", qty: 1, updatedAtMs: 10 },
      { id: "OTHER-1", productCode: "OTHER-1", qty: 4, updatedAtMs: 40 },
    ]);
    const merged = JSON.parse(
      rebaseCommittedValue(INVENTORY, server, local, {}),
    ) as Array<{ id: string; qty: number }>;
    expect(merged.find((row) => row.id === "LAST-1")?.qty).toBe(0);
    expect(merged.find((row) => row.id === "OTHER-1")?.qty).toBe(4);
  });

  it("rejects an accidental empty wipe but honors tombstoned empty and wipe sentinel", () => {
    const server = JSON.stringify([{ id: "REC-A", name: "A", updatedAtMs: 10 }]);
    expect(JSON.parse(rebaseCommittedValue(INVOICES, server, "[]", {}))).toEqual([
      { id: "REC-A", name: "A", updatedAtMs: 10 },
    ]);
    expect(
      JSON.parse(rebaseCommittedValue(INVOICES, server, "[]", { [INVOICES]: { "REC-A": 1 } })),
    ).toEqual([]);
    expect(rebaseCommittedValue(INVOICES, server, JSON.stringify({ _wiped: true }), {})).toBe(
      JSON.stringify({ _wiped: true }),
    );
  });

  it("unions tombstone maps from both devices", () => {
    const server = JSON.stringify({ [INVOICES]: { "REC-A": 1 } });
    const local = JSON.stringify({ [INVOICES]: { "REC-B": 2 } });
    const merged = JSON.parse(rebaseCommittedValue(ERP_SYNC_TOMBSTONE_KEY, server, local, {}));
    expect(merged[INVOICES]["REC-A"]).toBe(1);
    expect(merged[INVOICES]["REC-B"]).toBe(2);
  });
});
