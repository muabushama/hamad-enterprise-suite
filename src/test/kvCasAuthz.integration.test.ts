/// <reference types="node" />
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import {
  asAnonymous,
  asAuthenticatedAdmin,
  asAuthenticatedEmployee,
  asJwtRole,
  asPostgres,
  startIsolatedErpPostgres,
  type IsolatedErpPostgres,
} from "./isolatedErpPostgres";

const SECRET = "SECRET-INV-999-do-not-leak";
const INVOICES = "erp_sales_invoice_rows_v1";
const ATTENDANCE = "erp_attendance_v2";
const INVENTORY = "erp_inventory_v1";

async function seedKv(client: Client, workspace: string, key: string, value: unknown, revision = 1) {
  await asPostgres(client);
  await client.query(
    `INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms, updated_at, revision)
     VALUES ($1, $2, $3, $4, now(), $5)
     ON CONFLICT (workspace_id, storage_key) DO UPDATE
     SET value = EXCLUDED.value, updated_at_ms = EXCLUDED.updated_at_ms, updated_at = now(), revision = EXCLUDED.revision`,
    [workspace, key, typeof value === "string" ? value : JSON.stringify(value), Date.now(), revision],
  );
}

async function cas(client: Client, workspace: string, key: string, value: unknown, expected = 1) {
  return client.query("SELECT public.erp_kv_cas($1, $2::jsonb) AS body", [
    workspace,
    JSON.stringify([
      {
        storage_key: key,
        value: typeof value === "string" ? value : JSON.stringify(value),
        expected_revision: expected,
        updated_at_ms: Date.now(),
      },
    ]),
  ]);
}

function pgMessage(error: unknown) {
  const err = error as Error & { message?: string; detail?: string };
  return `${err.message || ""} ${err.detail || ""}`;
}

describe("erp_kv_cas authorization", () => {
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

  it("revokes anonymous execute and does not return KV payloads on auth failure", async () => {
    const workspace = `authz-anon-${Date.now()}`;
    await seedKv(admin, workspace, INVOICES, [{ id: SECRET, amount: "99" }], 1);
    const client = await db.connect();
    try {
      await asAnonymous(client);
      await expect(cas(client, workspace, INVOICES, [{ id: "X" }], 1)).rejects.toThrow();
    } finally {
      try {
        await asPostgres(client);
      } catch {
        /* ignore */
      }
      await client.end();
    }
  }, 60_000);

  it("rejects authenticated callers without a workspace claim before reading rows", async () => {
    const workspace = `authz-nows-${Date.now()}`;
    await seedKv(admin, workspace, INVOICES, [{ id: SECRET }], 1);
    const client = await db.connect();
    try {
      await asJwtRole(client, "authenticated", { app_role: "admin", role: "authenticated" });
      await expect(cas(client, workspace, INVOICES, [{ id: "X" }], 1)).rejects.toThrow(/erp_kv_workspace_forbidden|42501/);
    } finally {
      await asPostgres(client);
      await client.end();
    }
  }, 60_000);

  it("rejects a foreign workspace and does not leak that workspace's rows", async () => {
    const workspace = `authz-ws-${Date.now()}`;
    await seedKv(admin, workspace, INVOICES, [{ id: SECRET, note: "private" }], 1);
    const client = await db.connect();
    try {
      await asAuthenticatedAdmin(client, "other-workspace");
      await expect(cas(client, workspace, INVOICES, [{ id: "X" }], 1)).rejects.toSatisfy((error: unknown) => {
        const message = pgMessage(error);
        return /erp_kv_workspace_forbidden|42501/.test(message) && !message.includes(SECRET);
      });
    } finally {
      await asPostgres(client);
      await client.end();
    }
  }, 60_000);

  it("keeps employee KV limited to attendance and hides invoice payloads on denial", async () => {
    const workspace = `authz-emp-${Date.now()}`;
    await seedKv(admin, workspace, INVOICES, [{ id: SECRET, customer: "hidden" }], 1);
    await seedKv(admin, workspace, ATTENDANCE, [], 1);
    const client = await db.connect();
    try {
      await asAuthenticatedEmployee(client, workspace);
      await expect(cas(client, workspace, INVOICES, [{ id: "EMP-FORGE" }], 1)).rejects.toSatisfy((error: unknown) => {
        const message = pgMessage(error);
        return /erp_kv_cas_forbidden|42501/.test(message) && !message.includes(SECRET) && !message.includes("hidden");
      });
      await expect(cas(client, workspace, INVENTORY, [{ id: "LAST-1", qty: 99 }], 1)).rejects.toThrow(
        /erp_kv_cas_forbidden|42501/,
      );
      const ok = await cas(client, workspace, ATTENDANCE, [{ id: "ATT-1", employeeId: "EMP-1" }], 1);
      expect(ok.rows[0].body.ok).toBe(true);
      expect(ok.rows[0].body.committed[0].storage_key).toBe(ATTENDANCE);
    } finally {
      await asPostgres(client);
      await client.end();
    }
  }, 60_000);

  it("lets admin/hr keep writing business keys including checkout-protected inventory", async () => {
    const workspace = `authz-admin-${Date.now()}`;
    await seedKv(admin, workspace, INVOICES, [{ id: "INV-1" }], 1);
    await seedKv(admin, workspace, INVENTORY, [{ id: "SKU-1", qty: 4 }], 1);
    const client = await db.connect();
    try {
      await asAuthenticatedAdmin(client, workspace);
      const invoices = await cas(client, workspace, INVOICES, [{ id: "INV-1" }, { id: "INV-2" }], 1);
      expect(invoices.rows[0].body.committed).toHaveLength(1);
      const inventory = await cas(client, workspace, INVENTORY, [{ id: "SKU-1", qty: 4 }, { id: "SKU-2", qty: 1 }], 1);
      expect(inventory.rows[0].body.ok).toBe(true);
      expect(inventory.rows[0].body.committed[0].storage_key).toBe(INVENTORY);
    } finally {
      await asPostgres(client);
      await client.end();
    }
  }, 60_000);
});
