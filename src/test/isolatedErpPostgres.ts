/// <reference types="node" />
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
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
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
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

const GATED_CAS_FILES = new Set([
  "20270102150000_erp_sync_kv_cas.sql",
  "20270102160000_erp_kv_cas_authz.sql",
]);

const KV_BASELINE_FILES = [
  "20260709120000_erp_cloud_sync_kv.sql",
  "20270101220000_erp_pos_checkout_atomic.sql",
  "20270102140000_erp_sync_kv_payload_replace.sql",
];

const MIGRATION_FILES = [...KV_BASELINE_FILES, ...GATED_CAS_FILES];

export type IsolatedPostgresMode = "kv-cas" | "relational";

function relationalMigrationFiles(migrationsDir: string) {
  return readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql") && file.startsWith("20270103"))
    .sort();
}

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

export async function startIsolatedErpPostgres(
  mode: IsolatedPostgresMode = "kv-cas",
): Promise<IsolatedErpPostgres> {
  const name = `erp-${mode}-${process.pid}-${Date.now()}`;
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
    await sleep(400);

    const portOut = docker(["port", name, "5432"]);
    if (portOut.status !== 0) throw new Error(portOut.stderr || "docker port failed");
    const port = Number(String(portOut.stdout).trim().split(":").pop());
    if (!Number.isFinite(port) || port <= 0) throw new Error(`bad mapped port: ${portOut.stdout}`);

    process.env.PGSSLMODE = "disable";
    const ctx: IsolatedErpPostgres = {
      host: "127.0.0.1",
      port,
      user: "postgres",
      password,
      database,
      connectionString: `postgres://postgres:${password}@127.0.0.1:${port}/${database}?sslmode=disable`,
      connect: async () => {
        let lastError: unknown;
        for (let i = 0; i < 8; i += 1) {
          const client = new Client({
            host: "127.0.0.1",
            port,
            user: "postgres",
            password,
            database,
            ssl: false,
          });
          try {
            await client.connect();
            return client;
          } catch (error) {
            lastError = error;
            try {
              client.end();
            } catch {
              /* ignore */
            }
            await sleep(400);
          }
        }
        throw lastError instanceof Error ? lastError : new Error(String(lastError));
      },
      stop,
    };

    const admin = await ctx.connect();
    try {
      await admin.query(PREAMBLE);
      const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
      const files =
        mode === "relational"
          ? [...KV_BASELINE_FILES, ...relationalMigrationFiles(migrationsDir)]
          : MIGRATION_FILES;
      for (const file of files) {
        if (mode === "relational" && GATED_CAS_FILES.has(file)) continue;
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
    permissions: Object.fromEntries(
      [
        "manageEmployees","manageDepartments","manageShifts","manageLocations","manageAttendance",
        "manageLeaves","managePolicy","managePayroll","manageTasks","managePerformance","manageMessages",
        "manageSales","manageParties","manageProducts","managePurchases","manageWarehouses","manageFinance",
        "manageContainers","manageAi","manageMaintenance","manageLegal","manageAssets",
      ].map((k) => [k, true]),
    ),
  });
}

export async function asAuthenticatedHr(
  client: Client,
  workspace = "eltemna-group",
  permissions: Record<string, boolean> = {},
) {
  await asJwtRole(client, "authenticated", {
    app_role: "hr",
    role: "authenticated",
    workspace_id: workspace,
    staff_id: "STAFF-1",
    permissions,
  });
}

export async function asAuthenticatedEmployee(
  client: Client,
  workspace = "eltemna-group",
  employeeId = "EMP-1",
) {
  await asJwtRole(client, "authenticated", {
    app_role: "employee",
    role: "authenticated",
    workspace_id: workspace,
    employee_id: employeeId,
  });
}

export async function asAnonymous(client: Client) {
  await asJwtRole(client, "anon", { role: "anon" });
}

export async function asPostgres(client: Client) {
  await client.query("RESET ROLE");
}
