/// <reference types="node" />
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { rebaseCommittedValue } from "@/lib/kvCas";
import { ERP_SYNC_TOMBSTONE_KEY, type TombstoneMap } from "@/lib/cloudSyncMerge";
import {
  asAuthenticatedAdmin,
  asPostgres,
  startIsolatedErpPostgres,
  type IsolatedErpPostgres,
} from "./isolatedErpPostgres";

const INVOICES = "erp_sales_invoice_rows_v1";

type CasBody = {
  ok?: boolean;
  committed?: Array<{ storage_key: string; value: string; updated_at_ms: number; revision: number }>;
  conflicts?: Array<{ storage_key: string; value: string; updated_at_ms: number; revision: number }>;
};

async function casOnce(client: Client, workspace: string, rows: Array<{ storage_key: string; value: string; expected_revision: number; updated_at_ms: number }>) {
  const result = await client.query("SELECT public.erp_kv_cas($1, $2::jsonb) AS body", [
    workspace,
    JSON.stringify(rows),
  ]);
  return result.rows[0].body as CasBody;
}

async function casWithRebase(
  client: Client,
  workspace: string,
  localByKey: Map<string, string>,
  revisions: Map<string, number>,
  tombs: TombstoneMap,
) {
  let pending = [...localByKey.entries()].map(([storage_key, value]) => ({
    storage_key,
    value,
    expected_revision: revisions.get(storage_key) ?? 0,
    updated_at_ms: Date.now(),
  }));
  pending.sort((a, b) => {
    if (a.storage_key === ERP_SYNC_TOMBSTONE_KEY) return -1;
    if (b.storage_key === ERP_SYNC_TOMBSTONE_KEY) return 1;
    return a.storage_key.localeCompare(b.storage_key);
  });
  for (let attempt = 0; attempt < 8 && pending.length; attempt += 1) {
    const body = await casOnce(client, workspace, pending);
    const next: typeof pending = [];
    for (const row of body.committed || []) {
      revisions.set(row.storage_key, row.revision);
      localByKey.set(row.storage_key, row.value);
    }
    for (const conflict of body.conflicts || []) {
      const local = localByKey.get(conflict.storage_key) || "[]";
      revisions.set(conflict.storage_key, conflict.revision);
      const rebased = rebaseCommittedValue(conflict.storage_key, conflict.value, local, tombs);
      localByKey.set(conflict.storage_key, rebased);
      if (rebased === conflict.value) continue;
      next.push({
        storage_key: conflict.storage_key,
        value: rebased,
        expected_revision: conflict.revision,
        updated_at_ms: Date.now(),
      });
    }
    pending = next;
  }
  if (pending.length) throw new Error(`cas did not converge for ${pending.map((row) => row.storage_key).join(",")}`);
}

async function seedKv(
  client: Client,
  workspace: string,
  key: string,
  value: unknown,
  revision = 1,
) {
  await asPostgres(client);
  await client.query(
    `INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms, updated_at, revision)
     VALUES ($1, $2, $3, $4, now(), $5)
     ON CONFLICT (workspace_id, storage_key) DO UPDATE
     SET value = EXCLUDED.value, updated_at_ms = EXCLUDED.updated_at_ms, updated_at = now(), revision = EXCLUDED.revision`,
    [workspace, key, typeof value === "string" ? value : JSON.stringify(value), Date.now(), revision],
  );
}

async function readKv(client: Client, workspace: string, key: string) {
  const result = await client.query(
    "SELECT value, revision FROM public.erp_sync_kv WHERE workspace_id = $1 AND storage_key = $2",
    [workspace, key],
  );
  return result.rows[0] as { value: string; revision: number } | undefined;
}

describe("isolated KV CAS + last-unit checkout", () => {
  let db: IsolatedErpPostgres;
  let admin: Client;

  beforeAll(async () => {
    db = await startIsolatedErpPostgres();
    admin = await db.connect();
  }, 180_000);

  afterAll(async () => {
    await admin?.end().catch(() => undefined);
    await db?.stop();
  }, 30_000);

  it("keeps concurrent creates from two devices under the same key", async () => {
    const workspace = `cas-create-${Date.now()}`;
    await seedKv(admin, workspace, INVOICES, [], 1);

    const a = await db.connect();
    const b = await db.connect();
    try {
      await asAuthenticatedAdmin(a, workspace);
      await asAuthenticatedAdmin(b, workspace);
      await expect(
        a.query(
          `INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms)
           VALUES ($1, $2, $3, $4)`,
          [workspace, INVOICES, JSON.stringify([{ id: "LEGACY" }]), Date.now()],
        ),
      ).rejects.toThrow();

      const localA = new Map([[INVOICES, JSON.stringify([{ id: "REC-A", name: "Device A", updatedAtMs: 20 }])]]);
      const localB = new Map([[INVOICES, JSON.stringify([{ id: "REC-B", name: "Device B", updatedAtMs: 21 }])]]);
      const revA = new Map([[INVOICES, 1]]);
      const revB = new Map([[INVOICES, 1]]);
      await Promise.all([
        casWithRebase(a, workspace, localA, revA, {}),
        casWithRebase(b, workspace, localB, revB, {}),
      ]);
    } finally {
      await a.end();
      await b.end();
    }

    await asPostgres(admin);
    const stored = JSON.parse((await readKv(admin, workspace, INVOICES))?.value || "[]") as Array<{ id: string }>;
    expect(stored.map((row) => row.id).sort()).toEqual(["REC-A", "REC-B"]);
  }, 60_000);

  it("keeps a deletion on one device and an edit of a different record on the other", async () => {
    const workspace = `cas-delete-${Date.now()}`;
    const seed = [
      { id: "REC-A", name: "Keep or delete", updatedAtMs: 10 },
      { id: "REC-B", name: "Original", updatedAtMs: 10 },
    ];
    await seedKv(admin, workspace, INVOICES, seed, 1);
    await seedKv(admin, workspace, ERP_SYNC_TOMBSTONE_KEY, {}, 1);

    const a = await db.connect();
    const b = await db.connect();
    try {
      await asAuthenticatedAdmin(a, workspace);
      await asAuthenticatedAdmin(b, workspace);
      const tombsA: TombstoneMap = { [INVOICES]: { "REC-A": 40 } };
      const localA = new Map([
        [ERP_SYNC_TOMBSTONE_KEY, JSON.stringify(tombsA)],
        [INVOICES, JSON.stringify([{ id: "REC-B", name: "Original", updatedAtMs: 10 }])],
      ]);
      const localB = new Map([
        [
          INVOICES,
          JSON.stringify([
            { id: "REC-A", name: "Keep or delete", updatedAtMs: 10 },
            { id: "REC-B", name: "Edited", updatedAtMs: 50 },
          ]),
        ],
      ]);
      const revA = new Map([
        [INVOICES, 1],
        [ERP_SYNC_TOMBSTONE_KEY, 1],
      ]);
      const revB = new Map([[INVOICES, 1]]);
      await Promise.all([
        casWithRebase(a, workspace, localA, revA, tombsA),
        casWithRebase(b, workspace, localB, revB, {}),
      ]);
    } finally {
      await a.end();
      await b.end();
    }

    await asPostgres(admin);
    const stored = JSON.parse((await readKv(admin, workspace, INVOICES))?.value || "[]") as Array<{
      id: string;
      name: string;
    }>;
    expect(stored.map((row) => row.id)).toEqual(["REC-B"]);
    expect(stored[0]?.name).toBe("Edited");
  }, 60_000);

  it("lets exactly one authenticated POS checkout take the last unit", async () => {
    const workspace = `cas-pos-${Date.now()}`;
    const sku = "LAST-1";
    await seedKv(admin, workspace, "erp_product_catalog_v1", [
      { id: sku, sku, warehouseSku: sku, nameAr: "آخر قطعة", openingQty: 1 },
    ]);
    await seedKv(admin, workspace, "erp_inventory_v1", [
      { id: sku, productCode: sku, qty: 1, updatedAtMs: 1 },
    ]);
    await seedKv(admin, workspace, "erp_stock_movements_v1", []);
    await seedKv(admin, workspace, "erp_sales_invoice_rows_v1", []);
    await seedKv(admin, workspace, "erp_pos_invoice_rows_v1", []);
    await seedKv(admin, workspace, "erp_journal_entries_v3", []);
    await seedKv(admin, workspace, "erp_treasury_transactions_v1", []);
    await asPostgres(admin);
    await admin.query(
      `INSERT INTO public.erp_stock_balances (workspace_id, sku, qty, side_a, side_b)
       VALUES ($1, $2, 1, 0, 0)
       ON CONFLICT (workspace_id, sku) DO UPDATE SET qty = 1`,
      [workspace, sku],
    );

    const payload = (invoiceId: string) => ({
      invoice: {
        id: invoiceId,
        customerId: "C-LAST",
        customer: "Buyer",
        type: "قطاعي",
        amount: "10",
        date: "2027-01-02",
        status: "paid",
        confirmed: true,
        channel: "pos",
      },
      items: [
        {
          sku,
          productId: sku,
          name: "آخر قطعة",
          qty: 1,
          unit: "قطعة",
          piecesPerUnit: 1,
        },
      ],
      customer: { id: "C-LAST", name: "Buyer" },
      journals: [{ id: `JE-${invoiceId}`, date: "2027-01-02", lines: [], updatedAtMs: Date.now() }],
      treasury: { id: `TR-${invoiceId}`, amount: 10, updatedAtMs: Date.now() },
    });

    const a = await db.connect();
    const b = await db.connect();
    try {
      await asAuthenticatedAdmin(a, workspace);
      await asAuthenticatedAdmin(b, workspace);
      const results = await Promise.allSettled([
        a.query("SELECT public.erp_pos_checkout($1::text, $2::text, $3::jsonb) AS body", [
          workspace,
          "idem-A",
          JSON.stringify(payload("POS-LAST-A")),
        ]),
        b.query("SELECT public.erp_pos_checkout($1::text, $2::text, $3::jsonb) AS body", [
          workspace,
          "idem-B",
          JSON.stringify(payload("POS-LAST-B")),
        ]),
      ]);
      const ok = results.filter((row) => row.status === "fulfilled");
      const fail = results.filter((row) => row.status === "rejected");
      expect(ok).toHaveLength(1);
      expect(fail).toHaveLength(1);
      const failMessage = String((fail[0] as PromiseRejectedResult).reason?.message || "");
      expect(failMessage).toMatch(/INSUFFICIENT_STOCK/);
    } finally {
      await a.end();
      await b.end();
    }

    await asPostgres(admin);
    const balance = await admin.query(
      "SELECT qty FROM public.erp_stock_balances WHERE workspace_id = $1 AND sku = $2",
      [workspace, sku],
    );
    expect(Number(balance.rows[0]?.qty)).toBe(0);
    const invoices = JSON.parse((await readKv(admin, workspace, "erp_pos_invoice_rows_v1"))?.value || "[]") as Array<{
      id: string;
    }>;
    expect(invoices).toHaveLength(1);
  }, 60_000);
});
