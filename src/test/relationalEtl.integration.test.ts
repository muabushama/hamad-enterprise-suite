import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runEtl } from "../../scripts/etl/kv-to-relational.mjs";
import { startIsolatedErpPostgres } from "./isolatedErpPostgres";

const describeDocker = process.env.SKIP_DOCKER ? describe.skip : describe;

describeDocker("isolated KV ETL", () => {
  it("loads a snapshot idempotently, archives commercial rows, and keeps full payroll history", async () => {
    const db = await startIsolatedErpPostgres("relational");
    const snapshot = JSON.parse(
      readFileSync(path.join(process.cwd(), "scripts/etl/fixtures/mini-snapshot.json"), "utf8"),
    );
    try {
      const first = await runEtl({
        connectionString: db.connectionString,
        snapshot,
        workspace: "eltemna-group",
      });
      const second = await runEtl({
        connectionString: db.connectionString,
        snapshot,
        workspace: "eltemna-group",
      });
      expect(first.archived).toBeGreaterThan(0);
      expect(second.rows).toBe(first.rows);

      const client = await db.connect();
      try {
        const inv = await client.query(
          `SELECT channel, party_name FROM public.erp_invoices WHERE id='INV-1'`,
        );
        expect(inv.rows[0].channel).toBe("pos");
        expect(inv.rows[0].party_name).toBe("عميل POS");
        const extra = await client.query(`SELECT extra FROM public.erp_products WHERE id='P-1'`);
        expect(extra.rows[0].extra.sku).toBeUndefined();
        expect(extra.rows[0].extra.nameAr).toBeUndefined();
        const empExtra = await client.query(`SELECT extra FROM public.erp_employees WHERE id='EMP-1'`);
        expect(empExtra.rows[0].extra.loginPassword).toBeUndefined();
        expect(empExtra.rows[0].extra.loginPasswordHash).toBeUndefined();
        const secrets = await client.query(`SELECT count(*)::int AS n FROM private.erp_auth_secrets`);
        expect(secrets.rows[0].n).toBe(1);
        const log = await client.query(`SELECT count(*)::int AS n FROM public.erp_payroll_sync_events`);
        expect(log.rows[0].n).toBe(2);
        const chart = await client.query(
          `SELECT count(*)::int AS n FROM public.chart_of_accounts WHERE workspace_id='eltemna-group'`,
        );
        expect(chart.rows[0].n).toBeGreaterThan(20);
        const bal = await client.query(
          `SELECT qty::float AS qty FROM public.erp_stock_balances WHERE sku='SKU-1'`,
        );
        expect(bal.rows[0].qty).toBe(4);
        const archive = await client.query(
          `SELECT storage_key FROM public.erp_legacy_archive WHERE storage_key='erp_sales_invoices_v1'`,
        );
        expect(archive.rowCount).toBe(1);
        const googleRuns = await client.query(
          `SELECT count(*)::int AS n FROM public.erp_google_payroll_runs WHERE workspace_id='eltemna-group'`,
        );
        expect(googleRuns.rows[0].n).toBe(1);
        const payRuns = await client.query(
          `SELECT count(*)::int AS n FROM public.erp_payroll_runs WHERE workspace_id='eltemna-group'`,
        );
        expect(payRuns.rows[0].n).toBe(1);
        const t0 = performance.now();
        await client.query(`SELECT * FROM public.erp_products WHERE workspace_id='eltemna-group'`);
        const productsListMs = Math.round(performance.now() - t0);
        const t1 = performance.now();
        await client.query(`SELECT * FROM public.erp_invoices WHERE workspace_id='eltemna-group'`);
        const invoicesListMs = Math.round(performance.now() - t1);
        const t2 = performance.now();
        await client.query(`SELECT * FROM public.erp_stock_balances WHERE workspace_id='eltemna-group'`);
        const stockBalanceMs = Math.round(performance.now() - t2);
        writeFileSync(
          path.join(process.cwd(), "docs/relational-migration/METRICS.json"),
          JSON.stringify(
            {
              measuredAt: new Date().toISOString(),
              isolated: true,
              etlRows: first.rows,
              exceptions: first.exceptions,
              productsListMs,
              invoicesListMs,
              stockBalanceMs,
              notes: "Isolated Docker Postgres + mini fixture. Not production KV timings.",
            },
            null,
            2,
          ),
        );
      } finally {
        await client.end();
      }
    } finally {
      await db.stop();
    }
  }, 180_000);
});
