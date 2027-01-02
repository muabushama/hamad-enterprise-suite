/**
 * Live relational cutover for zqaujjvipypanhushgjw / eltemna-group.
 * Never prints credentials. Never publishes public_html.
 *
 *   node scripts/live/relational-cutover.mjs --step backup|migrate|etl|verify|types|all
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { runEtl } from "../etl/kv-to-relational.mjs";

const { Client } = pg;
const PROJECT_REF = "zqaujjvipypanhushgjw";
const WORKSPACE = "eltemna-group";
const BACKUP_ROOT = path.join(process.cwd(), "docs", "relational-migration", "backups");

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 ? String(process.argv[i + 1] || "") : fallback;
}

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.SUPABASE_DB_URL) return process.env.SUPABASE_DB_URL;
  const password =
    process.env.SUPABASE_DB_PASSWORD ||
    (fs.existsSync(path.join(process.cwd(), ".supabase-db-password"))
      ? fs.readFileSync(path.join(process.cwd(), ".supabase-db-password"), "utf8").trim()
      : "");
  if (!password) {
    throw new Error("Set DATABASE_URL, SUPABASE_DB_URL, or SUPABASE_DB_PASSWORD (or .supabase-db-password).");
  }
  const host = process.env.SUPABASE_DB_HOST || `db.${PROJECT_REF}.supabase.co`;
  return `postgresql://postgres:${encodeURIComponent(password)}@${host}:5432/postgres`;
}

function stampDir() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(BACKUP_ROOT, stamp);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function connect() {
  const url = databaseUrl();
  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  return client;
}

async function backup() {
  const dir = stampDir();
  const client = await connect();
  try {
    const kv = await client.query(
      `SELECT workspace_id, storage_key, value, updated_at_ms, updated_at
       FROM public.erp_sync_kv
       WHERE workspace_id = $1
       ORDER BY storage_key`,
      [WORKSPACE],
    );
    if (!kv.rowCount) throw new Error("KV snapshot is empty — aborting backup");
    const snapshot = { rows: kv.rows };
    fs.writeFileSync(path.join(dir, "erp_sync_kv.json"), JSON.stringify(snapshot));
    fs.writeFileSync(
      path.join(process.cwd(), "docs", "relational-migration", "live-snapshot.json"),
      JSON.stringify(snapshot),
    );
    const counts = await client.query(`
      SELECT 'erp_sync_kv' AS rel, count(*)::int AS n FROM public.erp_sync_kv WHERE workspace_id = $1
      UNION ALL SELECT 'erp_stock_balances', count(*)::int FROM public.erp_stock_balances WHERE workspace_id = $1
      UNION ALL SELECT 'erp_checkout_commits', count(*)::int FROM public.erp_checkout_commits WHERE workspace_id = $1
    `, [WORKSPACE]);
    const verify = counts.rows.map((row) => `${row.rel}=${row.n}`).join("\n");
    fs.writeFileSync(path.join(dir, "verify.txt"), verify + "\n");
    console.log(`backup ok dir=${dir} kv_rows=${kv.rowCount}`);
    console.log(verify);
  } finally {
    await client.end();
  }
  const dump = spawnSync(
    "pg_dump",
    ["--schema=public", "--schema=private", "--no-owner", "--no-privileges", databaseUrl()],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (dump.status === 0 && dump.stdout) {
    fs.writeFileSync(path.join(dir, "schema.sql"), dump.stdout);
    console.log("pg_dump ok");
  } else {
    console.log("pg_dump skipped (binary missing or failed); KV JSON backup is present");
  }
  return dir;
}

async function migrate() {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs.readdirSync(dir).filter((file) => file.startsWith("20270103") && file.endsWith(".sql")).sort();
  const client = await connect();
  try {
    await client.query("BEGIN");
    for (const file of files) {
      process.stdout.write(`APPLY ${file} ... `);
      await client.query(fs.readFileSync(path.join(dir, file), "utf8"));
      console.log("ok");
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

function latestSnapshot() {
  const live = path.join(process.cwd(), "docs", "relational-migration", "live-snapshot.json");
  if (fs.existsSync(live)) return live;
  if (!fs.existsSync(BACKUP_ROOT)) throw new Error("No backup snapshot — run --step backup first");
  const stamps = fs.readdirSync(BACKUP_ROOT).sort().reverse();
  for (const stamp of stamps) {
    const file = path.join(BACKUP_ROOT, stamp, "erp_sync_kv.json");
    if (fs.existsSync(file)) return file;
  }
  throw new Error("No backup snapshot — run --step backup first");
}

async function etl() {
  const file = latestSnapshot();
  const snapshot = JSON.parse(fs.readFileSync(file, "utf8"));
  const client = await connect();
  try {
    const archived = await client.query(`SELECT public.erp_archive_sync_kv($1) AS n`, [WORKSPACE]);
    console.log(`archived_kv=${archived.rows[0].n}`);
    await client.query(`SELECT public.erp_set_kv_write_freeze($1, true, $2)`, [WORKSPACE, "relational-cutover"]);
    console.log("kv write freeze enabled");
  } finally {
    await client.end();
  }
  const stats = await runEtl({
    connectionString: databaseUrl(),
    snapshot,
    workspace: WORKSPACE,
    allowLive: true,
  });
  console.log(JSON.stringify(stats, null, 2));
  return stats;
}

async function verify() {
  const client = await connect();
  try {
    const rows = await client.query(`
      SELECT 'invoices' AS k, count(*)::int AS n FROM public.erp_invoices WHERE workspace_id=$1 AND deleted_at IS NULL
      UNION ALL SELECT 'invoice_lines', count(*)::int FROM public.erp_invoice_lines WHERE workspace_id=$1
      UNION ALL SELECT 'products', count(*)::int FROM public.erp_products WHERE workspace_id=$1 AND deleted_at IS NULL
      UNION ALL SELECT 'employees', count(*)::int FROM public.erp_employees WHERE workspace_id=$1 AND deleted_at IS NULL
      UNION ALL SELECT 'lots', count(*)::int FROM public.erp_stock_lots WHERE workspace_id=$1 AND deleted_at IS NULL
      UNION ALL SELECT 'journals', count(*)::int FROM public.erp_journal_entries WHERE workspace_id=$1 AND deleted_at IS NULL
      UNION ALL SELECT 'payroll_lines', count(*)::int FROM public.erp_payroll_lines WHERE workspace_id=$1
      UNION ALL SELECT 'treasury', count(*)::int FROM public.erp_treasury_transactions WHERE workspace_id=$1 AND deleted_at IS NULL
      UNION ALL SELECT 'kv_archive', count(*)::int FROM public.erp_sync_kv_archive WHERE workspace_id=$1
      UNION ALL SELECT 'kv_live', count(*)::int FROM public.erp_sync_kv WHERE workspace_id=$1
    `, [WORKSPACE]);
    const report = Object.fromEntries(rows.rows.map((row) => [row.k, row.n]));
    const freeze = await client.query(
      `SELECT kv_writes_frozen FROM public.erp_cutover_control WHERE workspace_id=$1`,
      [WORKSPACE],
    );
    report.kv_frozen = Boolean(freeze.rows[0]?.kv_writes_frozen);
    const extras = await client.query(`
      SELECT count(*)::int AS n FROM public.erp_products
      WHERE workspace_id=$1 AND extra ? 'nameAr'
    `, [WORKSPACE]);
    report.products_with_nameAr_in_extra = extras.rows[0].n;
    console.log(JSON.stringify(report, null, 2));
    if (!report.kv_frozen) throw new Error("KV freeze is not enabled");
    if (!report.kv_archive) throw new Error("KV archive is empty");
    return report;
  } finally {
    await client.end();
  }
}

function types() {
  const result = spawnSync(
    "npx",
    ["supabase", "gen", "types", "typescript", "--project-id", PROJECT_REF],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, shell: true },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || "supabase gen types failed");
  }
  const out = path.join(process.cwd(), "src", "integrations", "supabase", "types.ts");
  fs.writeFileSync(out, result.stdout);
  console.log(`wrote ${out}`);
}

const step = arg("--step", "all");
const run = async () => {
  if (step === "backup" || step === "all") await backup();
  if (step === "migrate" || step === "all") await migrate();
  if (step === "etl" || step === "all") await etl();
  if (step === "verify" || step === "all") await verify();
  if (step === "types") await types();
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
