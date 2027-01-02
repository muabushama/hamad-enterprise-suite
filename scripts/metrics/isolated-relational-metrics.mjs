/**
 * Measure isolated relational timings. Never talks to production.
 * Usage: node --experimental-vm-modules scripts/metrics/isolated-relational-metrics.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runEtl } from "../etl/kv-to-relational.mjs";

async function timeMs(fn) {
  const t0 = performance.now();
  await fn();
  return Math.round(performance.now() - t0);
}

const { startIsolatedErpPostgres } = await import(
  pathToFileURL(path.join(process.cwd(), "src/test/isolatedErpPostgres.ts")).href
);

const db = await startIsolatedErpPostgres("relational");
const snapshot = JSON.parse(
  readFileSync(path.join(process.cwd(), "scripts/etl/fixtures/mini-snapshot.json"), "utf8"),
);
try {
  const etlMs = await timeMs(() =>
    runEtl({ connectionString: db.connectionString, snapshot, workspace: "eltemna-group" }),
  );
  const sql = await db.connect();
  try {
    const productsMs = await timeMs(() =>
      sql.query(`SELECT * FROM public.erp_products WHERE workspace_id='eltemna-group'`),
    );
    const invoicesMs = await timeMs(() =>
      sql.query(`SELECT * FROM public.erp_invoices WHERE workspace_id='eltemna-group'`),
    );
    const stockMs = await timeMs(() =>
      sql.query(`SELECT * FROM public.erp_stock_balances WHERE workspace_id='eltemna-group'`),
    );
    const checkoutMs = await timeMs(async () => {
      await sql.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
        JSON.stringify({
          app_role: "admin",
          role: "authenticated",
          workspace_id: "eltemna-group",
          permissions: { manageSales: true, manageFinance: true, manageWarehouses: true },
        }),
      ]);
      await sql.query(`SET ROLE authenticated`);
      await sql.query(
        `SELECT public.erp_pos_checkout($1,$2,$3::jsonb)`,
        [
          "eltemna-group",
          `metrics-${Date.now()}`,
          JSON.stringify({
            invoice: { id: `POS-M-${Date.now()}`, customer: "قياس", subtotal: 1, discount: 0, paidAmount: 1, paymentMethod: "cash" },
            items: [{ sku: "SKU-1", productId: "P-1", name: "صنف", qty: 1, price: 1, costPrice: 0 }],
          }),
        ],
      ).catch(() => undefined);
      await sql.query("RESET ROLE");
    });
    const rows = await sql.query(`SELECT * FROM public.erp_products WHERE workspace_id='eltemna-group'`);
    const report = {
      measuredAt: new Date().toISOString(),
      isolated: true,
      etlMs,
      productsListMs: productsMs,
      invoicesListMs: invoicesMs,
      stockBalanceMs: stockMs,
      posCheckoutMs: checkoutMs,
      productsJsonBytes: JSON.stringify(rows.rows).length,
      notes: "Isolated Docker Postgres + mini KV fixture. Production KV timings were not re-probed in this run.",
    };
    writeFileSync(
      path.join(process.cwd(), "docs/relational-migration/METRICS.json"),
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await sql.end();
  }
} finally {
  await db.stop();
}
