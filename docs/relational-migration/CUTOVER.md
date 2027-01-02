# Relational cutover runbook

**Stop before production apply.** This branch does not run production SQL, ETL against live `erp_sync_kv`, Edge Function deploy, or `public_html` publish.

## Preconditions

- Branch: `refactor/full-relational-database`
- Isolated validation: Docker Postgres via `src/test/isolatedErpPostgres.ts` mode `relational` (live KV + POS checkout migrations, then `20270103*`; gated CAS `20270102150000` / `20270102160000` **not** applied)
- JWT must carry `workspace_id` / `workspace`. `erp_current_workspace()` has no hardcoded fallback.
- Password hashes live in `private.erp_auth_secrets` only.

## Backup

1. Snapshot production Postgres (schema + `erp_sync_kv` + POS/stock tables + `google_oauth_tokens` + chat + devices).
2. Copy the live static bundle aside (`public_html.bak-<date>`).
3. Export `erp_sync_kv` for `eltemna-group` to an **isolated** JSON file. Never write that dump back to production from ETL.

## Isolated apply (this branch)

1. `npm test` (includes schema, ETL, cutover integration when Docker is available).
2. `node --experimental-vm-modules scripts/metrics/isolated-relational-metrics.mjs` — writes `docs/relational-migration/METRICS.json`.
3. `npm run build` then zip `dist/` as `docs/relational-migration/public_html.zip` (artifact only; do not publish).
4. ETL: `node scripts/etl/kv-to-relational.mjs --database postgres://127.0.0.1:... --file snapshot.json --workspace eltemna-group`  
   The script refuses non-localhost hosts.

## Coordinated production cutover (later, gated)

1. Write-freeze UI (maintenance banner) so clients stop calling KV.
2. Take a fresh KV dump; run delta ETL on a **staging** clone first; inspect `erp_migration_exceptions`.
3. Apply `20270103*` migrations to production **only after explicit approval**.
4. Deploy Edge Functions (`erp-access`, `google-payroll`, `ai-chat`) and the new frontend in the same window.
5. Unfreeze. Confirm login JWT includes `workspace_id`, `app_role`, `permissions`.
6. Confirm POS last-unit checkout, sales confirm, purchase post, attendance self-only.

## Rollback

- Keep new SQL transactions; do not drop relational tables.
- Restore previous `public_html` and previous Edge Functions.
- Do **not** replay KV over relational rows. If rollback is required, route the old bundle back to `erp_sync_kv` only if that table was left intact and no relational RPC wrote over it.
- Relational RPCs must stay gated until the new bundle is live.

## Out of scope

Production migrations, production ETL, Edge deploy, `public_html` publish, cashier-shift feature, UI redesign, gated KV CAS.
