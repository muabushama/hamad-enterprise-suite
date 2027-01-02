import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcPath = path.join(root, "docs/relational-migration/PROPOSED_SCHEMA.sql");
const outPath = path.join(root, "supabase/migrations/20270103020000_erp_relational_tables.sql");
const src = fs.readFileSync(srcPath, "utf8");

const reuseStart = src.indexOf("-- 2.1 erp_stock_balances");
const tablesStart = src.indexOf("-- KV: erp_activity_branches_v1");
const rlsStart = src.indexOf("-- 5. RLS");
if (reuseStart < 0 || tablesStart < 0 || rlsStart < 0) {
  throw new Error("could not locate schema slices");
}

let reuse = src.slice(reuseStart, tablesStart);
let tables = src.slice(tablesStart, rlsStart);

function patch(sql) {
  return sql
    .replace(/ text NOT NULL DEFAULT 'eltemna-group'/g, " text NOT NULL")
    .replace(/ ON DELETE SET NULL/g, " ON DELETE RESTRICT")
    .replace(/\n  login_password_hash text,/g, "")
    .replace(/Password-hash source for erp-access\. /g, "")
    .replace(
      /Passwords for erp-access — not for the browser\./g,
      "Permissions live here; password hashes live in private.erp_auth_secrets.",
    )
    .replace(
      /extra = employeeId, loginEmail, loginPasswordHash\. Used by erp-access\./g,
      "No client credentials. Portal hashes live in private.erp_auth_secrets.",
    )
    .replace(/\n  inner jsonb/g, "\n  inner_units jsonb");
}

reuse = patch(reuse);
tables = patch(tables);

const header = `-- Generated from docs/relational-migration/PROPOSED_SCHEMA.sql with mandatory corrections.
-- No workspace default, composite FKs use ON DELETE RESTRICT, no public password hashes.
-- Do not apply to production.

`;

fs.writeFileSync(outPath, header + reuse + tables);
console.log("wrote", outPath, "bytes", fs.statSync(outPath).size);
