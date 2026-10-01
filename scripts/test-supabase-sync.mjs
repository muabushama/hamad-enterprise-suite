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
const url = env.VITE_SUPABASE_URL.replace(/\/$/, "");
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const workspace = env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
const failures = [];

function headers(extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push(name);
    console.error(`FAIL ${name}: ${error.message || error}`);
  }
}

async function rest(path, init = {}) {
  const response = await fetch(`${url}${path}`, { ...init, headers: { ...headers(init.headers), ...(init.headers || {}) } });
  const text = await response.text();
  let body = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* keep text */
  }
  return { response, body, text };
}

const testKey = `erp_sync_probe_${Date.now()}`;
const payload = JSON.stringify({ ok: true, employees: [{ id: "EMP-PROBE", name: "اختبار" }] });

await check("auth health", async () => {
  const { response, body } = await rest("/auth/v1/health", { headers: { apikey: key } });
  if (!response.ok) throw new Error(`status ${response.status} ${JSON.stringify(body)}`);
});

await check("table readable", async () => {
  const { response, body } = await rest(
    `/rest/v1/erp_sync_kv?select=storage_key&workspace_id=eq.${encodeURIComponent(workspace)}&limit=1`,
  );
  if (!response.ok) throw new Error(`status ${response.status} ${JSON.stringify(body)}`);
});

await check("upsert erp key", async () => {
  const now = Date.now();
  const { response, body } = await rest("/rest/v1/erp_sync_kv", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify([
      {
        workspace_id: workspace,
        storage_key: testKey,
        value: payload,
        updated_at_ms: now,
        updated_at: new Date(now).toISOString(),
      },
    ]),
  });
  if (!response.ok) throw new Error(`status ${response.status} ${JSON.stringify(body)}`);
  if (!Array.isArray(body) || body[0]?.storage_key !== testKey) throw new Error("upsert did not return the row");
});

await check("read back value", async () => {
  const { response, body } = await rest(
    `/rest/v1/erp_sync_kv?select=storage_key,value&workspace_id=eq.${encodeURIComponent(workspace)}&storage_key=eq.${encodeURIComponent(testKey)}`,
  );
  if (!response.ok) throw new Error(`status ${response.status}`);
  if (body?.[0]?.value !== payload) throw new Error("stored value mismatch");
});

await check("batch upsert payroll-like keys", async () => {
  const now = Date.now();
  const rows = ["erp_employees_v1", "erp_payroll_v1", "erp_accounts_v3"].map((storage_key, index) => ({
    workspace_id: workspace,
    storage_key,
    value: JSON.stringify([{ id: `${storage_key}-1`, name: "صف اختبار", amount: "10" }]),
    updated_at_ms: now + index,
    updated_at: new Date(now + index).toISOString(),
  }));
  const { response, body } = await rest("/rest/v1/erp_sync_kv", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(rows),
  });
  if (!response.ok) throw new Error(`status ${response.status} ${JSON.stringify(body)}`);
  if (!Array.isArray(body) || body.length !== 3) throw new Error(`expected 3 rows, got ${JSON.stringify(body)}`);
  await rest(
    `/rest/v1/erp_sync_kv?workspace_id=eq.${encodeURIComponent(workspace)}&storage_key=in.(${rows.map((r) => r.storage_key).join(",")})`,
    { method: "DELETE" },
  );
});

await check("cors from temna.online", async () => {
  const response = await fetch(`${url}/rest/v1/erp_sync_kv?select=storage_key&limit=1`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Origin: "https://temna.online",
    },
  });
  if (!response.ok) throw new Error(`status ${response.status}`);
  const allow = response.headers.get("access-control-allow-origin");
  if (allow !== "*" && allow !== "https://temna.online") {
    throw new Error(`unexpected CORS origin ${allow}`);
  }
});

await check("reject non-erp key", async () => {
  const { response } = await rest("/rest/v1/erp_sync_kv", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify([
      {
        workspace_id: workspace,
        storage_key: "not_erp_key",
        value: "x",
        updated_at_ms: Date.now(),
      },
    ]),
  });
  if (response.ok) throw new Error("non-erp key should be rejected by RLS");
});

await check("delete probe row", async () => {
  const { response, text } = await rest(
    `/rest/v1/erp_sync_kv?workspace_id=eq.${encodeURIComponent(workspace)}&storage_key=eq.${encodeURIComponent(testKey)}`,
    { method: "DELETE" },
  );
  if (!response.ok) throw new Error(`status ${response.status} ${text}`);
});

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nAll live Supabase sync checks passed");
