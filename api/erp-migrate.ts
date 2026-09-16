import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors, requireApiToken } from "./_auth";

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS public.erp_sync_kv (
  workspace_id text NOT NULL,
  storage_key text NOT NULL,
  value text NOT NULL DEFAULT '',
  updated_at_ms bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM now()) * 1000)::bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, storage_key)
);
CREATE INDEX IF NOT EXISTS erp_sync_kv_updated_idx ON public.erp_sync_kv (workspace_id, updated_at_ms DESC);
ALTER TABLE public.erp_sync_kv ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "erp_sync_kv_anon_all" ON public.erp_sync_kv;
CREATE POLICY "erp_sync_kv_anon_all" ON public.erp_sync_kv FOR ALL USING (true) WITH CHECK (true);
ALTER TABLE public.erp_sync_kv REPLICA IDENTITY FULL;
GRANT SELECT, INSERT, UPDATE ON TABLE public.erp_sync_kv TO anon, authenticated;
`;

function supabaseUrl() {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
}

function supabaseKey() {
  return (
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ""
  );
}

async function supabaseTableReady() {
  if (!supabaseUrl() || !supabaseKey()) return false;
  const response = await fetch(`${supabaseUrl()}/rest/v1/erp_sync_kv?select=storage_key&limit=1`, {
    headers: {
      apikey: supabaseKey(),
      Authorization: `Bearer ${supabaseKey()}`,
    },
  });
  return response.status !== 404 && response.status !== 406;
}

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.SUPABASE_DB_URL) return process.env.SUPABASE_DB_URL;
  const password = process.env.SUPABASE_DB_PASSWORD;
  const projectRef =
    process.env.VITE_SUPABASE_PROJECT_ID ||
    process.env.SUPABASE_PROJECT_REF ||
    "nconfmwsqxpelckymlvp";
  if (!password) return null;
  return `postgresql://postgres.${projectRef}:${encodeURIComponent(password)}@aws-0-us-east-1.pooler.supabase.com:6543/postgres`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(req, res, "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "method not allowed" });
  }
  // نقطة إدارية تنفّذ DDL على قاعدة البيانات — لا يجوز أن تكون مفتوحة
  if (!requireApiToken(req, res, "ERP_ADMIN_TOKEN")) return;

  try {
    if (await supabaseTableReady()) {
      return res.status(200).json({ ok: true, ready: true, backend: "supabase" });
    }

    const url = databaseUrl();
    if (url) {
      const { Client } = await import("pg");
      // rejectUnauthorized: false يبطل التحقق من الشهادة ويفتح الباب لاعتراض الاتصال
      const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: true } });
      await client.connect();
      try {
        await client.query(MIGRATION_SQL);
        await client.query(`
          DO $$
          BEGIN
            IF NOT EXISTS (
              SELECT 1 FROM pg_publication_tables
              WHERE pubname = 'supabase_realtime' AND tablename = 'erp_sync_kv'
            ) THEN
              ALTER PUBLICATION supabase_realtime ADD TABLE public.erp_sync_kv;
            END IF;
          END $$;
        `);
      } finally {
        await client.end();
      }
      const ready = await supabaseTableReady();
      return res.status(200).json({ ok: ready, ready, backend: "supabase", migrated: true });
    }

    return res.status(200).json({
      ok: false,
      ready: false,
      backend: "none",
      hint: "Add SUPABASE_DB_PASSWORD on Vercel or run the SQL in Supabase dashboard.",
      sql: MIGRATION_SQL.trim(),
    });
  } catch (error) {
    return res.status(200).json({
      ok: false,
      ready: false,
      backend: "none",
      error: error instanceof Error ? error.message : "migration failed",
    });
  }
}
