/**
 * Purge operational catalog/parties/POS on live workspace.
 * Keeps warehouses, HR, categories, AI. Never publishes public_html.
 *
 *   node scripts/live/purge-ops-catalog.mjs --dry-run
 *   node scripts/live/purge-ops-catalog.mjs --apply
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Client } = pg;
const PROJECT_REF = "zqaujjvipypanhushgjw";
const WORKSPACE = "eltemna-group";

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.SUPABASE_DB_URL) return process.env.SUPABASE_DB_URL;
  const password =
    process.env.SUPABASE_DB_PASSWORD ||
    (fs.existsSync(path.join(process.cwd(), ".supabase-db-password"))
      ? fs.readFileSync(path.join(process.cwd(), ".supabase-db-password"), "utf8").trim()
      : "");
  if (!password) throw new Error("Set DATABASE_URL, SUPABASE_DB_URL, or SUPABASE_DB_PASSWORD");
  const host = process.env.SUPABASE_DB_HOST || `db.${PROJECT_REF}.supabase.co`;
  return `postgresql://postgres:${encodeURIComponent(password)}@${host}:5432/postgres`;
}

async function connect() {
  const client = new Client({
    connectionString: databaseUrl().replace(/[?&]sslmode=[^&]*/g, ""),
    ssl: { rejectUnauthorized: false },
    keepAlive: true,
  });
  await client.connect();
  try {
    await client.query("SET ROLE postgres");
  } catch {
    /* already postgres */
  }
  return client;
}

const COUNT_SQL = `
SELECT json_build_object(
  'products', (SELECT count(*) FROM public.erp_products WHERE workspace_id = $1),
  'parties', (SELECT count(*) FROM public.erp_parties WHERE workspace_id = $1),
  'invoices', (SELECT count(*) FROM public.erp_invoices WHERE workspace_id = $1),
  'pos_invoices', (SELECT count(*) FROM public.erp_invoices WHERE workspace_id = $1 AND channel = 'pos'),
  'purchases', (SELECT count(*) FROM public.erp_purchase_invoices WHERE workspace_id = $1),
  'lots', (SELECT count(*) FROM public.erp_stock_lots WHERE workspace_id = $1),
  'movements', (SELECT count(*) FROM public.erp_stock_movements WHERE workspace_id = $1),
  'warehouses', (SELECT count(*) FROM public.erp_warehouses WHERE workspace_id = $1),
  'categories', (SELECT count(*) FROM public.erp_categories WHERE workspace_id = $1),
  'employees', (SELECT count(*) FROM public.erp_employees WHERE workspace_id = $1),
  'attendance', (SELECT count(*) FROM public.erp_attendance WHERE workspace_id = $1),
  'ai', (SELECT count(*) FROM public.erp_ai_learning WHERE workspace_id = $1)
) AS counts
`;

const PURGE_SQL = `
SET LOCAL session_replication_role = replica;

DELETE FROM public.erp_invoice_lines WHERE workspace_id = $1;
DELETE FROM public.erp_pos_discount_requests WHERE workspace_id = $1;
DELETE FROM public.erp_invoices WHERE workspace_id = $1;
DELETE FROM public.erp_sales_returns WHERE workspace_id = $1;
DELETE FROM public.erp_purchase_invoice_lines WHERE workspace_id = $1;
DELETE FROM public.erp_purchase_invoices WHERE workspace_id = $1;
DELETE FROM public.erp_stock_holds WHERE workspace_id = $1;
DELETE FROM public.erp_stock_applied_movements WHERE workspace_id = $1;
DELETE FROM public.erp_stock_movements WHERE workspace_id = $1;
DELETE FROM public.erp_stock_lots WHERE workspace_id = $1;
DELETE FROM public.erp_stock_balances WHERE workspace_id = $1;
DELETE FROM public.erp_checkout_commits WHERE workspace_id = $1;
DELETE FROM public.erp_product_locations WHERE workspace_id = $1;
DELETE FROM public.erp_journal_lines jl
 USING public.erp_journal_entries je
 WHERE jl.workspace_id = $1 AND je.workspace_id = $1 AND jl.entry_id = je.id
   AND (
     je.extra ? 'invoiceId'
     OR coalesce(je.extra->>'kind','') ~* 'sale|pos|purchase|cogs|invoice'
     OR coalesce(je.reference,'') ~* '^(POS|INV|PINV|SR|PR)-'
     OR je.party_id IN (SELECT id FROM public.erp_parties WHERE workspace_id = $1)
   );
DELETE FROM public.erp_journal_entries
 WHERE workspace_id = $1
   AND (
     extra ? 'invoiceId'
     OR coalesce(extra->>'kind','') ~* 'sale|pos|purchase|cogs|invoice'
     OR coalesce(reference,'') ~* '^(POS|INV|PINV|SR|PR)-'
     OR party_id IN (SELECT id FROM public.erp_parties WHERE workspace_id = $1)
   );
DELETE FROM public.erp_treasury_transactions
 WHERE workspace_id = $1
   AND (
     extra ? 'invoiceId'
     OR coalesce(description,'') ~* 'POS-|فاتورة نقطة|نقطة البيع'
   );
DELETE FROM public.erp_parties WHERE workspace_id = $1;
DELETE FROM public.erp_products WHERE workspace_id = $1;

INSERT INTO public.erp_parties (workspace_id, id, kind, name, status, type, extra)
VALUES ($1, 'POS-WALKIN', 'customer', 'عميل نقدي', 'active', 'B2C', '{"source":"pos"}'::jsonb)
ON CONFLICT (workspace_id, id) DO UPDATE SET name = EXCLUDED.name, deleted_at = NULL;
`;

async function main() {
  const apply = process.argv.includes("--apply");
  const client = await connect();
  try {
    const before = (await client.query(COUNT_SQL, [WORKSPACE])).rows[0].counts;
    console.log("before", before);
    if (!apply) {
      console.log("dry-run only; pass --apply to delete");
      return;
    }
    await client.query("BEGIN");
    await client.query(PURGE_SQL, [WORKSPACE]);
    const after = (await client.query(COUNT_SQL, [WORKSPACE])).rows[0].counts;
    if (Number(after.warehouses) !== Number(before.warehouses)) throw new Error("warehouses changed");
    if (Number(after.categories) !== Number(before.categories)) throw new Error("categories changed");
    if (Number(after.employees) !== Number(before.employees)) throw new Error("employees changed");
    if (Number(after.attendance) !== Number(before.attendance)) throw new Error("attendance changed");
    if (Number(after.ai) !== Number(before.ai)) throw new Error("ai changed");
    if (Number(after.products) !== 0) throw new Error("products remain");
    if (Number(after.parties) !== 1) throw new Error("expected only POS-WALKIN");
    await client.query("COMMIT");
    console.log("after", after);
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
