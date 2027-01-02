import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runEtl } from "../../scripts/etl/kv-to-relational.mjs";
import { asAuthenticatedAdmin, startIsolatedErpPostgres } from "./isolatedErpPostgres";

const describeDocker = process.env.SKIP_DOCKER ? describe.skip : describe;

describeDocker("representative relational dataset", () => {
  it("migrates a full-module fixture, leftover extra, reports, and freeze", async () => {
    execFileSync(process.execPath, ["scripts/etl/build-representative-fixture.mjs"], {
      cwd: process.cwd(),
      stdio: "pipe",
    });
    const fixture = path.join(process.cwd(), "scripts/etl/fixtures/representative-snapshot.json");
    expect(existsSync(fixture)).toBe(true);
    const snapshot = JSON.parse(readFileSync(fixture, "utf8"));
    const db = await startIsolatedErpPostgres("relational");
    try {
      const stats = await runEtl({
        connectionString: db.connectionString,
        snapshot,
        workspace: "eltemna-group",
      });
      expect(stats.rows).toBeGreaterThan(40);
      const client = await db.connect();
      try {
        const products = await client.query(
          `SELECT count(*)::int AS n FROM public.erp_products WHERE workspace_id='eltemna-group' AND deleted_at IS NULL`,
        );
        expect(products.rows[0].n).toBe(24);
        const extra = await client.query(`SELECT extra FROM public.erp_products WHERE id='P-1'`);
        expect(extra.rows[0].extra.sku).toBeUndefined();
        expect(extra.rows[0].extra.nameAr).toBeUndefined();
        const invoices = await client.query(
          `SELECT count(*)::int AS n FROM public.erp_invoices WHERE workspace_id='eltemna-group'`,
        );
        expect(invoices.rows[0].n).toBeGreaterThanOrEqual(18);
        const lines = await client.query(
          `SELECT count(*)::int AS n FROM public.erp_invoice_lines WHERE workspace_id='eltemna-group'`,
        );
        expect(lines.rows[0].n).toBeGreaterThanOrEqual(18);
        const employees = await client.query(
          `SELECT count(*)::int AS n FROM public.erp_employees WHERE workspace_id='eltemna-group'`,
        );
        expect(employees.rows[0].n).toBe(12);
        const lots = await client.query(
          `SELECT coalesce(sum(qty),0)::float AS qty FROM public.erp_stock_lots WHERE workspace_id='eltemna-group'`,
        );
        expect(lots.rows[0].qty).toBeGreaterThan(0);
        const payroll = await client.query(
          `SELECT count(*)::int AS n FROM public.erp_payroll_lines WHERE workspace_id='eltemna-group'`,
        );
        expect(payroll.rows[0].n).toBe(12);

        await asAuthenticatedAdmin(client, "eltemna-group");
        const dashboard = await client.query(`SELECT public.erp_report_dashboard($1) AS r`, ["eltemna-group"]);
        expect(Number(dashboard.rows[0].r.employees)).toBe(12);
        expect(Number(dashboard.rows[0].r.salesTotal)).toBeGreaterThan(0);
        const pl = await client.query(`SELECT public.erp_report_profit_loss($1) AS r`, ["eltemna-group"]);
        expect(pl.rows[0].r).toBeTruthy();

        const t0 = performance.now();
        await client.query(
          `SELECT id, name_ar, sku FROM public.erp_products WHERE workspace_id='eltemna-group' AND deleted_at IS NULL ORDER BY name_ar LIMIT 50`,
        );
        const productsListMs = Math.round(performance.now() - t0);
        writeFileSync(
          path.join(process.cwd(), "docs/relational-migration/METRICS.json"),
          JSON.stringify(
            {
              measuredAt: new Date().toISOString(),
              isolated: true,
              dataset: "representative-snapshot",
              etlRows: stats.rows,
              exceptions: stats.exceptions,
              productsListMs,
              notes: "Isolated Docker Postgres + representative fixture (not production KV).",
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
  }, 240_000);
});
