# ERP KV CAS authorization rollout

Gated. Do not apply SQL or publish `public_html` until this sequence is authorized.

These objects are **not** on production yet: `20270102140000` (payload-replace), `20270102150000` (CAS revisions), `20270102160000` (CAS authz). Apply them together with the matching static build.

## What changes

- `erp_kv_cas` stays `SECURITY DEFINER` so authenticated clients can write without table `INSERT`/`UPDATE`.
- `anon` loses `EXECUTE` on `erp_kv_cas` and `SELECT` on `erp_sync_kv`.
- Callers must present an ERP access JWT (`role=authenticated`, `app_role` in `admin|hr|employee`) whose `workspace_id` matches the RPC workspace.
- Key permissions match existing RLS: admin/hr any `erp_*` key; employee only attendance keys.
- Unauthorized CAS raises `42501` **before** row locks, so conflict JSON cannot leak another tenant’s payload.
- `erp_pos_checkout` is unchanged and remains the atomic stock/financial writer for POS. Admin/HR generic CAS of catalog/invoices/inventory stays available for existing screens.

## Compatibility

| Client | Before SQL | After SQL, old JS | After SQL, new JS |
| --- | --- | --- | --- |
| Open desktop tab (admin/hr, logged in) | Anon KV writes still work on live DB | CAS `42501`; outbox retries until refresh | JWT CAS + workspace claim |
| Open tab, no ERP session | Anon writes | Writes fail; local cache only | Must log in |
| Mobile WebView / stored `public_html` | Same as desktop | Same 42501 until the new bundle loads | Same as new desktop |
| Employee JWT | Anon could write any key via definer CAS | Attendance-only; other keys `erp_kv_cas_forbidden` | Same, by design |
| POS last-unit checkout | `erp_pos_checkout` + admin/hr JWT | Unchanged | Unchanged |

ERP access tokens minted **before** the `erp-access` workspace claim will fail CAS workspace checks until refresh (15-minute access TTL) or re-login.

## Backups (before SQL)

1. Supabase physical/PITR backup, or `pg_dump` of `public.erp_sync_kv`, `erp_stock_balances`, `erp_stock_applied_movements`, `erp_checkout_commits`, and the four `erp_kv_*` / trigger functions.
2. Copy the live `public_html` bundle aside (`public_html.bak-<date>`).
3. Record current function ACLs: `\df+ erp_kv_cas`, `\dp erp_sync_kv`.

## Order of operations (when authorized)

1. **Deploy `erp-access`** so login/refresh JWTs include `workspace_id` (`eltemna-group`). Do not apply Postgres yet.
2. **Publish the new `public_html` build** (this branch). Open tabs keep old JS until reload; they continue using live (pre-CAS) SQL until step 4.
3. **Wait** until access tokens refresh (≤ 15 minutes) or require re-login. Confirm a logged-in admin request to `/rest/v1/rpc/erp_kv_cas` still 404/PGRST202 (function not live).
4. **Apply SQL in one window**, still not a merge to `eltemna` unless that is the deploy branch:
   - `20270102140000_erp_sync_kv_payload_replace.sql`
   - `20270102150000_erp_sync_kv_cas.sql`
   - `20270102160000_erp_kv_cas_authz.sql`
5. **Smoke** on a logged-in admin session: create a non-stock row (customer/invoice), confirm it lands; POS last-unit still exclusive; an anonymous REST `erp_kv_cas` call returns `42501`.
6. **Ask remaining open tabs and mobile clients to reload** (hard refresh / reopen WebView). Stale JS will fail writes until reload; it cannot bypass CAS.

Do not apply these migrations to production in this change. Do not merge `eltemna` here.

## Rollback

1. Restore previous `public_html`.
2. Restore `erp_kv_cas` + grants from `20270102150000` (or drop CAS entirely and restore the `20270102140000` trigger plus table `INSERT`/`UPDATE` if CAS must be removed).
3. `GRANT EXECUTE ON FUNCTION public.erp_kv_cas(text, jsonb) TO authenticated;` only — do **not** re-grant `anon` unless deliberately reverting this security fix.
4. Restore `erp-access` if the workspace claim must be dropped.
5. PITR / dump restore of `erp_sync_kv` if payloads were written incorrectly.

Isolated verification of this patch used a throwaway Docker Postgres 16 database, not workspace `eltemna-group`.
