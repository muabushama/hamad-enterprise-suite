import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const payload = JSON.parse(readFileSync(resolve("scripts/_push-catalog-payload.json"), "utf8"));
const ts = Date.now();
const iso = new Date(ts).toISOString();
const keys = Object.keys(payload);

const values = keys.map((key) => {
  const json = JSON.stringify(payload[key]);
  return `  ('eltemna-group', '${key}', $json$${json}$json$, ${ts}, '${iso}'::timestamptz)`;
});

const sql = `-- Paste in Supabase SQL Editor
-- project: zqaujjvipypanhushgjw
-- workspace: eltemna-group
-- Replaces wipe sentinels with products, units, brands, supplier

insert into public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms, updated_at)
values
${values.join(",\n")}
on conflict (workspace_id, storage_key) do update set
  value = excluded.value,
  updated_at_ms = excluded.updated_at_ms,
  updated_at = excluded.updated_at;

select
  storage_key,
  case
    when jsonb_typeof(value::jsonb) = 'array' then jsonb_array_length(value::jsonb)
    else -1
  end as n,
  left(value, 120) as preview
from public.erp_sync_kv
where workspace_id = 'eltemna-group'
  and storage_key in (${keys.map((k) => `'${k}'`).join(", ")})
order by storage_key;
`;

writeFileSync(resolve("scripts/push-program-units.sql"), sql, "utf8");
console.log("wrote scripts/push-program-units.sql", Buffer.byteLength(sql), "bytes");
for (const key of keys) console.log(key, payload[key].length);
