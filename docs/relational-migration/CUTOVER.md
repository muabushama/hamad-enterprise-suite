# Relational cutover runbook

Executable procedure for project `zqaujjvipypanhushgjw`, workspace `eltemna-group`.

Do **not** publish `public_html` from this branch until the new frontend is verified.

## Preconditions

- Branch: `refactor/full-relational-database`
- Isolated validation: `npm test` (Docker Postgres mode `relational`)
- JWT must carry `workspace_id` / `workspace`. `erp_current_workspace()` has no hardcoded fallback.
- Password hashes live in `private.erp_auth_secrets` only.
- Database URL: `DATABASE_URL` or `SUPABASE_DB_PASSWORD` (pooler/direct). Do not commit it.
- The CLI/MCP session must belong to workspace **eltemna-group** / project `zqaujjvipypanhushgjw`. A login limited to another org cannot backup, freeze, or backfill this database.

## 1. Backup (mandatory)

```bash
node scripts/live/relational-cutover.mjs --step backup
```

This writes timestamped dumps under `docs/relational-migration/backups/` (gitignored):

- `schema.sql` — public/private schema
- `erp_sync_kv.json` — live KV snapshot for `eltemna-group`
- `verify.txt` — row counts before apply

Confirm the KV dump is non-empty before continuing.

## 2. Apply relational migrations

```bash
node scripts/live/relational-cutover.mjs --step migrate
```

Applies `supabase/migrations/20270103*.sql` in filename order. Live-safe `workspace_id` backfill uses `erp_sync_kv` then `eltemna-group`.

## 3. Archive KV, freeze writes, backfill

```bash
node scripts/live/relational-cutover.mjs --step etl
```

Order:

1. `erp_archive_sync_kv('eltemna-group')` copies every KV row to `erp_sync_kv_archive`.
2. `erp_set_kv_write_freeze(..., true, 'relational-cutover')` — **server-side** freeze; KV INSERT/UPDATE/DELETE raise `erp_kv_write_frozen`.
3. ETL from the backup JSON (`--allow-live`) into relational tables. Leftover-only `extra` JSONB. Child tables for invoice/journal/product lines.
4. Reconcile invoices, lots, journals, payroll, treasury, employees.

`erp_sync_kv` remains as a protected archive. Do not delete it.

## 4. Types and Edge Functions

```bash
node scripts/live/relational-cutover.mjs --step types
npx supabase functions deploy erp-access google-payroll ai-chat --project-ref zqaujjvipypanhushgjw
```

Do not publish `public_html`.

## 5. Verify

- Isolated: `npx vitest run src/test/relationalRepresentative.integration.test.ts src/test/relationalCutover.integration.test.ts src/test/relationalEtl.integration.test.ts`
- Live: `node scripts/live/relational-cutover.mjs --step verify`
- Browser: login, dashboard, POS last-unit, sales confirm, purchase post, attendance punch, payroll sheet. Measure requests, transferred bytes, navigation, initial load, realtime latency.

## Rollback (preserve new transactions)

1. Keep relational tables and every SQL transaction written after cutover.
2. Restore previous Edge Functions / frontend bundle if needed.
3. Unfreeze KV only if the old bundle must write KV again:

   `SELECT public.erp_set_kv_write_freeze('eltemna-group', false, 'rollback');`

4. Do **not** replay KV over relational rows. New POS/sales/finance RPCs stay on SQL.

## Out of scope

`public_html` publish, creating another Supabase project, deleting historical records.
