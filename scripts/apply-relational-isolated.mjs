import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const { Client } = pg;

function docker(args) {
  const r = spawnSync("docker", args, { encoding: "utf8" });
  if (r.error) throw r.error;
  return r;
}

const name = `erp-rel-debug-${Date.now()}`;
const run = docker([
  "run","-d","--name",name,
  "-e","POSTGRES_PASSWORD=erp_cas_test","-e","POSTGRES_DB=erp_cas",
  "-p","127.0.0.1::5432","postgres:16",
]);
if (run.status !== 0) throw new Error(run.stderr || run.stdout);

try {
  for (let i = 0; i < 40; i++) {
    const p = docker(["exec", name, "pg_isready", "-U", "postgres", "-d", "erp_cas"]);
    if (p.status === 0) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  const portOut = docker(["port", name, "5432"]);
  const port = Number(String(portOut.stdout).trim().split(":").pop());
  const client = new Client({ host: "127.0.0.1", port, user: "postgres", password: "erp_cas_test", database: "erp_cas", ssl: false });
  await client.connect();
  const preamble = readFileSync("src/test/isolatedErpPostgres.ts", "utf8");
  // apply same preamble by importing is hard; copy from file via query in TS helper instead:
  await client.query(`
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT authenticated TO CURRENT_USER;
GRANT anon TO CURRENT_USER;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;
DO $$ BEGIN
  EXECUTE format('ALTER DATABASE %I SET plpgsql.variable_conflict TO %L', current_database(), 'use_column');
END $$;
`);
  const dir = path.join("supabase", "migrations");
  const files = [
    "20260709120000_erp_cloud_sync_kv.sql",
    "20270101220000_erp_pos_checkout_atomic.sql",
    "20270102140000_erp_sync_kv_payload_replace.sql",
    ...readdirSync(dir).filter((f) => f.endsWith(".sql") && f.startsWith("20270103")).sort(),
  ];
  for (const file of files) {
    process.stdout.write("APPLY " + file + " ... ");
    try {
      await client.query(readFileSync(path.join(dir, file), "utf8"));
      console.log("ok");
    } catch (err) {
      console.log("FAIL");
      console.error(err.message);
      throw err;
    }
  }
  await client.end();
} finally {
  docker(["rm", "-f", name]);
}
