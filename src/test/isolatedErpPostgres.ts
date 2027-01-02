/// <reference types="node" />
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

const PREAMBLE = `
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT authenticated TO CURRENT_USER;
GRANT anon TO CURRENT_USER;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;
-- Isolated Postgres 16 defaults plpgsql.variable_conflict=error. Supabase
-- checkout functions share variable and column names (sku, invoice_id, line).
DO $$
BEGIN
  EXECUTE format(
    'ALTER DATABASE %I SET plpgsql.variable_conflict TO %L',
    current_database(),
    'use_column'
  );
END $$;
`;

const MIGRATION_FILES = [
  "20260709120000_erp_cloud_sync_kv.sql",
  "20270101220000_erp_pos_checkout_atomic.sql",
  "20270102140000_erp_sync_kv_payload_replace.sql",
  "20270102150000_erp_sync_kv_cas.sql",
  "20270102160000_erp_kv_cas_authz.sql",
];

export type IsolatedErpPostgres = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  connectionString: string;
  connect: () => Promise<Client>;
  stop: () => Promise<void>;
};

function docker(args: string[]) {
  const result = spawnSync("docker", args, { encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function startIsolatedErpPostgres(): Promise<IsolatedErpPostgres> {
  const name = `erp-cas-${process.pid}-${Date.now()}`;
  const password = "erp_cas_test";
  const database = "erp_cas";
  const run = docker([
    "run",
    "-d",
    "--name",
    name,
    "-e",
    `POSTGRES_PASSWORD=${password}`,
    "-e",
    `POSTGRES_DB=${database}`,
    "-p",
    "127.0.0.1::5432",
    "postgres:16",
  ]);
  if (run.status !== 0) {
    throw new Error(`docker run failed: ${run.stderr || run.stdout}`);
  }

  const stop = async () => {
    docker(["rm", "-f", name]);
  };

  try {
    let ready = false;
    for (let i = 0; i < 60; i += 1) {
      const probe = docker(["exec", name, "pg_isready", "-U", "postgres", "-d", database]);
      if (probe.status === 0) {
        ready = true;
        break;
      }
      await sleep(500);
    }
    if (!ready) throw new Error("isolated postgres did not become ready");

    const portOut = docker(["port", name, "5432"]);
    if (portOut.status !== 0) throw new Error(portOut.stderr || "docker port failed");
    const port = Number(String(portOut.stdout).trim().split(":").pop());
    if (!Number.isFinite(port) || port <= 0) throw new Error(`bad mapped port: ${portOut.stdout}`);

    const ctx: IsolatedErpPostgres = {
      host: "127.0.0.1",
      port,
      user: "postgres",
      password,
      database,
      connectionString: `postgres://postgres:${password}@127.0.0.1:${port}/${database}`,
      connect: async () => {
        const client = new Client({
          host: "127.0.0.1",
          port,
          user: "postgres",
          password,
          database,
        });
        await client.connect();
        return client;
      },
      stop,
    };

    const admin = await ctx.connect();
    try {
      await admin.query(PREAMBLE);
      const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
      for (const file of MIGRATION_FILES) {
        const sql = readFileSync(path.join(migrationsDir, file), "utf8");
        await admin.query(sql);
      }
    } finally {
      await admin.end();
    }
    return ctx;
  } catch (error) {
    await stop();
    throw error;
  }
}

export async function asJwtRole(
  client: Client,
  sessionRole: "authenticated" | "anon",
  claims: Record<string, unknown>,
) {
  await client.query("RESET ROLE");
  await client.query(`SET ROLE ${sessionRole}`);
  await client.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify(claims)]);
}

export async function asAuthenticatedAdmin(client: Client, workspace = "eltemna-group") {
  await asJwtRole(client, "authenticated", {
    app_role: "admin",
    role: "authenticated",
    workspace_id: workspace,
  });
}

export async function asAuthenticatedEmployee(client: Client, workspace = "eltemna-group") {
  await asJwtRole(client, "authenticated", {
    app_role: "employee",
    role: "authenticated",
    workspace_id: workspace,
  });
}

export async function asAnonymous(client: Client) {
  await asJwtRole(client, "anon", { role: "anon" });
}

export async function asPostgres(client: Client) {
  await client.query("RESET ROLE");
}
