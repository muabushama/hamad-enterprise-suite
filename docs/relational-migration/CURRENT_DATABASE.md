# HAMAD ERP — Current Database Architecture

External architecture review of the Eltemna / HAMAD enterprise app. Target engine is **PostgreSQL on Supabase**, not MySQL. Business state today is a **workspace-scoped JSON document store** (`public.erp_sync_kv`) plus a thin set of operational SQL tables for POS stock locks, device login, Google OAuth, and employee chat.

**Do not treat this as a generic ERP schema.** The Vite client almost never reads the Lovable-era normalized tables. Screens load `erp_*` snapshots from an in-memory committed cache that hydrates from `erp_sync_kv`.

---

## 1. Scope and inspection

| Item | Value |
|---|---|
| Branch | `refactor/server-authoritative-storage` |
| Included in branch | In-memory ERP cache (`erpStorage` / `erpCommittedCache`), loading skeletons, POS atomic checkout RPC, CAS client with **legacy upsert fallback** |
| Uncommitted local work (not assumed applied) | CAS legacy upsert fallback; Button `asChild` Slot crash fix |
| This document | Documentation only. No application code, SQL, or deploy was changed while writing it. |

**How facts were obtained (honest):**

1. **Supabase Management API MCP** is authenticated to a **different org** and **cannot query** project `zqaujjvipypanhushgjw`. No table lists, advisors, or SQL from that MCP were used.
2. Generated `src/integrations/supabase/types.ts` is **stale** (Lovable-era only): tables `attendance`, `conversations`, `employees`, `leave_requests`, `messages`, `payroll`, `profiles`, `role_permissions`, `user_roles`; functions `has_role`, `get_my_employee_id`. It does **not** include `erp_sync_kv`, POS stock tables, device tables, or HR/inventory SQL.
3. **Live production** was inspected **read-only** on **2027-01-02** through the logged-in ERP app session (PostgREST), workspace `eltemna-group`:
   - `erp_sync_kv` returned **133 keys**, total payload **8,371,697** (JavaScript string length of `value`; UTF-8 is larger, ~9.1 MiB).
   - Table existence probed with `select('*', { count: 'exact', head: true })`. `erp_sync_kv` count = **133**.
   - These relations exist (no missing-relation error): `erp_stock_balances`, `erp_stock_applied_movements`, `erp_checkout_commits`, `employee_chat_conversations`, `employee_chat_messages`, `conversations`, `messages`, `user_roles`, `profiles`, `role_permissions`, `employees`, `attendance`, `leave_requests`, `payroll`, `chart_of_accounts`, `customers`, `suppliers`, `stock_movements`, `product_units`, `product_brands`, `product_catalog_entries`, `hr_departments`, `hr_work_shifts`, `hr_work_locations`, `hr_employee_profiles`, `hr_attendance_sessions`, `hr_task_definitions`, `hr_task_assignees`, `hr_policy_settings`, `inventory_transfer_batches`, `inventory_transfer_lines`, `journal_entries`.
   - Device / session / OAuth tables exist; client `SELECT` is denied by no-client RLS (empty error, not missing-relation).
   - Live `erp_sync_kv` has **no `revision` column** in client usage. Migration `20270102150000` is **GATED and not applied**. The client falls back to **legacy upsert**.
4. Column / PK / FK / index / RLS / function / trigger **definitions** come from `supabase/migrations/*.sql` (filenames cited). When a fact is from **migrations** vs **live REST**, that is stated.

No credentials, tokens, real names, phones, emails, tax numbers, salaries, password hashes, or map URLs are reproduced. Sample records below are **fake** (`P-ANON-1`, `EMP-ANON`, …).

---

## 2. Production identity

| Field | Value | Source |
|---|---|---|
| Supabase project ref | `zqaujjvipypanhushgjw` | App REST origin / env |
| PostgREST host | `https://zqaujjvipypanhushgjw.supabase.co` | Live REST |
| Workspace string | `eltemna-group` | `VITE_ERP_WORKSPACE_ID` default in `src/lib/cloudSync.ts`; edge `ERP_WORKSPACE_ID` |
| Engine | PostgreSQL (Supabase) | Migrations + REST |
| App branding | EL TEMNA GROUP / HAMAD ERP | Running UI |
| Tenant model | **One workspace string**, not a `tenants` table | Live KV PK + JWT claim (CAS gated) |

There is no MySQL instance in this architecture.

---

## 3. Architecture summary (KV-first dual schema)

HAMAD is a **dual schema**:

```
Vite screens  ──loadX()/saveX()──►  in-memory committed cache (erp_* JSON)
                      │
                      │ cloudSync Storage bridge + outbox
                      ▼
              public.erp_sync_kv   (workspace_id, storage_key) → value text
                      │
        POS checkout RPC (erp_pos_checkout) also writes
        erp_stock_balances / erp_stock_applied_movements / erp_checkout_commits
        and the same KV keys (invoices, movements, inventory, journal, treasury)
```

**Operational truth for commerce, HR, finance, warehouse, POS:** JSON blobs in `erp_sync_kv` for workspace `eltemna-group`.

**SQL tables from 2026-04 Lovable / “future sync” migrations** (`profiles`, `employees`, `chart_of_accounts`, `customers`, …) still exist in Postgres. The Vite client does **not** `select` them (exception: `user_roles` on the Supabase Auth login path; `employee_chat_*` for staff chat). They are a **second, unused model**.

**POS (live):** `erp_pos_checkout` is applied in production (`20270101220000`). It locks KV rows, decrements `erp_stock_balances` per `(workspace_id, sku)` with **no warehouse split**, and upserts invoice + stock + journal + treasury JSON.

**CAS (not live):** `revision` + `erp_kv_cas` (`20270102150000`, `20270102160000`) are **gated**. Production still **union-merges** JSON arrays on upsert (`20261206215000` + tombstone strip `20261224190000`). Direct table upsert remains the write path.

---

## 4. Existing PostgreSQL tables

Legend: **LIVE** = relation exists per 2027-01-02 REST probe. **MIGRATION** = columns/keys/RLS from the cited file. Group **(A)** is used by the Vite client or an edge function. Group **(B)** is defined (and live) but **not queried by the Vite client**.

### 4.A Live operational (app / edge)

#### `public.erp_sync_kv` — canonical document store

- **LIVE** count for `eltemna-group`: 133. **MIGRATION** `20260709120000_erp_cloud_sync_kv.sql`.
- **PK:** `(workspace_id, storage_key)`.
- **Columns (live, no `revision`):**

| Column | Type | Notes |
|---|---|---|
| `workspace_id` | `text` NOT NULL | Tenant string, e.g. `eltemna-group` |
| `storage_key` | `text` NOT NULL | `erp_*` key name |
| `value` | `text` NOT NULL DEFAULT `''` | JSON document as text |
| `updated_at_ms` | `bigint` NOT NULL | Epoch ms |
| `updated_at` | `timestamptz` NOT NULL | Server clock |

- **Index:** `erp_sync_kv_updated_idx` on `(workspace_id, updated_at_ms DESC)` (`20260709120000`).
- **Replica identity:** `FULL` (`20260709120000`, restated `20260830090247`).
- **Realtime:** added to `supabase_realtime` (`20260709120000` / `20260830090247`).
- **RLS:** enabled. Policy evolution in §5. Live: **anon revoked**; authenticated + JWT `app_role` `admin`/`hr`, or `employee` limited to attendance keys (`20261022120000`, restated `20261206213000`).
- **GATED column not in prod:** `revision bigint NOT NULL DEFAULT 0` (`20270102150000`).

#### `public.erp_stock_balances` — POS on-hand (LIVE)

- **MIGRATION** `20270101220000_erp_pos_checkout_atomic.sql`. **LIVE** existence confirmed.
- **PK:** `(workspace_id, sku)`.
- **Columns:** `workspace_id text`, `sku text`, `qty numeric NOT NULL DEFAULT 0 CHECK (qty >= 0)`, `side_a numeric NOT NULL DEFAULT 0 CHECK (>= 0)`, `side_b numeric NOT NULL DEFAULT 0 CHECK (>= 0)`, `updated_at timestamptz NOT NULL`.
- **No warehouse column** — one row per SKU for the whole workspace.
- **RLS:** enabled. `REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`. Policy `erp_stock_balances_read`: `SELECT` to `authenticated` when JWT `app_role` in (`admin`, `hr`). `GRANT SELECT` to `authenticated`.
- **Used by:** `erp_pos_checkout` / movement-delta trigger. Vite UI still computes qty from KV movements; it does not list this table in page loaders.

#### `public.erp_stock_applied_movements` — idempotent movement apply (LIVE)

- **MIGRATION** `20270101220000`. **LIVE**.
- **PK:** `(workspace_id, movement_id)`.
- **Columns:** `workspace_id text`, `movement_id text`, `sku text`, `qty_in numeric DEFAULT 0`, `qty_out numeric DEFAULT 0`, `ref_type text`, `ref_id text`.
- **Index:** `erp_stock_applied_ref_idx` on `(workspace_id, ref_type, ref_id)`.
- **RLS:** enabled. `REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`. **No SELECT policy** — client cannot read rows (empty/denied), unlike balances.

#### `public.erp_checkout_commits` — POS idempotency (LIVE)

- **MIGRATION** `20270101220000`. **LIVE**.
- **PK:** `(workspace_id, idempotency_key)`.
- **Unique index:** `erp_checkout_commits_invoice_idx` on `(workspace_id, invoice_id)`.
- **Columns:** `workspace_id text`, `idempotency_key text`, `invoice_id text`, `response jsonb`, `created_at timestamptz`.
- **RLS:** `erp_checkout_commits_read` SELECT for `admin`/`hr`. `GRANT SELECT` to `authenticated`.
- **Used by:** `src/lib/posCloudCheckout.ts` via `rpc('erp_pos_checkout')`.

#### `public.erp_employee_devices` / `erp_device_challenges` / `erp_access_sessions`

- **MIGRATION** `20261022120000_employee_device_access.sql`. **LIVE** (SELECT denied for the browser role).
- **Used by:** edge `supabase/functions/erp-access` with the service role. Not selected by Vite.

`erp_employee_devices`:

| Column | Type |
|---|---|
| `id` | `uuid` PK DEFAULT `gen_random_uuid()` |
| `employee_id` | `text` NOT NULL |
| `public_key` | `text` NOT NULL |
| `key_id` | `text` NOT NULL |
| `device_model`, `android_version`, `first_ip`, `last_ip` | `text` |
| `registered_at` | `timestamptz` NOT NULL DEFAULT `now()` |
| `last_login_at` | `timestamptz` |
| `status` | `text` NOT NULL DEFAULT `'active'` CHECK (`active` \| `revoked`) |

- **Unique partial index:** `erp_employee_devices_one_active` on `(employee_id) WHERE status = 'active'`.
- **Index:** `erp_employee_devices_employee_idx` on `(employee_id)`.

`erp_device_challenges`: `id uuid` PK, `employee_id text`, `action text` CHECK (`register` \| `login`), `nonce text`, `expires_at timestamptz`, `consumed_at timestamptz`, `public_key_thumbprint text`. Index `(employee_id, expires_at DESC)`.

`erp_access_sessions`: `id uuid` PK, `employee_id text`, `role text` CHECK (`admin` \| `hr` \| `employee`), `device_id uuid`, `refresh_token_hash text` NOT NULL, `expires_at timestamptz`, `revoked_at timestamptz`, `created_at timestamptz`. Partial index on `employee_id` where `revoked_at IS NULL`.

- **RLS:** enabled. `REVOKE ALL` from `anon`, `authenticated`. Policies `*_no_client` (`20261206213000`): `USING (false) WITH CHECK (false)`.

#### `public.google_oauth_tokens`

- **MIGRATION** `20260928010000_google_oauth_tokens.sql`. **LIVE** (client SELECT denied).
- **PK:** `workspace_id text`.
- **Columns:** `email text`, `account_name text`, `refresh_token text`, `access_token text`, `access_expires_at timestamptz`, `connected_at timestamptz`, `updated_at timestamptz`.
- **RLS:** enabled at create (no policies in that file). `20261206213000`: `REVOKE ALL` from `anon`/`authenticated`; policy `google_oauth_tokens_no_client` `USING (false)`.
- **Used by:** `supabase/functions/google-payroll` (service role). Refresh tokens never belong in the browser.

#### `public.employee_chat_conversations` / `employee_chat_messages`

- **MIGRATION** `20260524100000_employee_chat.sql`. **LIVE**. **Used by** `src/lib/employeeChatService.ts` (works with demo login; participant ids are **text**, not `auth.users`).

`employee_chat_conversations`: `id uuid` PK, `participant_a text`, `participant_b text`, `last_message text`, `last_message_at timestamptz`, `created_at timestamptz`, UNIQUE `(participant_a, participant_b)`.

`employee_chat_messages`: `id uuid` PK, `conversation_id uuid` FK → conversations ON DELETE CASCADE, `sender_id text`, `content text`, `read_at timestamptz`, `created_at timestamptz`. Index `idx_employee_chat_msg_conv` `(conversation_id, created_at)`. Messages on `supabase_realtime`.

- **RLS:** `employee_chat_conv_open` / `employee_chat_msg_open`: `FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)`. **Open to any client with the publishable key.**

#### `public.user_roles` (narrow Vite use)

- **MIGRATION** `20260413152317_6b17f541-ea2d-4be4-b522-6eddd2212691.sql`. **LIVE**.
- **PK:** `id uuid`. **UNIQUE** `(user_id, role)`. **FK:** `user_id` → `auth.users(id)` ON DELETE CASCADE.
- **Columns:** `role app_role NOT NULL DEFAULT 'employee'`.
- **Enum `app_role`:** `'admin' | 'manager' | 'accountant' | 'warehouse' | 'sales_rep' | 'employee'`. This enum is **not** the ERP JWT `app_role` (`admin` \| `hr` \| `employee`).
- **RLS:** admins manage all (`has_role(..., 'admin')`); users SELECT own rows.
- **Vite:** `src/hooks/useAuth.tsx` `from("user_roles").select("role")` on the **Supabase Auth** login path only.

#### `public.profiles` (auth trigger; not a business loader)

- **MIGRATION** `20260413152317`. **LIVE**.
- **PK:** `id uuid`. **UNIQUE FK:** `user_id` → `auth.users` ON DELETE CASCADE.
- **Columns:** `full_name text`, `full_name_en text`, `avatar_url text`, `phone text`, `created_at`, `updated_at`.
- **Trigger:** `on_auth_user_created` → `handle_new_user` inserts profile from `raw_user_meta_data->>'full_name'` or email.
- **Vite:** no `from("profiles")` in `src/`.

### 4.B Defined (LIVE) but unused by the Vite client

The following exist in production Postgres. **No** `src/**/*.ts(x)` `from("<table>")` except the §4.A exceptions. HAMAD HR/products/parties/finance screens read **KV keys**, not these tables.

#### Lovable HR (`20260413152317`)

**`employees`:** PK `id uuid`; `user_id` → `auth.users` ON DELETE SET NULL; UNIQUE `employee_code`; `full_name`, `full_name_en`, `department`, `job_title`, `hire_date`, `base_salary numeric(12,2)`, `allowances numeric(12,2)`, `phone`, `email`, `national_id`, `address`, `emergency_contact`, `bank_account`, `is_active`, `notes`, timestamps. RLS: admin ALL, manager SELECT, employee SELECT self (`auth.uid() = user_id`). Trigger `update_employees_updated_at`.

**`attendance`:** PK `id uuid`; FK `employee_id` → `employees` CASCADE; UNIQUE `(employee_id, date)`; `check_in/out timestamptz`; `status` CHECK (`present|absent|late|leave|holiday`); `notes`. RLS: admin ALL; employee SELECT/INSERT own via `get_my_employee_id()`.

**`leave_requests`:** PK `id uuid`; FK `employee_id` → `employees`; `leave_type` CHECK (`annual|sick|emergency|unpaid|other`); dates; `days`; `reason`; `status` CHECK (`pending|approved|rejected`); `approved_by` → `auth.users`. RLS: admin ALL; employee view/insert own.

**`payroll`:** PK `id uuid`; FK `employee_id`; UNIQUE `(employee_id, month, year)`; salary/allowance/overtime/bonus/deduction/insurance/tax/net `numeric`; `status` CHECK (`draft|calculated|approved|paid`); `paid_at`. RLS: admin/accountant ALL; employee SELECT own.

**`role_permissions`:** PK `id uuid`; UNIQUE `(role, module, screen)`; booleans `can_view/create/edit/delete/print/approve`. Seeded for `admin`, `employee`, `accountant`, `warehouse`, `sales_rep`. RLS: authenticated SELECT all; admin ALL. **The running app does not enforce this table**; module gates are `useAuth` + `hrStaffStorage` KV.

#### Chat (`20260413153305_f7d36186-517a-4e04-9a12-54e51a6315cb.sql`) — unused (replaced by `employee_chat_*`)

**`conversations`:** PK `id uuid`; `user1_id`, `user2_id` uuid; UNIQUE pair; `last_message`, timestamps. Indexes on each user. Realtime enabled. RLS: participant `auth.uid()`.

**`messages`:** PK `id uuid`; FK `conversation_id` → conversations CASCADE; `sender_id uuid`; `content`; `read_at`; `created_at`. Index `(conversation_id, created_at)`. Realtime. RLS: via conversation membership.

#### Extended HR / catalog / transfers (`20260416180000_erp_extended_hr_inventory.sql` + columns in `20260608150000`)

**`hr_departments`:** PK `id uuid`; `name`; `parent_id` FK self CASCADE; `created_at`. RLS: admin ALL, manager SELECT.

**`hr_work_shifts`:** PK `id uuid`; `name`; `start_time time`; `end_time time`; plus **`is_split boolean`**, **`start_time2`**, **`end_time2`** (`20260608150000`). RLS: admin ALL.

**`hr_work_locations`:** PK `id uuid`; `name`; `kind` CHECK (`warehouse|shop|office|other`); `warehouse_ref`; plus `address`, `lat`, `lng`, `radius_meters int` CHECK 1–5000, `single_punch`, `notes` (`20260608150000`). RLS: admin ALL, manager SELECT.

**`hr_employee_profiles`:** PK `id uuid`; UNIQUE `erp_employee_id text`; FKs `department_id`, `primary_work_location_id`, `default_attendance_location_id`, `shift_id`; `marital_status`, `has_dependents`, `family_members jsonb`, `assigned_warehouse_ref`, `meta jsonb`; plus `national_id`, `birth_date`, `gender` CHECK (`male|female`), `governorate`, `address`, `bank_name`, `iban` (`20260608150000`). Updated-at trigger.

**`hr_attendance_sessions`:** PK `id uuid`; UNIQUE `(erp_employee_id, session_date)`; `check_in/out time`; FKs location/shift; `holiday_double_pay`; `notes`. Index `idx_hr_attendance_emp_date`.

**`hr_task_definitions`:** PK `id uuid`; title/details/type; location FKs; `start_at`/`end_at`; `estimated_hours`; `status`; `assigned_by`.

**`hr_task_assignees`:** PK `(task_id, erp_employee_id)`; FK `task_id` CASCADE.

**`hr_policy_settings`:** PK `id integer` CHECK `id = 1`; `holiday_salary_multiplier`; `leave_requires_hr_approval`; `max_pending_leave_requests`. Seeded row `id=1`.

**`inventory_transfer_batches`:** PK `id uuid`; UNIQUE `batch_code`; `kind` CHECK (`internal|external`); `handed_by_erp_id`; `received_by_erp_id`; `notes`. RLS: admin or `warehouse` role ALL.

**`inventory_transfer_lines`:** PK `id uuid`; FK `batch_id` CASCADE; `item_name`; `qty numeric(14,3)`; `from_path`/`to_path`/`meta` jsonb. Index `idx_transfer_lines_batch`.

**`product_catalog_entries`:** PK `id uuid`; `sku`, `warehouse_sku`, `name_ar`, `brand`, unit fields, `supplier_codes jsonb`, `barcodes jsonb`, `min_qty_alert`, `image_url`, `pdf_url`, `description`, `sale_mode` CHECK (`final|assembly`), `assembly_spec jsonb`, `show_in_sales`, `category_path`, timestamps; plus pricing/tax/opening columns in `20260608150000` (`name_en`, `origin_country`, `product_type` CHECK `single|variant|combo`, sale/purchase/wholesale prices, `opening_qty`, …). Updated-at trigger. RLS: admin ALL, manager SELECT.

#### Chart of accounts (`20260523120000` + v4 `20260608120000` + v5 `20260613090000` + rollups `20260614101000` + v6 `20260617101500`)

**`chart_of_accounts`:** **PK `code text`**. FK `parent_code` → self ON DELETE SET NULL. Indexes: parent, `main_section`, `statement`.

| Column | Type | Introduced |
|---|---|---|
| `code` | `text` PK | v3 |
| `name`, `name_en` | `text` | v3 |
| `main_section` | CHECK `assets\|equity\|liabilities\|revenue\|expenses` | v3 |
| `account_type` | `text` DEFAULT `'asset'` | v3 |
| `nature` | CHECK `debit\|credit` | v3 |
| `balance` | `numeric(18,2)` | v3 |
| `is_system_account`, `is_active` | `boolean` | v3 |
| `system_role`, `account_category`, `cost_center`, `notes` | `text` | v3 |
| `schema_version` | `text` DEFAULT `'numeric-v3'` | v3; SQL later sets v4/v5/v6 on roots |
| `statement` | CHECK `financial_position\|income` | v4 |
| `is_locked`, `is_hidden` | `boolean` | v4 |
| `opening_balance` | `numeric(18,2)` | v4 |
| `report_group` | `text` | rollups / v6 |
| `report_sort` | `integer` | rollups / v6 |
| `created_at`, `updated_at` | `timestamptz` | v3 |

- **RLS:** authenticated SELECT all; admin or accountant ALL.
- **App:** does **not** query this table. Client chart is KV `erp_accounts_v3` seeded as **numeric-v7** (`src/lib/chartOfAccounts.ts`). Live KV `erp_accounts_v3` is **`[]`**.

#### Units / brands (`20260608150000_erp_entity_fields_expansion.sql`)

**`product_units`:** PK `id uuid`; `name`; `short_name`; `allow_fractions boolean`; `created_at`. RLS: admin ALL, manager SELECT.

**`product_brands`:** PK `id uuid`; `name`; `description`; `created_at`. Same RLS.

App uses KV `erp_product_units_v1` / `erp_product_brands_v2`.

#### Parties + SQL stock ledger (`20260613090000_accounting_flow_v5.sql`, constraint widen `20260617101500`)

**`customers`:** PK `id text`; `name`; `type`; `category`; `phone`; `email`; `currency` DEFAULT `'EGP'`; `tax_number`; `commercial_reg`; `opening_balance numeric(18,2)`; `credit_limit`; `salesperson`; `status` DEFAULT `'active'`; `data jsonb`; `created_at`.

**`suppliers`:** same pattern; `country`; `currency` DEFAULT `'USD'`.

**`stock_movements`:** PK `id text`; `sku`; `product_name`; `movement_date date`; `ref_type` CHECK (`purchase_invoice|purchase_return|sales_invoice|sales_return|adjustment|opening`) after v6; `ref_id`; `qty_in/out numeric(18,2)`; `note`; `created_at`. Index `idx_stock_movements_sku`.

- **RLS:** policies `customers_all` / `suppliers_all` / `stock_movements_all`: `FOR ALL USING (true) WITH CHECK (true)` — **no auth.uid() / workspace predicate** (if GRANTed, any Data API role with table rights can read/write all rows).

App uses KV `erp_customers_v1`, `erp_suppliers_v1`, `erp_stock_movements_v1`.

#### `public.journal_entries` (LIVE, incomplete in repo)

- **LIVE REST:** table exists.
- **Repo:** **no `CREATE TABLE journal_entries`**. Only `ALTER TABLE IF EXISTS public.journal_entries ADD COLUMN IF NOT EXISTS party_type / party_id / party_name` and index `idx_journal_entries_party` (`20260613090000`).
- Other columns/PK/RLS are **unknown from migrations**. App journals live in KV `erp_journal_entries_v3` (37 entries live).

---

## 5. RLS policies, functions, triggers (migrations; gated called out)

### 5.1 `erp_sync_kv` policy evolution (all MIGRATION)

| Migration | Policy / grant | Effect |
|---|---|---|
| `20260709120000` | `erp_sync_kv_anon_all` FOR ALL `USING (true)` | Open KV |
| `20260830090247` | Drop open policy; `erp_sync_kv_workspace_access` TO `anon, authenticated` if `workspace_id <> ''` and `storage_key LIKE 'erp_%'`; GRANT SELECT/INSERT/UPDATE to anon+auth | Still anonymous writes |
| `20261022120000` | **REVOKE ALL on `erp_sync_kv` FROM anon**; policy `erp_sync_kv_app_role_access` TO `authenticated`: admin/hr any key, **employee only** `erp_attendance_v2` and `erp_attendance_presence_v1` | Live production model |
| `20261206213000` | Recreate same app_role policy (jwt via `SELECT auth.jwt()`) | Live |
| `20270102150000` **GATED** | REVOKE INSERT/UPDATE from anon+auth; GRANT SELECT; clients must `erp_kv_cas` | **Not applied** |
| `20270102160000` **GATED** | REVOKE SELECT/DML from anon; CAS execute **authenticated only** | **Not applied** |

Live writes: authenticated JWT with `app_role` admin/hr (or employee attendance keys) **upsert the table directly**. Demo sessions without ERP JWT cannot legally write KV after anon revoke; they still attempt REST (publishable key) and rely on hydrate if a previous admin session populated the cache.

### 5.2 Empty overwrite, union-merge, tombstones (LIVE)

Functions/triggers from `20261206213000`, `20261206214500`, `20261206215000`, `20261224190000` (all **applied** unless noted):

- `erp_sync_kv_reject_empty_overwrite` **BEFORE UPDATE**: for protected keys (`erp_product_catalog_v1`, `erp_inventory_v1`, `erp_stock_movements_v1`, `erp_employees_v1`, `erp_customers_v1`, `erp_suppliers_v1`, `erp_product_locations_v1`, `erp_receipts_v1`, `erp_sales_invoice_rows_v1`, `erp_pos_invoice_rows_v1`, `erp_purchase_invoice_rows_v1`), empty `[]`/`{}`/`null`/blank **does not replace** a non-empty cloud value.
- Same function **union-merges** every `erp_*` JSON **array** (except tombstones) via `erp_jsonb_merge_object_arrays` (id/`sku`, keep higher `updatedAtMs`).
- Then `erp_jsonb_strip_tombstoned_ids` drops ids listed in `erp_sync_tombstones_v1`.
- `erp_sync_kv_protect_nonempty_delete` **BEFORE DELETE**: refuses delete of non-empty protected keys.

**GATED `20270102140000`:** would **drop the union-merge** (payload replace). Comment in that file records a live probe: pushing `[{id:A}]` over `[{id:A},{id:B}]` **kept both** — production still merges. **Not applied.**

### 5.3 POS checkout (LIVE — `20270101220000`)

| Object | Role |
|---|---|
| `erp_require_pos_checkout_auth()` | JWT `app_role` in `admin`/`hr`, or DB superuser |
| `erp_jsonb_text_array` / `erp_stock_alias_map` / `erp_canonical_sku` | Parse KV JSON; alias `warehouseSku`/`sku`/`id` |
| `erp_kv_lock` / `erp_kv_set` | `FOR UPDATE` lock + upsert KV (no `revision` in live signature) |
| `erp_jsonb_upsert_by_id` | Merge arrays by `id`/`sku` |
| `erp_stock_seed_sku` / `erp_stock_seed_workspace` | Seed balances from movements, else inventory, else catalog `openingQty` |
| `erp_stock_apply_movement_deltas` trigger | AFTER INSERT/UPDATE OF `value` on `erp_sync_kv` WHEN `storage_key = 'erp_stock_movements_v1'`; applies new movement ids; raises `INSUFFICIENT_STOCK` |
| `erp_inventory_apply_delta` | Adjust inventory snapshot qty |
| `erp_pos_checkout(workspace, idempotency_key, payload)` | **SECURITY DEFINER**. GRANT EXECUTE to `authenticated` only (not anon) |

Checkout locks KV keys: catalog, movements, inventory, sales invoices, POS invoices, journal, treasury. Writes invoice+stock+journal+treasury together. Idempotent via `erp_checkout_commits` and existing `sales_invoice` movements for that `refId`. Pair lines use `qty * piecesPerUnit * 2`. **No warehouse dimension.**

Caller: `src/lib/posCloudCheckout.ts`. Missing RPC → local `commitPosSale`.

### 5.4 CAS (GATED — not in production)

`20270102150000_erp_sync_kv_cas.sql`:

- Adds `revision`.
- BEFORE INSERT OR UPDATE trigger requires `erp.kv_write_mode` in (`cas`,`checkout`) or superuser, else `erp_kv_cas_required`.
- `erp_kv_cas(workspace, rows jsonb)` SECURITY DEFINER: compare `expected_revision`, commit or return conflict payloads.
- Original grant included **anon** execute (unsafe).

`20270102160000_erp_kv_cas_authz.sql` (also **gated**):

- `erp_require_kv_cas_auth`: session role `authenticated`, `app_role` in admin/hr/employee, JWT `workspace_id` must match.
- `erp_kv_cas_key_allowed`: employee → attendance keys only.
- REVOKE CAS from `anon`; GRANT to `authenticated` only.

**Client (`src/lib/kvCas.ts`):** `shouldUseLegacyKvWrite` is true when CAS is off, **revision column missing**, or no access token. `isKvCasUnavailableError` treats missing function / missing `revision` as fallback. **Live path = legacy upsert.** Uncommitted local work keeps that fallback.

### 5.5 Lovable helpers (`20260413152317`)

- `has_role(_user_id, _role)` SECURITY DEFINER — reads `user_roles`.
- `get_my_employee_id()` SECURITY DEFINER — `employees.user_id = auth.uid()`.
- `handle_new_user` + trigger `on_auth_user_created`.
- `update_updated_at_column`.

These gate **SQL tables**, not KV.

### 5.6 Edge functions (repo; not invoked while writing this doc)

**`erp-access`** (`supabase/functions/erp-access/index.ts`):

- Issues ERP JWT (`app_role` admin/hr/employee, `employee_id`, `device_id`, workspace). Access TTL 15 min; refresh 30 days.
- Reads **KV** `erp_employees_v1`, `erp_portal_logins_v1`, `erp_hr_staff_accounts_v1` via service role — **not** SQL `employees`.
- Device register/login challenges → `erp_device_challenges` / `erp_employee_devices` / `erp_access_sessions`.
- Workspace default `eltemna-group`.

**`ai-chat`:** GET = which LLM is configured; POST polishes/generates from **client-supplied facts**. Auth: ERP JWT. Rate limits 20 POST / 60 GET per minute. **No Postgres Q&A table.** Workspace env `eltemna-group`.

**`google-payroll`:** OAuth + Sheets push/pull. Stores tokens in `google_oauth_tokens`. Payroll numbers live in KV (`erp_google_payroll_*`, `erp_payroll_sync_log_v1`).

---

## 6. Complete `erp_sync_kv` inventory (LIVE production 2027-01-02)

**Method (LIVE REST):** `select storage_key, value` for `workspace_id = eltemna-group`, 133 rows. **Payload size** = JavaScript `String(value).length` (matches total **8,371,697**). Record counts = JSON array length or object key count. Field names = keys of the first object in an array, or object keys; empty arrays have no live fields (source types noted). **Consuming modules** from repo (`refactor/server-authoritative-storage` explore), not from SQL.

**Highlights:**

| Key | LIVE | Why it matters |
|---|---|---|
| `erp_payroll_sync_log_v1` | **22,901** rows / **3,888,147** chars (~46% of KV) | Google payroll diary; largest blob |
| `erp_product_catalog_v1` | **25** products / **1,239,753** chars | Master products; size implies embedded image data URLs |
| `erp_google_payroll_snapshots_v1` | **12** / **1,083,546** | Sheet snapshots |
| `erp_accounts_v3` | **`[]` (2 chars)** | Chart **not** stored in cloud; client seeds **numeric-v7** |
| `erp_journal_entries_v3` | **37** entries / 20,575 | Actual posted books |
| Many module keys | `[]` (2 chars) | Screens exist; no rows in prod |

### 6.1 Products / catalog / meta

| Key | Kind | n | Size | Fields (live or source) | Consumers | Notes |
|---|---|---|---:|---|---|---|
| `erp_product_catalog_v1` | array | 25 | 1,239,753 | `id,sku,brand,nameAr,nameEn,brandId,barcodes,saleMode,branchIds,brandPath,saleUnits,unitPiece,brandLinks,categoryId,comboLines,notForSale,openingQty,supplierId,barcodeType,minQtyAlert,productType,showInSales,subCategory,updatedAtMs` (+ `imageUrl`, `warehouseSku`, prices in type) | Products, POS, sales, purchases, warehouse, containers vision, AI index, checkout RPC | Checkout-protected |
| `erp_product_units_v1` | array | 23 | 3,210 | `id,name,shortName,updatedAtMs,piecesPerUnit,allowFractions` | Product units page, invoice unit pickers | |
| `erp_product_brands_v2` | array | 5 | 580 | `id,name,children,description` | Brands page, catalog | |
| `erp_product_brands_v1` | array | 0 | 2 | legacy | Migrated to v2 | Empty |
| `erp_categories_tree_v2` | array | 6 | 2,165 | `id,code,name,children,allowSubcategory` | Categories | |
| `erp_categories_tree_v1` | array | 2 | 280 | `id,sub1,sub2,color,notes,primary,itemCount` | Legacy | |
| `erp_origin_countries_v2` | array | 200 | 10,144 | `id,code,name` | Origins | ISO-style list |
| `erp_origin_countries_v1` | array | 4 | 160 | `id,name` | Legacy | |
| `erp_origin_countries_deleted_v1` | array | 1 | 8 | string ids | Origin deletes | |
| `erp_origin_countries_v1_migrated` | number | — | 1 | `1` | Flag | |
| `erp_side_kinds_v1` | array | 0 | 2 | `SideKind[]` | Pair/side labels | Empty |
| `erp_sales_groups_v2` | array | 13 | 1,340 | `id,name,active,sortOrder,priceField,updatedAtMs` | Sales groups / price lists | |
| `erp_sales_groups_v1` | array | 0 | 2 | | Legacy | Empty |
| `erp_products_all_view_v1` | scalar | — | 5 | `cards` | All products view pref | Browser-ish pref in KV |

### 6.2 Inventory / warehouse / stock

| Key | Kind | n | Size | Fields | Consumers | Notes |
|---|---|---|---:|---|---|---|
| `erp_inventory_v1` | array | 62 | 29,292 | `id,qty,name,unit,lotRef,minQty,origin,status,bayName,category,roomName,shelfName,columnName,receivedAt,productCode,updatedAtMs,warehouseCode,warehouseName` | Inventory, POS stock, checkout | Checkout-protected |
| `erp_stock_movements_v1` | array | 41 | 11,976 | `id,sku,date,note,qtyIn,refId,qtyOut,bayName,refType,roomName,salePrice,shelfName,columnName,productName,warehouseId,warehouseName` | Item card, qty, checkout trigger | Checkout-protected |
| `erp_sales_stock_holds_v1` | array | 21 | 4,669 | `id,qty,sku,lineId,createdAt,sessionId,productName` | POS cart / discount holds | Also **browser persist** |
| `erp_warehouses_structure_v1` | array | 9 | 5,424 | `id,code,name,type,used,year,notes,rooms,branchId,capacity,isActive,location,managerName,updatedAtMs` | Warehouse management | Rooms/bays nested |
| `erp_activity_branches_v1` | array | 4 | 681 | `id,code,name,isActive,location,updatedAtMs,warehouseIds` | Branches page, product `branchIds` | Location tags |
| `erp_warehouse_layouts_v1` | array | 4 | 138,149 | layout geometry (`doors,racks,zones,…`) | Slotting | Large CAD-ish JSON |
| `erp_product_locations_v1` | array | 13 | 3,389 | `id,qty,sku,name,binId,reason,layoutId,productId,updatedAt,updatedAtMs` | Placement | |
| `erp_location_history_v1` | array | 1 | 203 | `at,id,qty,sku,reason,toBinId,productId,updatedAtMs` | Placement history | |
| `erp_slotting_plans_v1` | array | 1 | 507 | `id,mode,score,status,layoutId,createdAt,placements,updatedAtMs` | Slotting | |
| `erp_slotting_rules_v1` | array | 0 | 2 | | | Empty |
| `erp_receipts_v1` | array | 5 | 1,819 | receipt rows | Warehouse receipts | |
| `erp_goods_receipts_v1` | array | 4 | 1,960 | `id,date,lines,status,employees,updatedAtMs,warehouseName,…` | Goods receipts | |
| `erp_dispatch_v1` | array | 0 | 2 | | Dispatch page | Empty |
| `erp_transfers_v1` | array | 2 | 681 | `by,id,qty,date,item,toBay,fromWarehouse,…` | Transfer page | |
| `erp_stocktake_v1` | array | 0 | 2 | | Stocktake | Empty |
| `erp_serials_v1` | array | 0 | 2 | | Serials redirected to inventory | Empty |
| `erp_serials_seed_purged_v1` | number | — | 1 | `1` | Seed purge flag | |

### 6.3 Sales / POS / purchases / parties

| Key | Kind | n | Size | Fields | Consumers | Notes |
|---|---|---|---:|---|---|---|
| `erp_sales_invoice_rows_v1` | array | 16 | 14,238 | invoice + `invoiceItems`, `channel`, payment splits | Sales invoices, ledgers, reports, checkout | Checkout-protected; overlaps POS |
| `erp_pos_invoice_rows_v1` | array | 17 | 14,125 | same shape, `channel=pos` | POS terminal, POS invoice list, checkout | Checkout-protected |
| `erp_sales_invoices_v1` | array | 49 | 10,383 | commercial summary `id,tax,date,paid,total,…` | Job cards / commercial reports | Duplicate of rows |
| `erp_pending_sales_v1` | array | 1 | 492 | same family as sales rows | Pending sales | |
| `erp_quotes_v1` | array | 5 | 3,115 | quote rows + `validUntil` | Quotes | |
| `erp_sales_returns_rows_v1` | array | 5 | 1,523 | return lines | Returns page, reports | |
| `erp_sales_returns_v1` | array | 6 | 778 | commercial return docs | `commercialStorage` | Duplicate |
| `erp_purchase_invoice_rows_v1` | array | 16 | 327,650 | purchase + items, FX, `invoiceKind` | Purchases, stock in, journal | Large (line attachments) |
| `erp_purchase_invoices_v1` | array | 16 | 5,231 | commercial purchase docs | Duplicate summary | |
| `erp_purchase_returns_rows_v1` | array | 0 | 2 | | | Empty |
| `erp_customers_v1` | array | 4 | 2,331 | `id,name,type,phone,…` (PII in live; omitted) | Parties, POS, ledgers | |
| `erp_suppliers_v1` | array | 9 | 7,701 | supplier master (PII in live) | Parties, purchases | |
| `erp_customer_suppliers_v1` | array | 1 | 905 | hybrid party | Customer-suppliers | |
| `erp_supplier_groups_v1` | array | 2 | 217 | `id,name,active,sortOrder,updatedAtMs` | Supplier groups | |
| `erp_installments_v1` | array | 1 | 333 | installment plan | Sales installments | |
| `erp_checks_v1` | array | 0 | 2 | | Checks page | Empty |
| `erp_promissory_notes_v1` | array | 1 | 348 | note + collection | Promissory notes | |
| `erp_payment_plans_v1` | array | 1 | 369 | plan + installments | Finance payment plans | |
| `erp_shipments_v1` | array | 1 | 317 | shipment | Purchases shipments | |
| `erp_customs_v1` | array | 0 | 2 | | Customs | Empty |
| `erp_lcs_v1` | array | 0 | 2 | | Letters of credit | Empty |
| `erp_landed_cost_calcs_v1` | array | 0 | 2 | | Landed cost | Empty |
| `erp_currency_rates_v1` | array | 1 | 166 | `code,name,…,buyRate,sellRate,centralRate` | Currency page | |
| `erp_pos_discount_requests_v1` | array | 0 | 2 | | POS extra discount (admin) | Empty |
| `erp_pos_walkin_removed_v1` | number | — | 1 | `1` | Walk-in customer flag | |

### 6.4 Finance

| Key | Kind | n | Size | Fields | Consumers | Notes |
|---|---|---|---:|---|---|---|
| `erp_accounts_v3` | array | **0** | **2** | Account type in `src/lib/accounts.ts` | Accounts tree, journals, reports | **Empty in prod → client seed numeric-v7** |
| `erp_accounts_schema` | scalar | — | 10 | `numeric-v7` | `accountsStorage` | |
| `erp_accounting_schema_version` | scalar | — | 10 | `numeric-v6` | Migration helper | Mismatch vs v7 seed |
| `erp_journal_entries_v3` | array | 37 | 20,575 | `id,date,lines,status,partyId,currency,createdAt,partyName,partyType,reference,description,exchangeRate,referenceType` | Journal, reports, POS | Checkout-protected |
| `erp_treasury_transactions_v1` | array | 26 | 5,124 | `by,id,date,type,amount,payVia,description,updatedAtMs` | Treasury, POS pay | Checkout-protected |
| `erp_accounting_governance_v2` | object | 7 | 1,118 | `vatRate,baseCurrency,enabledCurrencies,currencyRates,operationMap,costCenters,roleWorkflow` | Journal builders | `vatRate` unused (builders force 0) |
| `erp_accounting_closings_v1` | array | 1 | 451 | `id,balances,closeDate,closeType,createdAt,updatedAtMs` | Period lock | |
| `erp_accounting_audit_v1` | array | 307 | 217,357 | `at,by,id,after,action,entity,entityId` | Audit | Large |
| `erp_ops_audit_v1` | array | 49 | 16,514 | `at,by,id,action,module,summary,recordId,updatedAtMs` | Ops audit | |
| `erp_expenses_v1` | array | 0 | 2 | | Expenses page | Empty |

### 6.5 HR / payroll / Google sheets

| Key | Kind | n | Size | Fields | Consumers | Notes |
|---|---|---|---:|---|---|---|
| `erp_employees_v1` | array | 20 | 15,905 | employee master including `loginPasswordHash` (not sampled) | HR, erp-access | **Auth source for ERP login** |
| `erp_attendance_v2` | array | 223 | 121,907 | attendance sessions | Attendance pages; employee JWT may write | |
| `erp_attendance_presence_v1` | array | 10 | 2,345 | live presence | Today/presence | Employee-allowed KV |
| `erp_leaves_v1` | array | 11 | 3,924 | leave rows | Leaves | |
| `erp_hr_leave_types_v1` | array | 13 | 1,854 | leave type defs | Leave policy | |
| `erp_hr_policy_v1` | object | 5 | 4,164 | multipliers, holidays | Policy page | |
| `erp_hr_shifts_v1` | array | 3 | 384 | shifts | Shifts | |
| `erp_departments_v1` | array | 26 | 2,398 | `id,name,parentId,updatedAtMs` | Departments tree | |
| `erp_hr_work_locations_v1` | array | 7 | 1,815 | geo punch locations | Locations, attendance | lat/lng present in live — **not copied here** |
| `erp_hr_staff_accounts_v1` | array | 4 | 3,106 | HR logins + **`loginPassword` / hash** | erp-access, admin accounts | Sensitive |
| `erp_hr_tasks_v1` | array | 24 | 43,117 | tasks | HR tasks | |
| `erp_hr_task_categories_v1` | array | 5 | 641 | | Task categories | |
| `erp_hr_task_notifications_v1` | array | 115 | 27,497 | | Task notifications | |
| `erp_hr_kpi_reviews_v1` | array | 1 | 218 | KPI review | KPIs | |
| `erp_hr_time_allowance_v1` | array | 1 | 63 | extra hours | Allowance | |
| `erp_hr_purged_employee_ids_v1` | object | 3 | 697 | purged ids | HR purge | |
| `erp_hr_reset_v20261001` | number | — | 1 | `1` | Wipe flag | |
| `erp_kpi_board_view_v1` | scalar | — | 5 | `cards` | KPI board pref | |
| `erp_portal_logins_v1` | array | 0 | 2 | | Portal / erp-access | Empty |
| `erp_performance_adjustments_v1` | array | 0 | 2 | | | Empty |
| `erp_payroll_v1` | array | 19 | 51,063 | sheet rows | Payroll page | |
| `erp_payroll_runs_v1` | object | 5 | 140,426 | period keys | Islam/payroll-2 engine | |
| `erp_payroll_sync_log_v1` | array | **22,901** | **3,888,147** | `at,periodKey,source,action,newVersion,detail,updatedAtMs` | Google sync diary | **Dominant KV cost** |
| `erp_payroll_sheet_layout_v1` | array | 32 | 3,920 | columns | Sheet layout | Deferred sync |
| `erp_payroll_sheet_removed_v1` | object | 5 | 613 | removed ids by period | | |
| `erp_payroll_column_labels_v1` | object | 32 | 1,020 | Arabic labels | | |
| `erp_payroll_live_employees_v1` | object | 2 | 1,975 | `v,items` | Live sheet cache | Bulky, not outboxed |
| `erp_payroll_commission_v2` | object | 5 | 8,143 | by period | Commission | |
| `erp_payroll_commission_v1` | array | 0 | 2 | | Legacy | Empty |
| `erp_payroll_annual_incentives_v2` | object | 2 | 5,423 | `2026,default` | Annual | |
| `erp_payroll_annual_incentives_v1` | array | 0 | 2 | | | Empty |
| `erp_payroll_annual_pool_v1` | array | 0 | 2 | | | Empty |
| `erp_payroll_custom_items_v1` | array | 1 | 207 | custom pay items | | |
| `erp_payroll_debts_v1` | array | 7 | 2,162 | debts | Debts page | |
| `erp_payroll_advance_requests_v1` | array | 7 | 3,094 | advances | Advances | |
| `erp_payroll_auto_2026-08` | array | 0 | 2 | | Auto-run marker | Empty |
| `erp_payroll_auto_2026-09` | array | 0 | 2 | | Auto-run marker | Empty |
| `erp_payroll_auto_2026-10` | array | 0 | 2 | | Auto-run marker | Empty |
| `erp_payroll_auto_2026-11` | number | — | 1 | `1` | Auto-run done | |
| `erp_payroll_auto_2026-12` | number | — | 1 | `1` | Auto-run done | |
| `erp_payroll_auto_2027-01` | number | — | 1 | `1` | Auto-run done | |
| `erp_google_payroll_v1` | object | 4 | 535,374 | periods `2027-01`…`2026-10` | Google payroll | |
| `erp_google_payroll_snapshots_v1` | array | **12** | **1,083,546** | `at,id,rows,reason,totals,periodKey,updatedAtMs,spreadsheetId` | Snapshots | |
| `erp_google_payroll_live_v1` | object | 161 | 122,399 | `period:employeeId` cells | Live grid | Employee ids not listed |
| `erp_google_payroll_audit_v1` | array | 12 | 3,805 | sync audit | | |
| `erp_google_payroll_settings_v1` | object | 9 | 358 | connection flags (email/url **not copied**) | Google link page | |
| `erp_google_payroll_wiped_sheets_v1` | array | 1 | 48 | sheet ids | Browser persist also | |
| `erp_google_payroll_reset_v20261003` | number | — | 1 | `1` | Flag | |
| `erp_google_payroll_reset_push_v20261003` | scalar | — | 4 | `done` | Flag | |
| `erp_salary_repair_v1` | scalar | — | 24 | timestamp | One-off repair | |
| `erp_employee_chat_v1` | object | 2 | 626 | `conversations,messages` | KV mirror; SQL chat is primary for live send | |
| `erp_contracts_v1` | array | 0 | 2 | | Legal contracts | Empty |
| `erp_contract_renewal_alerts_sent` | array | 58 | 581 | string ids | Alert dedupe | |
| `erp_complaints_v1` | array | 0 | 2 | | Tickets | Empty |
| `erp_suggestions_v1` | array | 0 | 2 | | Suggestions | Empty |

### 6.6 Containers / ops / misc

| Key | Kind | n | Size | Fields | Consumers | Notes |
|---|---|---|---:|---|---|---|
| `erp_container_types_v1` | array | 6 | 1,768 | ISO-ish dimensions | Container types | |
| `erp_container_shipments_v1` | array | 1 | 832 | shipment + lines | Container shipments | |
| `erp_container_plans_v1` | array | 0 | 2 | | Load plans | Empty |
| `erp_notifications_v1` | array | 758 | 120,544 | `id,read,time,type,title,message,updatedAtMs` | Bell | Large |
| `erp_legal_cases_v2` | array | 0 | 2 | | Legal cases | Empty |
| `erp_maintenance_jobs_v2` | array | 0 | 2 | | Job cards | Empty |
| `erp_maintenance_v1` | array | 0 | 2 | | Maintenance page | Empty |
| `erp_assets_v1` | array | 0 | 2 | | Assets | Empty |
| `erp_real_estate_v1` | array | 0 | 2 | | Real estate | Empty |
| `erp_mindmap_layout_v1` | scalar | — | 10 | `horizontal` | Accounts treemap pref | |
| `erp_login_remember_v1` | scalar | — | 0 | empty | Should not be a cloud key | |
| `erp_sync_tombstones_v1` | object | 46 | 57,837 | map of storage_key → deleted ids | cloudSyncMerge | Delete authority |

**133 keys accounted for.** Sum of sizes = **8,371,697**.

### 6.7 Anonymized representative records (fake only)

These are **illustrative shapes**, not production rows.

**Product** (`erp_product_catalog_v1`):

```json
{
  "id": "P-ANON-1",
  "sku": "SKU-ANON-1",
  "warehouseSku": "WH-SKU-ANON-1",
  "nameAr": "صنف تجريبي",
  "nameEn": "Anon part",
  "unitPiece": "قطعة",
  "saleUnits": [{ "unitName": "قطعة", "piecesPerUnit": 1 }],
  "openingQty": 10,
  "showInSales": true,
  "productType": "single",
  "updatedAtMs": 1790000000000
}
```

**Inventory row** (`erp_inventory_v1`):

```json
{
  "id": "INV-ANON-1",
  "productCode": "SKU-ANON-1",
  "name": "صنف تجريبي",
  "qty": 8,
  "unit": "قطعة",
  "warehouseCode": "WH-ANON",
  "warehouseName": "مخزن تجريبي",
  "roomName": "R1",
  "bayName": "B1",
  "shelfName": "S1",
  "status": "active",
  "updatedAtMs": 1790000000000
}
```

**Stock movement** (`erp_stock_movements_v1`):

```json
{
  "id": "SM-ANON-1",
  "sku": "SKU-ANON-1",
  "productName": "صنف تجريبي",
  "date": "2026-12-01",
  "refType": "sales_invoice",
  "refId": "POS-ANON-1",
  "qtyIn": 0,
  "qtyOut": 2,
  "warehouseId": "WH-ANON",
  "note": "عميل تجريبي"
}
```

**Sales invoice** (`erp_sales_invoice_rows_v1`):

```json
{
  "id": "INV-ANON-1",
  "customerId": "C-ANON-1",
  "customer": "عميل تجريبي",
  "type": "cash",
  "subtotal": 1000,
  "discount": 0,
  "tax": 0,
  "amount": 1000,
  "date": "2026-12-01",
  "status": "confirmed",
  "channel": "sales",
  "invoiceItems": [
    { "sku": "SKU-ANON-1", "productId": "P-ANON-1", "name": "صنف تجريبي", "qty": 2, "unit": "قطعة", "price": 500, "total": 1000 }
  ]
}
```

**POS invoice** (`erp_pos_invoice_rows_v1`): same as sales with `"channel": "pos"`, `"paymentMethod": "cash"`, `"id": "POS-ANON-1"`.

**Purchase invoice** (`erp_purchase_invoice_rows_v1`):

```json
{
  "id": "PINV-ANON-1",
  "supplierId": "S-ANON-1",
  "supplier": "مورد تجريبي",
  "currency": "USD",
  "exchangeRate": 50,
  "subtotalEGP": 5000,
  "tax": 0,
  "amountEGP": 5000,
  "date": "2026-11-15",
  "invoiceKind": "import",
  "confirmed": true,
  "items": [{ "sku": "SKU-ANON-1", "name": "صنف تجريبي", "qty": 20, "unit": "قطعة" }]
}
```

**Journal entry** (`erp_journal_entries_v3`):

```json
{
  "id": "JE-ANON-1",
  "date": "2026-12-01",
  "description": "فاتورة بيع - عميل تجريبي",
  "reference": "POS-ANON-1",
  "referenceType": "sales_invoice",
  "status": "posted",
  "partyType": "customer",
  "partyId": "C-ANON-1",
  "partyName": "عميل تجريبي",
  "lines": [
    { "accountCode": "142", "accountName": "حسابات العملاء", "debit": 1000, "credit": 0 },
    { "accountCode": "41", "accountName": "مبيعات", "debit": 0, "credit": 1000 }
  ]
}
```

**Employee** (`erp_employees_v1`) — **no hash / email / phone / salary**:

```json
{
  "id": "EMP-ANON",
  "name": "موظف تجريبي",
  "department": "مخزن",
  "position": "أمين مخزن",
  "status": "active",
  "joinDate": "2024-01-01",
  "shiftId": "SH-ANON",
  "workLocationIds": ["WL-ANON"]
}
```

**Attendance** (`erp_attendance_v2`):

```json
{
  "id": "ATT-ANON-1",
  "employeeId": "EMP-ANON",
  "name": "موظف تجريبي",
  "date": "2026-12-01",
  "status": "present",
  "checkIn": "08:05",
  "checkOut": "17:02",
  "workLocationId": "WL-ANON"
}
```

**Customer / supplier:** `{ "id": "C-ANON-1", "name": "عميل تجريبي", "type": "company", "status": "active", "openingBalance": 0 }` / `{ "id": "S-ANON-1", "name": "مورد تجريبي", "status": "active", "currency": "USD" }` — phones, emails, tax numbers, map URLs omitted.

**Activity branch / warehouse:**

```json
{ "id": "BR-ANON", "code": "BR99", "name": "فرع تجريبي", "isActive": true, "warehouseIds": ["WH-ANON"] }
```

```json
{ "id": "WH-ANON", "code": "WH99", "name": "مخزن تجريبي", "type": "main", "isActive": true, "branchId": "BR-ANON", "rooms": [] }
```

**Treasury tx:** `{ "id": "TX-ANON-1", "date": "2026-12-01", "type": "in", "amount": "1,000 ج.م", "payVia": "cash", "description": "تحصيل فاتورة POS-ANON-1", "by": "نقطة البيع" }`.

---

## 7. Existing normalized tables vs KV (duplicate sources)

| Domain | SQL table(s) | KV key(s) the app uses | Status |
|---|---|---|---|
| Workspace documents | `erp_sync_kv` | all `erp_*` | **Authoritative** |
| POS on-hand | `erp_stock_balances` | derived from `erp_stock_movements_v1` + inventory + catalog opening | Dual: RPC uses SQL; UI uses KV |
| Chart of accounts | `chart_of_accounts` (numeric-v3…v6) | `erp_accounts_v3` empty + client **numeric-v7** seed | SQL unused; cloud empty |
| Journals | `journal_entries` (no CREATE in repo) | `erp_journal_entries_v3` (37) | KV |
| Customers / suppliers | `customers`, `suppliers` | `erp_customers_v1`, `erp_suppliers_v1`, `erp_customer_suppliers_v1` | KV; SQL RLS open |
| Stock ledger | `stock_movements` | `erp_stock_movements_v1` | KV + POS apply table |
| Products | `product_catalog_entries` | `erp_product_catalog_v1` | KV |
| Units / brands | `product_units`, `product_brands` | `erp_product_units_v1`, `erp_product_brands_v2` | KV |
| Employees / attendance / payroll | `employees`, `attendance`, `leave_requests`, `payroll`, `hr_*` | `erp_employees_v1`, `erp_attendance_v2`, `erp_leaves_v1`, `erp_payroll_*` | KV; erp-access reads KV |
| Transfers | `inventory_transfer_batches/lines` | `erp_transfers_v1` | KV |
| Permissions | `role_permissions`, enum `app_role` | `useAuth` + `erp_hr_staff_accounts_v1` | SQL unused for screens |
| Chat | `conversations`/`messages` (`auth.uid`) | `employee_chat_*` SQL + `erp_employee_chat_v1` | Employee-chat SQL |
| Login | `auth.users` + `user_roles` | ERP JWT from `erp-access` over KV hashes; demo session | Three auth stacks |
| Sales vs POS invoices | — | **two keys**, same row type | POS also upserted into sales rows |
| Sales rows vs commercial docs | — | `erp_sales_invoice_rows_v1` vs `erp_sales_invoices_v1` | Duplicate |
| Purchases | — | `erp_purchase_invoice_rows_v1` vs `erp_purchase_invoices_v1` | Duplicate |
| Returns | — | `_rows_v1` vs commercial `_v1` | Duplicate |
| Google payroll | `google_oauth_tokens` | `erp_google_payroll_*` + 22k sync log | Tokens SQL; numbers KV |

---

## 8. Domain relationships as the app actually implements them

There is **no FK graph in KV**. Links are string ids inside JSON.

```
ActivityBranch.warehouseIds[] ──► Warehouse.id
Product.branchIds[]           ──► ActivityBranch.id   (tag, not a stock pool)
Product.sku / warehouseSku / id  (aliases of one SKU)
Inventory.productCode         ──► Product sku/id
StockMovement.sku             ──► same aliases
StockHold.sku                 ──► same aliases
Invoice.invoiceItems[].sku/productId ──► Product
Invoice.customerId            ──► Customer.id  (or POS walk-in)
Purchase.supplierId/supplierIds[] ──► Supplier
Journal.partyId + partyType   ──► Customer | Supplier
Journal.lines[].accountCode   ──► Account.code (client seed if KV empty)
Employee.departmentId         ──► Department.id
Employee.shiftId              ──► Shift.id
Employee.workLocationIds[]    ──► WorkLocation.id
Attendance.employeeId         ──► Employee.id
Warehouse.branchId            ──► ActivityBranch.id
```

**Shared inventory (as implemented):** there is **no `sharedInventory` flag**. Quantity is **company-wide by SKU aliases**. Warehouse and activity-branch are **location tags** on inventory/movement rows. `getItemQty(sku, warehouseId?)` only splits if a caller passes `warehouseId`. POS RPC balances are `(workspace, sku)` only.

**Units:** each product carries `saleUnits[]` with `piecesPerUnit`. POS RPC converts to pieces; some local deduct paths use line qty (pair = 2×) **without** `piecesPerUnit` — known mismatch.

**Invoices:** operational documents are `erp_sales_invoice_rows_v1` / `erp_pos_invoice_rows_v1` / `erp_purchase_invoice_rows_v1`. POS `commitPosSale` / RPC upsert **both** POS and sales keys with `channel`.

**Finance:** live party balances are computed from journal + party `openingBalance`, not from SQL `customers.balance`.

**Employees:** `erp_employees_v1` is the staff master **and** the password-hash source for `erp-access`. SQL `employees` is unused.

**App routes (`src/App.tsx`):** `/login`; dashboard; **sales** (invoices, pending, quotes, returns, installments, checks, promissory, customer ledger); **POS** (`/sales/pos`, invoices, discounts, customers); **parties**; **products** (all/form/card/units/brands/origins/categories/sales-groups); **purchases** (local/import, shipments, customs, LCs, landed, currency); **warehouse** (inventory, receipts, goods-receipts, dispatch, transfer, item-card, management, branches, slotting, tree, placement, stocktake); **finance** (treasury, accounts, expenses, reports, commercial-reports, journal, payment-plans, treemap); **HR** (employees, shifts, departments, holidays, attendance, locations, leaves, payroll, google-sheets, tasks, KPIs); **containers**; **AI**; **legal**; **ops** (tickets, suggestions, maintenance, assets, realestate, messages, admin audit/settings).

---

## 9. Stock calculation and accounting rules (from source)

### Stock

From `src/lib/stockMovementsStorage.ts` and `src/lib/salesHoldStorage.ts`:

```
onHand(sku [, warehouseId]) =
  if any movements for SKU aliases (and warehouse if given):
      max(0, Σ qtyIn − qtyOut)
  else:
      max(0, Σ inventory.qty  OR  catalog.openingQty)

held(sku)     = Σ erp_sales_stock_holds_v1.qty   (case-insensitive sku)
sellable(sku) = max(0, onHand − held)            // POS / assertSalesStockAvailable

getAvailableQty(sku) = getItemQty(sku)           // does NOT subtract holds
```

POS UI uses `getSellableQty` (`posLiveStock.ts`).

**RPC remaining** after checkout = `erp_stock_balances.qty` (pieces, sides a/b). Holds are **not** a SQL table; last-unit races between devices are closed by the RPC lock, not by KV holds.

Unplaced qty: inventory rows whose bay/shelf is empty / `غير محدد` / `شرطة` (`placementLocation.ts`). Purchases write unplaced unless `placeImmediately`.

### Accounting

- Live `erp_accounts_v3` = `[]`. `loadAccounts()` **writes the numeric-v7 seed** into cache/KV when empty (`accountsStorage.ts`). SQL chart stays on older numeric-v3…v6 and is unused.
- Live journals: **37** posted/draft rows in `erp_journal_entries_v3`.
- VAT: `createSalesInvoiceJournal` / `createPurchaseInvoiceJournal` set **`tax = 0`** (“الضريبة ملغاة من النظام”) even though governance default `vatRate` is 0.14.
- `validateJournalLines`: no empty lines, accounts exist, no negatives, no debit+credit on one line, **Σ debit = Σ credit**.
- Cash/bank cannot go negative on posted entries; period lock via closings.

Typical postings (`journalEntries.ts` / `buildPosSaleAccounting`):

| Event | Debit | Credit |
|---|---|---|
| Sale | 142 customers (net) | 41 sales; 422 discount |
| COGS | 51 | 1411 inventory |
| Receipt / POS cash | 1461 cash or 1462 bank | 142 |
| Purchase | 511 (or 1412 import) | 321 suppliers |
| Goods receipt | 1411 | 511/1412 |

**POS local** `commitPosSale`: persist invoice → `applySalesInvoiceStock` → sales+COGS+receipt journals → treasury row. **POS cloud:** same payload into `erp_pos_checkout`, which writes those KV keys atomically.

---

## 10. Auth, permissions, workspace isolation

Three stacks:

| Stack | Storage | Roles | KV writes |
|---|---|---|---|
| **Demo session** | `erp_demo_session` (sessionStorage) | local admin/HR/employee | **No ERP JWT.** After anon revoke, PostgREST writes should fail; UI still runs on cache |
| **ERP JWT** | `erp_access_jwt` / `erp_refresh_token` | JWT `app_role`: `admin` \| `hr` \| `employee` | Live KV RLS. Employee: **only** `erp_attendance_v2`, `erp_attendance_presence_v1`. Device bind via `erp_employee_devices` |
| **supabase.auth** | Auth cookies | SQL `user_roles.app_role` enum (admin/manager/accountant/…) | `useAuth` last resort; not the HAMAD staff path |

Workspace is the string **`eltemna-group`**, not an FK. Isolation = that string on every KV row + (gated) JWT `workspace_id` match.

`anon` is the PostgREST role for the publishable key, **not** an app role. **Revoked on `erp_sync_kv`** (`20261022120000`).

Permissions on screens: admin = all; HR = `erp_hr_staff_accounts_v1.permissions`; employee = portal/attendance. SQL `role_permissions` is unused.

Staff passwords live **inside KV JSON** (`loginPasswordHash`; HR staff also has a `loginPassword` field in the live shape). Edge `erp-access` uses the service role to read them.

---

## 11. Read, write, cache, realtime (erpStorage, outbox, tombstones, hydrate, postgres_changes, CAS fallback)

**Committed cache** (`erpCommittedCache.ts`): `Map` keyed `workspace::storage_key`. Sources: `server` | `pending` | `local`.

**`erpStorage.ts`:** business `erp_*` datasets are **memory-only** after set/hydrate. `localStorage` keeps auth, prefs, drafts, outbox, **tombstones**, **stock holds**, schema version flags, wipe/reset flags.

**Bridge** (`installStorageCloudBridge` in `cloudSync.ts`): `localStorage.getItem/setItem` for business keys hits the cache, queues `erp_cloud_sync_outbox_v1`, and **removes** the disk copy.

**Hydrate:** `initializeCloudSync` → full `pullCloudData(true)` → set `erp_authority_epoch_v1` → flush outbox. UI gates on `erp-cloud-hydrate` / skeletons.

**Pull:** incremental `updated_at_ms > last_seen`; periodic full reconcile. Apply: tombstones first; wipe sentinel `{_wiped:true}`; server-authoritative except pending newer timestamps; live union for movements+inventory.

**Push:** debounce 200 ms (stock 40 ms). Direct **upsert** on `erp_sync_kv` while CAS is unavailable. Server trigger **union-merges** arrays (resurrects ids unless tombstoned).

**Realtime:** channel `erp-sync-${workspaceId}`; `postgres_changes` on `erp_sync_kv` + broadcast `sync`; `BroadcastChannel('erp-cloud-sync-v1')` across tabs.

**CAS fallback (`kvCas.ts`):** if no `revision` column / no `erp_kv_cas` / no token → **legacy upsert**. That is **production today**. Checkout-protected keys rebase onto server on conflict so POS RPC is not overwritten.

**Tombstones:** `erp_sync_tombstones_v1` `{ [storageKey]: { [id]: deletedAtMs } }` on disk and in KV (46 key maps live).

---

## 12. Remaining browser business dependencies

After the cache change, these still affect operations if the tab dies or hydrate lags:

1. **`erp_sales_stock_holds_v1`** — POS cart holds (local) + `POSDISC-` discount holds (synced subset).
2. **`erp_sync_tombstones_v1`** — delete authority until cloud strip runs.
3. **Outbox** — pending `set`/`remove`; bulky payroll keys are **not** outboxed.
4. **`erp_product_catalog_last_good_v1`** — local last-good catalog (not a cloud key).
5. **IndexedDB `erp-durable-backup-v1`** — skipped for syncable keys after authority epoch; pre-epoch devices can restore stale JSON.
6. **Flags:** system wipe, demo cleared, HR/products/Google reset, `erp_authority_epoch_v1`.
7. **ERP JWT / refresh / demo session** — login, not datasets.
8. Direct `localStorage.getItem` call sites still exist; they work via the prototype bridge but can flash empty before hydrate.

Refresh **before** a successful pull (epoch set) leaves business data **gone from disk by design**; pages wait on hydrate skeletons.

---

## 13. Architectural problems (concrete)

1. **KV document store as the general ledger, inventory, HR, and catalog** — no FKs, no row-level constraints, 8.4M chars in 133 rows, one of which is a 22,901-row payroll log.
2. **Dual unused SQL schema** — Lovable tables + `chart_of_accounts` + `customers`/`suppliers`/`stock_movements` exist and are LIVE, but Vite ignores them. Two models will diverge the moment anything writes SQL.
3. **`erp_accounts_v3` empty in prod** while 37 journals post against codes from a **client-side numeric-v7 seed**. Cloud has no chart; each browser re-seeds.
4. **Union-merge on every array upsert** still live — deleted rows come back without a matching tombstone (`20270102140000` gated).
5. **CAS / `revision` not applied** — last-writer + merge, not compare-and-swap. Concurrent catalog/invoice edits can resurrect or reorder. Client already contains fallback so deploying JS alone does not enable CAS.
6. **POS authority is only half-moved:** RPC + `erp_stock_balances` are live, but UI qty still reads KV movements; holds are browser+KV; RPC ignores warehouse and holds.
7. **piecesPerUnit mismatch** — SQL checkout converts units to pieces; some local stock deducts line qty.
8. **Shared inventory vs location tags** — SKU is global; warehouse/branch filters are optional. Easy to think stock is per-warehouse when POS is not.
9. **Duplicate invoice keys** (sales rows vs POS rows vs commercial summaries; returns twice).
10. **Catalog 25 products / 1.24M chars** — images (and purchase PDFs) in JSON. Hydrate and realtime payloads are huge.
11. **`employee_chat_*` RLS `USING (true)` for anon** — any holder of the publishable key can read/write chat.
12. **`customers`/`suppliers`/`stock_movements` policies `USING (true)`** — dangerous if GRANTed to Data API roles.
13. **Passwords in KV** — `erp_employees_v1.loginPasswordHash` and live `erp_hr_staff_accounts_v1.loginPassword` field. Service-role edge function is the real IdP.
14. **Three auth systems** (demo, ERP JWT, supabase.auth) with two different `app_role` enumerations.
15. **Workspace is a string** — no tenant table; isolation is convention + RLS on JWT claims (CAS workspace check not live).
16. **`types.ts` stale** — generated client types hide the real schema from tooling.
17. **`journal_entries` SQL table has no CREATE in repo** — live relation with unknown extra columns.
18. **Anon revoke vs demo login** — cashiers on demo session cannot be server-authoritative; POS RPC requires admin/hr JWT.
19. **Notifications 758 + accounting audit 307 + payroll log 22,901** grow without archival.
20. **SECURITY DEFINER** helpers (`has_role`, gated `erp_kv_cas`, `erp_pos_checkout`) — checkout is intentionally definer; gated CAS needed the authz patch to stop anon writes.

---

## 14. Proposed core ER diagram

This is the **target relational model**, not the current KV blobs. Warehouse remains a location; **stock_balances stay per (workspace, sku)** to match live POS RPC unless a later decision splits warehouses.

```mermaid
erDiagram
  WORKSPACE ||--o{ ACTIVITY_BRANCH : has
  WORKSPACE ||--o{ WAREHOUSE : has
  WORKSPACE ||--o{ PRODUCT : has
  WORKSPACE ||--o{ PARTY : has
  WORKSPACE ||--o{ ACCOUNT : has
  WORKSPACE ||--o{ EMPLOYEE : has
  WORKSPACE ||--o{ STOCK_BALANCE : has

  ACTIVITY_BRANCH ||--o{ WAREHOUSE : locates
  WAREHOUSE }o--o{ PRODUCT : tags

  PRODUCT ||--o{ PRODUCT_SALE_UNIT : sells_as
  PRODUCT ||--o{ INVOICE_LINE : appears_on
  PRODUCT ||--o{ STOCK_MOVEMENT : moves
  PRODUCT ||--|| STOCK_BALANCE : on_hand

  PARTY ||--o{ INVOICE : buys_or_sells
  PARTY ||--o{ JOURNAL_ENTRY : party

  INVOICE ||--|{ INVOICE_LINE : contains
  INVOICE ||--o{ STOCK_MOVEMENT : posts
  INVOICE ||--o{ JOURNAL_ENTRY : books

  JOURNAL_ENTRY ||--|{ JOURNAL_LINE : splits
  ACCOUNT ||--o{ JOURNAL_LINE : posted_to

  EMPLOYEE ||--o{ ATTENDANCE : punches

  WORKSPACE {
    text id PK
    text name
  }
  ACTIVITY_BRANCH {
    text id PK
    text workspace_id FK
    text code
    text name
  }
  WAREHOUSE {
    text id PK
    text workspace_id FK
    text branch_id FK
    text code
    text name
  }
  PRODUCT {
    text id PK
    text workspace_id FK
    text sku UK
    text warehouse_sku
    text name_ar
    numeric opening_qty
  }
  PRODUCT_SALE_UNIT {
    text product_id FK
    text unit_name
    numeric pieces_per_unit
  }
  PARTY {
    text id PK
    text workspace_id FK
    text kind
    text name
    numeric opening_balance
  }
  INVOICE {
    text id PK
    text workspace_id FK
    text channel
    text party_id FK
    date doc_date
    numeric subtotal
    numeric tax
    text status
  }
  INVOICE_LINE {
    text id PK
    text invoice_id FK
    text product_id FK
    text sku
    numeric qty
    text unit
    numeric pieces_per_unit
    numeric price
  }
  STOCK_MOVEMENT {
    text id PK
    text workspace_id FK
    text sku
    text product_id FK
    text ref_type
    text ref_id
    numeric qty_in
    numeric qty_out
    text warehouse_id FK
  }
  STOCK_BALANCE {
    text workspace_id PK
    text sku PK
    numeric qty
    numeric side_a
    numeric side_b
  }
  ACCOUNT {
    text workspace_id PK
    text code PK
    text name
    text parent_code
    text nature
  }
  JOURNAL_ENTRY {
    text id PK
    text workspace_id FK
    date entry_date
    text reference
    text reference_type
    text party_id FK
    text status
  }
  JOURNAL_LINE {
    text id PK
    text entry_id FK
    text account_code FK
    numeric debit
    numeric credit
  }
  EMPLOYEE {
    text id PK
    text workspace_id FK
    text name
    text department_id
    text status
  }
  ATTENDANCE {
    text id PK
    text employee_id FK
    date session_date
    text status
  }
```

**Migration implication:** replace `erp_sync_kv` arrays with these tables (plus payroll/Google as a bounded subsystem), keep `erp_pos_checkout` writing **rows** instead of JSON, and stop seeding the chart only in the browser.

---

*Generated for architecture review. Inspection date 2027-01-02. No secrets included.*
