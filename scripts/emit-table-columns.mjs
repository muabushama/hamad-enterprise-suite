/**
 * Parse 20270103* CREATE/ALTER column lists into src/lib/db/table-columns.json
 */
import fs from "node:fs";
import path from "node:path";

const dir = path.join(process.cwd(), "supabase", "migrations");
const files = fs
  .readdirSync(dir)
  .filter((f) => f.startsWith("20270103") && f.endsWith(".sql"))
  .sort();

const tables = new Map();

function ensure(name) {
  if (!tables.has(name)) tables.set(name, new Set());
  return tables.get(name);
}

function addCols(table, block) {
  const set = ensure(table);
  const re =
    /^\s+([a-z][a-z0-9_]*)\s+(text|uuid|boolean|integer|bigint|date|timestamptz|numeric|jsonb|time)\b/gim;
  let m;
  while ((m = re.exec(block))) set.add(m[1]);
}

for (const file of files) {
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  const createRe = /CREATE TABLE(?: IF NOT EXISTS)? public\.([a-z0-9_]+)\s*\(([\s\S]*?)\);/gi;
  let m;
  while ((m = createRe.exec(sql))) addCols(m[1], m[2]);
  const alterRe = /ALTER TABLE(?: IF EXISTS)? public\.([a-z0-9_]+)\s+([\s\S]*?);/gi;
  while ((m = alterRe.exec(sql))) {
    const table = m[1];
    const chunk = m[2];
    const addRe = /ADD COLUMN IF NOT EXISTS ([a-z][a-z0-9_]*)\s/gi;
    let a;
    while ((a = addRe.exec(chunk))) ensure(table).add(a[1]);
  }
}

const omitList = new Set([
  "extra",
  "settings",
  "layout",
  "labels",
  "image_url",
  "image_url_2",
  "pdf_url",
  "family_members",
  "custom_fields",
  "shipping",
  "access_scope",
  "permissions",
  "checklist",
  "members",
  "approval",
  "arrivals",
  "invoice_prep_snapshot",
  "transfer_lines",
  "activity_notes",
  "cells",
  "audit",
  "settings_snapshot",
]);

const out = {};
for (const [table, cols] of [...tables.entries()].sort()) {
  const columns = [...cols].sort();
  out[table] = {
    columns,
    list: columns.filter((c) => !omitList.has(c)),
  };
}

const dest = path.join(process.cwd(), "src", "lib", "db", "table-columns.json");
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${Object.keys(out).length} tables to ${dest}`);
