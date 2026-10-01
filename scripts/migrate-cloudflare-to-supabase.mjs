import { readFileSync } from "node:fs";

function loadEnv() {
  const env = {};
  for (const line of readFileSync(new URL("../.env", import.meta.url), "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
  return env;
}

const env = loadEnv();
const workspace = env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
const supabaseUrl = env.VITE_SUPABASE_URL.replace(/\/$/, "");
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const cloudOrigin = env.VITE_ERP_CLOUD_ORIGIN || "https://eltemna-group.codingearth4417.workers.dev";

function supabaseHeaders(extra = {}) {
  return {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=representation",
    ...extra,
  };
}

async function exportCloudflare() {
  const url = `${cloudOrigin}/api/erp-sync?workspace=${encodeURIComponent(workspace)}&export=1`;
  const response = await fetch(url);
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body?.ok === false) {
    throw new Error(body?.error || `Cloudflare export failed (${response.status})`);
  }
  return Array.isArray(body.keys) ? body.keys : [];
}

async function upsertChunk(rows) {
  const response = await fetch(`${supabaseUrl}/rest/v1/erp_sync_kv`, {
    method: "POST",
    headers: supabaseHeaders(),
    body: JSON.stringify(
      rows.map((row) => ({
        workspace_id: workspace,
        storage_key: row.storage_key,
        value: String(row.value ?? ""),
        updated_at_ms: Number(row.updated_at_ms) || Date.now(),
        updated_at: new Date(Number(row.updated_at_ms) || Date.now()).toISOString(),
      })),
    ),
  });
  if (!response.ok) {
    throw new Error(`Supabase upsert failed (${response.status}): ${await response.text()}`);
  }
}

async function main() {
  const keys = await exportCloudflare();
  const rows = keys.filter((row) => String(row.storage_key || "").startsWith("erp_"));
  console.log(`Cloudflare export: ${rows.length} keys`);
  for (let i = 0; i < rows.length; i += 15) {
    await upsertChunk(rows.slice(i, i + 15));
    console.log(`upserted ${Math.min(i + 15, rows.length)}/${rows.length}`);
  }
  await upsertChunk([
    {
      storage_key: "erp_cf_migrated_v1",
      value: "1",
      updated_at_ms: Date.now(),
    },
  ]);
  const count = await fetch(
    `${supabaseUrl}/rest/v1/erp_sync_kv?select=storage_key&workspace_id=eq.${encodeURIComponent(workspace)}`,
    { headers: supabaseHeaders({ Prefer: "count=exact" }) },
  );
  console.log(`Supabase Content-Range: ${count.headers.get("content-range") || "unknown"}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
