import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const env = Object.fromEntries(
  readFileSync(resolve(process.cwd(), ".env"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")];
    }),
);

const db = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const WORKSPACE = env.VITE_ERP_WORKSPACE_ID || "eltemna-group";
const payload = JSON.parse(readFileSync(resolve(process.cwd(), "scripts/_push-catalog-payload.json"), "utf8"));

function count(value) {
  try {
    const parsed = JSON.parse(value || "null");
    if (Array.isArray(parsed)) return parsed.length;
    if (parsed && typeof parsed === "object") return Object.keys(parsed).length;
  } catch {
    /* ignore */
  }
  return -1;
}

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

function shortErr(error) {
  const msg = String(error?.message || error || "");
  if (msg.includes("522")) return "522 origin timeout";
  return msg.slice(0, 180);
}

async function withRetry(label, fn, tries = 40) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      const wait = Math.min(20000, 2000 + i * 1000);
      console.warn(`retry ${i + 1}/${tries} ${label}: ${shortErr(error)} (wait ${wait}ms)`);
      await sleep(wait);
    }
  }
  throw last;
}

async function fetchValue(key) {
  const { data, error } = await db
    .from("erp_sync_kv")
    .select("storage_key,value,updated_at_ms")
    .eq("workspace_id", WORKSPACE)
    .eq("storage_key", key)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function upsert(storageKey, value) {
  const updatedAtMs = Date.now();
  const { error } = await db.from("erp_sync_kv").upsert(
    {
      workspace_id: WORKSPACE,
      storage_key: storageKey,
      value,
      updated_at_ms: updatedAtMs,
      updated_at: new Date(updatedAtMs).toISOString(),
    },
    { onConflict: "workspace_id,storage_key" },
  );
  if (error) throw error;
}

const keys = Object.keys(payload);
for (const key of keys) {
  const value = JSON.stringify(payload[key]);
  await withRetry(`upsert ${key}`, () => upsert(key, value));
  console.log(`pushed ${key} n=${payload[key].length}`);
}

const after = {};
for (const key of keys) {
  const row = await withRetry(`verify ${key}`, () => fetchValue(key));
  const names = (() => {
    try {
      const parsed = JSON.parse(row?.value || "[]");
      return Array.isArray(parsed) ? parsed.map((x) => x.nameAr || x.name || x.id) : [];
    } catch {
      return [];
    }
  })();
  after[key] = { n: count(row?.value), names, wiped: String(row?.value || "").includes("_wiped") };
}

console.log(JSON.stringify({ after }, null, 2));
for (const key of keys) {
  if (after[key].wiped) throw new Error(`${key} still wiped`);
  if (after[key].n !== payload[key].length) throw new Error(`${key} count mismatch ${after[key].n}`);
}
console.log("catalog/units/brands/suppliers pushed to cloud kv");
