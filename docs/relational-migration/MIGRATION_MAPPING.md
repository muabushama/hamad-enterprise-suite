# HAMAD ERP — Migration Mapping

Architecture review only. **Do not apply SQL, change app code, or deploy.**

Sources matched exactly (inspection 2027-01-02, workspace `eltemna-group`, project `zqaujjvipypanhushgjw`):

- `docs/relational-migration/CURRENT_DATABASE.md` — live 133 `erp_sync_kv` keys, 8,371,697 chars, dual-schema architecture
- `docs/relational-migration/PROPOSED_SCHEMA.sql` — target tables, `chart_of_accounts` ALTER, RPCs
- `src/lib/erpStorage.ts`, `cloudSync.ts`, `erpCommittedCache.ts`, `posCloudCheckout.ts`, `journalEntries.ts`, `stockMovementsStorage.ts`
- `src/App.tsx` routes

Engine is **PostgreSQL on Supabase**. There is no MySQL in this architecture. UI, business functionality, and static `public_html` Vite deploy stay as they are. This document maps current storage onto the proposed schema; it does not redesign screens.

---

## 1. Transition strategy

### 1.1 What the client does today

Screens never `select` business SQL. They call `loadX()` / `saveX()` which:

1. Read/write a **whole JSON array or object** (`localStorage.getItem` / `setItem` of keys such as `erp_sales_invoice_rows_v1`).
2. Hit the **Storage prototype bridge** (`installStorageCloudBridge` in `cloudSync.ts`). For `isBusinessDatasetKey` keys, `getItem` returns the in-memory committed cache; `setItem` puts the **entire JSON blob** into `erpCommittedCache` (`Map` keyed `eltemna-group::<storage_key>`), removes the disk copy, and queues `erp_cloud_sync_outbox_v1`.
3. `initializeCloudSync` does a **full hydrate**: `pullCloudData(true)` selects every `erp_sync_kv` row for the workspace (~8.4M chars / 133 keys), applies tombstones, then sets `erp_authority_epoch_v1`. UI waits on `erp-cloud-hydrate` / skeletons.
4. Writes are **whole-array upserts** on `erp_sync_kv` (`workspace_id, storage_key`). Production has **no `revision` column**; `kvCas.ts` falls back to legacy upsert. Server trigger **union-merges** JSON arrays (id/`sku`, higher `updatedAtMs`) then strips `erp_sync_tombstones_v1`.
5. Realtime is `postgres_changes` on **the entire** `erp_sync_kv` row for `workspace_id=eq.eltemna-group`, plus broadcast `sync` and `BroadcastChannel('erp-cloud-sync-v1')`. Polling still does a **180s full reconcile** (600s on mobile).
6. Financial and inventory **orchestration is client-side**: `commitPosSale` (local) persists invoice → `applySalesInvoiceStock` → sales+COGS+receipt journals → treasury. Cloud POS already calls `rpc('erp_pos_checkout')` (`posCloudCheckout.ts`) but the live RPC still **upserts the same KV blobs** and returns `kv_rows` for `adoptAuthoritativeCloudRows`. Sales confirm, purchase post, goods receipt, journal post, stock adjust, and attendance punch still compose multiple `saveX` calls in the browser.
7. Duplicate authority: commercial summaries (`erp_sales_invoices_v1` vs rows), POS+sales invoice keys, KV movements vs `erp_stock_balances`, empty `erp_accounts_v3` vs client numeric-v7 seed vs unused SQL `chart_of_accounts`.

`erpStorage.ts` already keeps JWT, prefs, drafts, outbox, tombstones, and POS holds on disk. After cutover those exceptions remain; **business datasets must not**.

### 1.2 Target shape

Typed PostgREST queries (`from('erp_invoices').select(...).eq('workspace_id', ws).eq('id', id)`) and **transactional RPCs**. One invoice table, one party table, one GL (`chart_of_accounts` + `erp_journal_*`). Stock on-hand stays `(workspace_id, sku)` on `erp_stock_balances`. Warehouse/branch remain **location tags**.

Must eliminate:

| Eliminate | Replacement |
|---|---|
| Business KV snapshot sync (`erp_sync_kv` upsert of whole arrays) | Row upsert / RPC; freeze then drop KV later |
| Persistent browser business datasets | JWT / refresh / demo session, view prefs, drafts, outbox-until-phase-3 only |
| Full ERP hydration (`pullCloudData(true)` of 133 keys) | Per-table list/detail queries; no catalog dump on every navigation |
| Whole-array updates (`saveSalesInvoiceRows(all)`) | Insert/update one row (+ lines) |
| Workspace-wide KV subscription + 180s full pull | `postgres_changes` **per table** filtered `workspace_id`; invalidate React Query keys |
| Client-side financial/inventory orchestration | RPCs listed below |
| Duplicate authoritative sources | Drop commercial summary keys; unify invoices; one party; one GL; **ignore Lovable unused SQL** (do not migrate into them) |

**RPCs that own transactions** (proposed `SECURITY DEFINER`, `GRANT EXECUTE TO authenticated` only):

| RPC | Replaces client composition |
|---|---|
| `erp_pos_checkout(p_workspace_id, p_idempotency_key, p_payload)` | `commitPosSale` + live KV checkout. **Retarget body**: write `erp_invoices` (`channel=pos`), lines, movements, balances, journals, treasury. **Stop** `erp_kv_set` / `kv_rows`. Keep live **signature**. Idempotency stays `erp_checkout_commits`. |
| `erp_confirm_sales_invoice(p_workspace, p_invoice_id, p_payload)` | Sales confirm + `applySalesInvoiceStock` + sales journals |
| `erp_post_purchase_invoice(p_workspace, p_invoice_id, p_payload)` | Purchase confirm + stock-in movements |
| `erp_receive_goods(p_workspace, p_receipt_id, p_payload)` | Goods receipt + GR movements |
| `erp_post_journal(p_entry_id)` | `validateJournalLines` + period lock + cash-not-negative |
| `erp_adjust_stock(p_workspace, p_sku, p_qty_in, p_qty_out, p_note, p_payload)` | Manual/opening/stocktake movement |
| `erp_punch_attendance(p_workspace, p_payload)` | Attendance + presence (employee JWT allowed for self) |

Master-data CRUD (products, parties, warehouses, HR policy, …) is PostgREST upsert on the row table, not an RPC, unless a later review adds one.

### 1.3 Phases (UI frozen)

**Phase 0 — keep KV (today).** No schema apply. Document only.

**Phase 1 — dual-write via repositories.** Introduce `src/lib/repos/*` that wrap current `loadX`/`saveX`. On write: SQL row upsert **and** existing KV `saveX` (so other tabs/devices on old builds still hydrate). POS/checkout RPCs still return `kv_rows` until phase 3. Do not change routes or components beyond swapping the storage import.

**Phase 2 — read SQL with KV fallback.** `loadX` becomes `select` + if empty/error, parse committed cache / KV. Lists are paged (`doc_date`, `id`). Detail is `eq('id', …)`. Hydrate gate becomes “auth + first query of this screen”, not full workspace dump. Realtime: subscribe the six tables in §6, still keep KV channel until freeze.

**Phase 3 — freeze KV.** Stop client upserts to `erp_sync_kv`. Rewrite live `erp_pos_checkout` body (same args) so it **does not** write KV. Outbox for business keys is a no-op. `erp_sync_kv` table remains for rollback; no new business keys. Tombstone map is no longer written.

**Phase 4 — delete the bridge.** Remove `installStorageCloudBridge` business path, `erpCommittedCache` business Map, 180s full pull, `postgres_changes` on `erp_sync_kv`, durable backup of syncable keys, `kvCas` business writes. Browser persist stays JWT/prefs/drafts (`isBrowserPersistKey`). Static `public_html` deploy is still `vite build` — no SSR.

Preserve: every `App.tsx` route, Arabic copy, POS cart UX, ERP JWT (`erp-access`), demo session (local-only, cannot be server-authoritative after anon revoke). Do not redesign UI.

### 1.4 Replacement cache and realtime

`App.tsx` already mounts `QueryClientProvider`. Use **React Query** (or a thin hydrate-aware hook with the same key shape) keyed:

```
[table, workspace_id, id?]           // row
[table, workspace_id, 'list', filters]  // list
['erp_stock_balances', workspace_id, sku]
['erp_journal_reports', workspace_id, period]
```

**Invalidate:** list key on insert; row key on update/delete; `erp_stock_balances` (+ item-card qty) on any movement/checkout; journal report keys on `erp_post_journal` / POS/sales/purchase RPCs; attendance list on punch.

**Realtime (only these, filter `workspace_id=eq.${workspace}`):**

- `erp_invoices`
- `erp_stock_movements`
- `erp_stock_balances`
- `erp_journal_entries`
- `erp_attendance`
- `erp_notifications`

No subscription to `erp_sync_kv`, no 180s full pull, no catalog dump on navigation. POS remaining-qty broadcast becomes a `erp_stock_balances` UPDATE payload (sku + qty), not a KV key list.

`erp_ai_learning` is optional. AI assistant keeps edge `ai-chat` (client-supplied facts). Facts after cutover are **SQL aggregates** (invoice totals, on-hand, attendance counts), not a KV dump.

---

## 2. Identifier mapping

Keep **business string ids**. Do not generate uuid PKs for HAMAD rows. Workspace is the string `eltemna-group` (JWT `workspace_id` / `erp_current_workspace()`), not a `tenants` table.

| Entity | Live id shape | SQL PK | Notes |
|---|---|---|---|
| Workspace | `eltemna-group` | `workspace_id text` on every table | Same string as `VITE_ERP_WORKSPACE_ID` / edge `ERP_WORKSPACE_ID` |
| Product | `id` (e.g. `P-ANON-1`) | `(workspace_id, erp_products.id)` | **SKU aliases:** `sku`, `warehouse_sku`, `id` are the same SKU family. Unique index on `(workspace_id, sku)` WHERE sku not null and not deleted. Movements/holds/lines resolve via `stockSkuKeys()` equivalent: match `sku` OR `warehouse_sku` OR `id`. Canonical on-hand key for `erp_stock_balances.sku` = catalog `sku` if set else `warehouse_sku` else `id` (same as live `erp_canonical_sku` / alias map). |
| Party | `C-*` customers; `SUP-*` / `S-*` suppliers; hybrid own id | `(workspace_id, erp_parties.id)` | `kind` = `customer` \| `supplier` \| `hybrid`. Keep the live string; do not rewrite `S-` to `SUP-`. |
| Employee | `EMP-*` | `(workspace_id, erp_employees.id)` | Auth source for `erp-access` |
| Sales invoice | `INV-*` | `(workspace_id, erp_invoices.id)` | `channel=sales`, `doc_kind=invoice` |
| POS invoice | `POS-*` | same table | `channel=pos`. Live `commitPosSale` / RPC also upserts the same row into **both** `erp_pos_invoice_rows_v1` and `erp_sales_invoice_rows_v1` with `channel`. **Unify in `erp_invoices.channel`.** If the **same id** exists in both keys, **prefer POS** (`channel=pos`), keep **one** row. |
| Quote / pending | quote / pending ids | same table | `doc_kind=quote` \| `pending` |
| Purchase invoice | `PINV-*` / live purchase ids | `(workspace_id, erp_purchase_invoices.id)` | Separate from sales `erp_invoices` |
| Journal | `JE-*` | `(workspace_id, erp_journal_entries.id)` | Lines `(workspace_id, id)` with `entry_id` |
| Stock movement | `SM-*` | `(workspace_id, erp_stock_movements.id)` | RPC-generated `SM-POS-` / `SM-SAL-` / `SM-PUR-` / `SM-GR-` / `SM-ADJ-` |
| Attendance | `ATT-*` | `(workspace_id, erp_attendance.id)` | |
| Account | numeric-v7 **code** (e.g. `142`, `41`) | `(workspace_id, chart_of_accounts.code)` | Not uuid; not Lovable `chart_of_accounts` rows as-is |

**Tombstones → `deleted_at`.** `erp_sync_tombstones_v1` is `{ [storageKey]: { [id]: deletedAtMs } }` (46 key maps live). ETL: for each id, insert with `deleted_at = to_timestamp(deletedAtMs/1000)` **or skip the insert** if the surviving array already omitted it. Confirmed invoices and posted journals **cannot** take `deleted_at` (proposed CHECKs); those tombstones are ETL conflicts to report, not silent deletes.

**Duplicate ids across sales+POS keys:** live overlap is expected (POS writes both keys). After union by `id`: if one side has `channel=pos` or the source key is `erp_pos_invoice_rows_v1`, set `channel=pos`. Do not create two `erp_invoices` rows for `POS-ANON-1`.

---

## 3. Historical data, dedup, tombstones, reconciliation

Order of ETL (one workspace: `eltemna-group`):

1. **Apply `erp_sync_tombstones_v1` first.** Skip those ids or set `deleted_at`. Never union-merge them back.
2. **Ignore empty `[]` KV vs client seed.** Live `erp_accounts_v3` is `[]` (2 chars). **Do not** treat empty as “no chart”. Seed `chart_of_accounts` from `src/lib/chartOfAccounts.ts` **numeric-v7**, not from KV, not from unused SQL v3–v6 rows. Do not migrate `DEFAULT_EMPLOYEES`, `DEFAULT_CATALOG`, `DEFAULT_INVENTORY`, `DEFAULT_DEPARTMENTS`, `DEFAULT_SHIFTS`, `DEFAULT_WORK_LOCATIONS`, `STOCK_MOVEMENT_SEED`, `seedEntries` in `journalEntries.ts` (`JE-001`…`JE-006`), or page `initial*` arrays (`TreasuryPage`, `QuotesPage`, `ChecksPage`, …).
3. **Commercial vs rows: rows win.** `erp_sales_invoice_rows_v1` (16) over `erp_sales_invoices_v1` (49 summaries). `erp_pos_invoice_rows_v1` (17) over any commercial sales row with the same id. `erp_purchase_invoice_rows_v1` (16) over `erp_purchase_invoices_v1` (16 summaries). `erp_sales_returns_rows_v1` (5) over `erp_sales_returns_v1` (6). Do not insert commercial-only ids that are not in the rows key unless a report currently displays them — then insert as `erp_invoices` with `extra.source='commercial_summary'` and `confirmed=false` only after a human reconcile; default is **drop summaries**.
4. **Inventory vs movements.** After load: recompute `erp_stock_balances.qty = max(0, Σ qty_in − qty_out)` per canonical SKU from `erp_stock_movements` (41 live). Compare to live `erp_stock_balances` (POS table) and to `erp_inventory_v1` lots (62). **Report SKU diffs.** If **any** movements exist for that SKU alias set, **movements win**. Else lots (`erp_inventory_v1.qty`) else catalog `openingQty`. Then write `erp_stock_balances` and `erp_stock_applied_movements` for imported movement ids so POS checkout does not double-apply.
5. **Journal debit = credit.** `validateJournalLines` rules: no empty lines, accounts exist on numeric-v7, no negatives, no debit+credit on one line, Σ debit = Σ credit. Unbalanced live rows (of 37): **skip or quarantine** (ETL report + `extra.quarantine=true` on a draft only if lines can be stored without posting). Do not mark `posted` if unbalanced. Cash/bank not-negative is enforced at `erp_post_journal`, not at import of already-posted rows (import posted as posted if balanced).
6. **Catalog 25 products / 1,239,753 chars.** Extract `imageUrl` / `imageUrl2` / `pdfUrl` / `model3dUrl` **data-URLs** to Supabase Storage (`erp-media/{workspace}/{product_id}/…`) and `erp_media` (`owner_table=erp_products`, `kind=image|pdf|model3d`). Store https URL on `erp_products.image_url` / `pdf_url`. Do not keep data-URLs in row columns.
7. **Payroll sync log 22,901 rows / 3,888,147 chars (~46% of KV).** Migrate **last 90 days only** into `erp_payroll_sync_events` (`at >= 2026-10-04` relative to inspection 2027-01-02). Drop the rest. Do not import the full diary.
8. **Holds.** Persist `session_id` / `id` prefix `POSDISC-` into `erp_stock_holds`. **Drop expired local carts** (non-`POSDISC` session holds). Live key also browser-persists; after cutover carts are session-only unless discount-hold.
9. **String money → `numeric(18,4)`.** Examples: treasury `"1,000 ج.م"`, display `"8,000"`. Parse (strip commas and currency suffix). Keep **`amount_display`** on `erp_invoices` (proposed column). Treasury `amount` is numeric only; original string may sit in `extra.amount_display`.
10. **Flags / wipe sentinels** (`erp_hr_reset_v20261001`, Google reset, `erp_pos_walkin_removed_v1`, payroll auto `1`): **do not migrate** as business rows. One-shot ETL may honour them (e.g. walk-in already removed) then discard.
11. **Lovable unused tables:** no data into `employees`, `attendance`, `customers`, `suppliers`, `product_catalog_entries`, `journal_entries`, `stock_movements`, `hr_*`, `inventory_transfer_*`, `conversations`/`messages`. Leave unused.

---

## 4. Dataset mapping table

Live payload sizes are JavaScript `String(value).length` from CURRENT_DATABASE.md (sum **8,371,697**). Record counts are array length or object key count. **One row per live KV key (133).**

**Read/write/realtime after** = phase 4. Until then dual-write still touches KV.

**RT** = subscribed table from §6, else none.

### 4.1 Products / catalog / meta (14 keys)

| KV key | records | bytes | Target table(s) / columns | Primary id | FK mapping | History / dedup / tombstone | Files to change | Read/write/realtime after |
|---|---:|---:|---|---|---|---|---|---|
| `erp_product_catalog_v1` | 25 | 1,239,753 | `erp_products` (id, sku, warehouse_sku, name_ar, name_en, category_id, opening_qty, product_type, sale_mode, show_in_sales, not_for_sale, min_qty_alert, barcode_type, image_url, extra); `erp_product_barcodes`; `erp_product_sale_units`; `erp_product_prices`; `erp_product_components`; `erp_product_colors`; `erp_product_suppliers`; `erp_product_branch_stock`; `erp_media` | `erp_products.id` (e.g. `P-ANON-1`) | category_id→`erp_categories`; origin→`erp_origin_countries`; unit_id→`erp_units`; supplier_id→`erp_parties`; branch_id→`erp_activity_branches` | Tombstone ids → `deleted_at`. Extract data-URL images to Storage+`erp_media`. Do not load `DEFAULT_CATALOG`. `branchStocks` are opening tags, not live on-hand. | `productCatalogStorage.ts`, `productCatalogSheetIo.ts`, `productsReset.ts`, Products pages, POS, Sales, Purchases, warehouse item-card, containers vision, `ai-chat` facts | R: `from('erp_products').select` + child tables by product_id. W: upsert product + children. RT: none (invalidate product list on mutation). No full 25-row dump on every nav — list without media; detail fetches media. |
| `erp_product_units_v1` | 23 | 3,210 | `erp_units` (id, name, short_name, pieces_per_unit, allow_fractions, extra) | `erp_units.id` | — | Tombstones → `deleted_at`. extra=innerUnits, pairKind | `productMetaStorage.ts`, `ProductUnitsPage.tsx` | R/W PostgREST `erp_units`. RT none |
| `erp_product_brands_v2` | 5 | 580 | `erp_brands` flattened (id, parent_id, name, description) | `erp_brands.id` | parent_id→self | Nested `children[]` → rows with parent_id. Tombstones → `deleted_at` | `productMetaStorage.ts`, `ProductBrandsPage.tsx` | R/W `erp_brands`. RT none |
| `erp_product_brands_v1` | 0 | 2 | **Skip** (legacy empty) | — | — | Migrated to v2; empty | none after freeze | no I/O |
| `erp_categories_tree_v2` | 6 | 2,165 | `erp_categories` (id, parent_id, code, name, allow_subcategory, extra) | `erp_categories.id` | parent_id→self | Flatten `children[]`. extra=symbol, color, notes | `categoriesStorage.ts`, `ProductCategoriesPage.tsx` | R/W `erp_categories`. RT none |
| `erp_categories_tree_v1` | 2 | 280 | **Skip** (legacy; proposed comment: unused) | — | — | Do not merge into v2 | none | no I/O |
| `erp_origin_countries_v2` | 200 | 10,144 | `erp_origin_countries` (id, code, name) | `erp_origin_countries.id` | — | ISO-style list is real data, not seed DEFAULT_* | `originCountriesStorage.ts`, `ProductOriginsPage.tsx` | R/W `erp_origin_countries`. RT none |
| `erp_origin_countries_v1` | 4 | 160 | **Skip** (legacy) | — | — | v2 wins | none | no I/O |
| `erp_origin_countries_deleted_v1` | 1 | 8 | Apply as `deleted_at` on `erp_origin_countries` then **skip table** | string id | — | One deleted origin id | `originCountriesStorage.ts` | no I/O after ETL |
| `erp_origin_countries_v1_migrated` | — | 1 | **Skip** (flag `1`) | — | — | Browser/ETL flag only | `erpStorage.ts` persist set | browser-only until freeze, then drop |
| `erp_side_kinds_v1` | 0 | 2 | `erp_side_kinds` (empty ok) | id | — | Empty module; keep table | `sideKindsStorage.ts` | R/W `erp_side_kinds`. RT none |
| `erp_sales_groups_v2` | 13 | 1,340 | `erp_sales_groups` (id, name, active, sort_order, price_field) | `erp_sales_groups.id` | `erp_product_prices.group_id` | price_field legacy; live prices on `erp_product_prices` | `salesGroupsStorage.ts`, `SalesGroupsPage.tsx` | R/W `erp_sales_groups`. RT none |
| `erp_sales_groups_v1` | 0 | 2 | **Skip** | — | — | Empty legacy | none | no I/O |
| `erp_products_all_view_v1` | — | 5 | **Browser pref** (`cards`) — not a table | — | — | Matches `isBrowserPersistKey` / `_view_v` | `AllProductsPage.tsx` (`VIEW_KEY`) | localStorage only |

### 4.2 Inventory / warehouse / stock (17 keys)

| KV key | records | bytes | Target table(s) / columns | Primary id | FK mapping | History / dedup / tombstone | Files to change | Read/write/realtime after |
|---|---:|---:|---|---|---|---|---|---|
| `erp_inventory_v1` | 62 | 29,292 | `erp_stock_lots` (id, sku, product_id, warehouse_id, room, bay, col, shelf, qty, unit, lot_ref, received_at, min_qty, status, extra) | lot `id` (e.g. `INV-ANON-1`) | sku aliases→`erp_products`; warehouse_id→`erp_warehouses` | Location tags only. After movements recompute, lots are placement/qty tags; **on-hand authority is `erp_stock_balances`**. Checkout-protected today | `inventoryStorage.ts`, `InventoryPage.tsx`, `placementLocation.ts` | R: `erp_stock_lots` + `erp_stock_balances`. W: lot upsert; qty changes via RPC. RT: `erp_stock_balances` |
| `erp_stock_movements_v1` | 41 | 11,976 | `erp_stock_movements` (id, sku, product_id, product_name, moved_on, ref_type, ref_id, qty_in, qty_out, warehouse_id, room, bay, col, shelf, sale_price, note) | `SM-*` | sku aliases; warehouse_id; ref_id→invoice/GR | Movements win if any exist for SKU. Copy into `erp_stock_applied_movements` to avoid double-apply. Hard-delete forbidden | `stockMovementsStorage.ts`, item-card, POS, checkout RPC | R: select by sku/ref. W: **RPC only** (`erp_pos_checkout`, `erp_confirm_sales_invoice`, `erp_post_purchase_invoice`, `erp_receive_goods`, `erp_adjust_stock`). RT: `erp_stock_movements` + balances |
| `erp_sales_stock_holds_v1` | 21 | 4,669 | `erp_stock_holds` (id, session_id, line_id, sku, product_name, qty) | hold `id` | sku aliases | Keep `POSDISC-*` only; drop expired local carts. Today also browser-persist | `salesHoldStorage.ts`, `erpStorage.ts`, POS cart | R/W `erp_stock_holds` for discount holds; carts session-only. RT none. Sellable = balances.qty − holds |
| `erp_warehouses_structure_v1` | 9 | 5,424 | `erp_warehouses` + flattened `erp_warehouse_nodes` (rooms/bays/columns/shelves) | warehouse `id` (e.g. `WH-ANON`) | branch_id→`erp_activity_branches` | Nested `rooms[]` → nodes. Location tag only — **no warehouse split on balances** | `warehouses.ts`, `WarehouseManagementPage.tsx` | R/W warehouses+nodes. RT none |
| `erp_activity_branches_v1` | 4 | 681 | `erp_activity_branches` (id, code, name, location, is_active, metadata) | `BR-*` | reverse of `erp_warehouses.branch_id`; product `branchIds` tags | `warehouseIds[]` not stored; derive from warehouses.branch_id | `activityBranchesStorage.ts`, `ActivityBranchesPage.tsx` | R/W `erp_activity_branches`. RT none |
| `erp_warehouse_layouts_v1` | 4 | 138,149 | `erp_warehouse_layouts` (id, warehouse_id, name, dims jsonb, racks jsonb, extra) | layout id | warehouse_id | CAD-ish JSON stays JSONB (doors, zones, obstacles in extra) | `slotting/layoutStorage.ts`, `WarehouseSetupPage.tsx` | R/W layouts. RT none |
| `erp_product_locations_v1` | 13 | 3,389 | `erp_product_locations` (id, layout_id, product_id, sku, bin_id, qty, reason, extra) | placement id | layout_id; product_id | Placement tags | `slotting/layoutStorage.ts`, `ProductPlacementPage.tsx` | R/W locations. RT none |
| `erp_location_history_v1` | 1 | 203 | **First-cut extra** — append to `erp_product_locations.extra.history[]` or skip dedicated table (proposed: “later table”) | history `id` | product_id, sku | 1 row live; not a first-cut table | `slotting/layoutStorage.ts` | write extra on placement update; no RT |
| `erp_slotting_plans_v1` | 1 | 507 | `erp_slotting_plans` (id, layout_id, status, extra=mode,score,placements) | plan id | layout_id | — | `slotting/layoutStorage.ts` | R/W plans. RT none |
| `erp_slotting_rules_v1` | 0 | 2 | **Skip / extra** if later rules appear | — | — | Empty | `slotting/layoutStorage.ts` | no I/O |
| `erp_receipts_v1` | 5 | 1,819 | `erp_receipts` (id, doc_date, status, supplier_id, warehouse/room/bay/col/shelf, purchase_invoice_ref, extra) | receipt id | supplier_id→`erp_parties` | Checkout-protected key today | `receiptsStorage.ts`, `ReceiptsPage.tsx` | R/W `erp_receipts`. RT none |
| `erp_goods_receipts_v1` | 4 | 1,960 | `erp_goods_receipts` + `erp_goods_receipt_lines` | GR id | purchase_invoice_id→`erp_purchase_invoices` | Confirm via `erp_receive_goods` | `goodsReceiptsStorage.ts`, `GoodsReceiptsPage.tsx` | R PostgREST; W RPC `erp_receive_goods`. RT movements/balances |
| `erp_dispatch_v1` | 0 | 2 | `erp_dispatch` (id, extra) | — | — | Empty module | `dispatchStorage.ts`, `DispatchPage.tsx` | R/W empty table. RT none |
| `erp_transfers_v1` | 2 | 681 | `erp_transfers` (id, doc_date, sku, qty, from_*/to_*, by, extra) | transfer id | sku aliases | extra=item, permit, handedBy/receivedBy. Do **not** use Lovable `inventory_transfer_batches` | `transferStorage.ts`, `TransferPage.tsx` | R/W `erp_transfers`; stock via `erp_adjust_stock` if qty moves. RT balances if so |
| `erp_stocktake_v1` | 0 | 2 | No first-cut table — stocktake page writes adjustments via `erp_adjust_stock` when used | — | — | Empty; do not migrate `initialCounts` seed | `StocktakePage.tsx` | W RPC adjust; R movements. RT balances |
| `erp_serials_v1` | 0 | 2 | `erp_serials` (empty; module redirected to inventory) | — | — | extra=chassisNo, motorNo | `serialsStorage.ts` | R/W empty. RT none |
| `erp_serials_seed_purged_v1` | — | 1 | **Skip** (flag `1`) | — | — | Browser persist today | `erpStorage.ts` | drop after freeze |

### 4.3 Sales / POS / purchases / parties (25 keys)

| KV key | records | bytes | Target table(s) / columns | Primary id | FK mapping | History / dedup / tombstone | Files to change | Read/write/realtime after |
|---|---:|---:|---|---|---|---|---|---|
| `erp_sales_invoice_rows_v1` | 16 | 14,238 | `erp_invoices` (`channel=sales`, `doc_kind=invoice`) + `erp_invoice_lines` (invoiceItems[]) | `INV-*` | party_id→`erp_parties` (customerId); lines.product_id/sku→products | Rows win over commercial. If id also in POS key → **drop this copy, keep POS**. amount string → `total` numeric + `amount_display`. Confirmed via `erp_confirm_sales_invoice` | `salesInvoicesStorage.ts`, `SalesInvoicesPage.tsx`, ledgers, reports, `kvCas.ts` protected set | R: invoices+lines `channel=sales`. W: draft upsert; confirm **RPC**. RT: `erp_invoices` |
| `erp_pos_invoice_rows_v1` | 17 | 14,125 | `erp_invoices` (`channel=pos`) + lines | `POS-*` | same | Prefer this row when id collision. Checkout via `erp_pos_checkout` (retargeted body, `kv_rows=[]`) | `posInvoicesStorage.ts`, `PosPage.tsx`, `posCloudCheckout.ts`, `posSaleCommit.ts` | R `channel=pos`. W RPC checkout. RT `erp_invoices` + stock + journal |
| `erp_sales_invoices_v1` | 49 | 10,383 | **Do not migrate** (commercial summary duplicate) | — | — | Rows win. Job cards/commercial reports read `erp_invoices` | `commercialStorage.ts`, `CommercialReportsPage.tsx`, `JobCardsPage.tsx` | reports query `erp_invoices` |
| `erp_pending_sales_v1` | 1 | 492 | `erp_invoices` `doc_kind=pending` | pending id | party_id | Same family as sales rows | `salesInvoicesStorage.ts`, `PendingSalesPage.tsx` | R/W invoices pending. RT invoices |
| `erp_quotes_v1` | 5 | 3,115 | `erp_invoices` `doc_kind=quote` (validUntil in extra) | quote id | party_id | No `erp_quotes` table | `QuotesPage.tsx` | R/W invoices quotes. RT invoices |
| `erp_sales_returns_rows_v1` | 5 | 1,523 | `erp_sales_returns` (id, invoice_id, party_id, sku, qty, amount, reason, status, doc_date, extra) | return id | invoice_id; party_id | Rows win | `ReturnsPage.tsx` | R/W `erp_sales_returns`; stock/journal via RPC later if posted. RT movements if posted |
| `erp_sales_returns_v1` | 6 | 778 | **Do not migrate** (commercial duplicate) | — | — | — | `commercialStorage.ts` | drop |
| `erp_purchase_invoice_rows_v1` | 16 | 327,650 | `erp_purchase_invoices` + `erp_purchase_invoice_lines` | `PINV-*` | supplier_id→`erp_parties`; line warehouse_id | Rows win. Line extra **only** duplicated product-master fields (images/saleUnits) — extract images to `erp_media` if data-URLs. Confirm via `erp_post_purchase_invoice` | `purchaseInvoicesStorage.ts`, `PurchaseInvoicesPage.tsx` | R purchase+lines. W draft upsert; confirm RPC. RT movements/journal |
| `erp_purchase_invoices_v1` | 16 | 5,231 | **Do not migrate** (commercial duplicate) | — | — | — | `commercialStorage.ts` | drop |
| `erp_purchase_returns_rows_v1` | 0 | 2 | `erp_purchase_returns` (empty) | — | — | extra=invoiceId, supplier, items, amount | `purchaseInvoicesStorage.ts` | R/W empty. RT none |
| `erp_customers_v1` | 4 | 2,331 | `erp_parties` `kind=customer` (id, name, type, phone, email, opening_balance, credit_limit, extra) | `C-*` | — | PII stays in SQL+RLS, not this doc. Do not use Lovable `customers` | `customersStorage.ts`, `CustomersPage.tsx`, POS, ledgers | R/W `erp_parties` filter kind. RT none |
| `erp_suppliers_v1` | 9 | 7,701 | `erp_parties` `kind=supplier` | `SUP-*` / live ids | group_id→`erp_supplier_groups` | Do not use Lovable `suppliers` | `suppliersStorage.ts`, `SuppliersPage.tsx` | R/W parties kind=supplier |
| `erp_customer_suppliers_v1` | 1 | 905 | `erp_parties` `kind=hybrid` | hybrid id | — | wallet_balance column; extra=mapsUrl, banks | `customerSuppliersStorage.ts`, `hybridPartyWallet.ts`, `CustomerSuppliersPage.tsx` | R/W parties hybrid |
| `erp_supplier_groups_v1` | 2 | 217 | `erp_supplier_groups` | group id | — | — | `supplierGroupsStorage.ts`, `SupplierGroupsPage.tsx` | R/W groups |
| `erp_installments_v1` | 1 | 333 | `erp_installments` (extra jsonb) | installment id | — | Distinct from `erp_payment_plans` | `InstallmentsPage.tsx` | R/W installments. RT none |
| `erp_checks_v1` | 0 | 2 | `erp_checks` (empty) | — | — | Do not migrate page seed | `ChecksPage.tsx` | R/W empty |
| `erp_promissory_notes_v1` | 1 | 348 | `erp_promissory_notes` (id, number, party_id, amount, collected_amount, dates, status, extra) | note id | party_id | extra=guarantor, invoiceId, bankName | `promissoryNotesStorage.ts`, `PromissoryNotesPage.tsx` | R/W notes |
| `erp_payment_plans_v1` | 1 | 369 | `erp_payment_plans` + `erp_payment_plan_installments` | plan id | party_id | extra=invoiceId, invoiceKind | `paymentPlansStorage.ts`, `PaymentPlansPage.tsx` | R/W plans+installments |
| `erp_shipments_v1` | 1 | 317 | `erp_shipments` (id, extra) | shipment id | — | Thin extra doc | `ShipmentsPage.tsx` | R/W shipments |
| `erp_customs_v1` | 0 | 2 | `erp_customs` (empty) | — | — | — | `CustomsPage.tsx` | R/W empty |
| `erp_lcs_v1` | 0 | 2 | `erp_lcs` (empty) | — | — | — | `LCsPage.tsx` | R/W empty |
| `erp_landed_cost_calcs_v1` | 0 | 2 | `erp_landed_costs` (empty) | — | — | — | `LandedCostPage.tsx` | R/W empty |
| `erp_currency_rates_v1` | 1 | 166 | `erp_currency_rates` PK `(workspace_id, code)` buy/sell/central numeric | `code` | — | Parse rates to numeric(18,4) | `currencyRatesStorage.ts`, `CurrencyPage.tsx` | R/W rates |
| `erp_pos_discount_requests_v1` | 0 | 2 | `erp_pos_discount_requests` | — | — | extra=invoice, items, holdSessionId | `posDiscountRequestsStorage.ts`, `PosDiscountRequestsPage.tsx` | R/W requests |
| `erp_pos_walkin_removed_v1` | — | 1 | **Skip** (flag `1`) | — | — | Walk-in already removed; honour in ETL then drop | `posInvoicesStorage.ts` | no I/O |

### 4.4 Finance (10 keys)

| KV key | records | bytes | Target table(s) / columns | Primary id | FK mapping | History / dedup / tombstone | Files to change | Read/write/realtime after |
|---|---:|---:|---|---|---|---|---|---|
| `erp_accounts_v3` | **0** | **2** | `chart_of_accounts` (ALTER in place: PK `(workspace_id, code)`, workspace_id, numeric(18,4) balances) | account **code** | parent_code→self | **Ignore empty KV.** Seed numeric-v7 from `chartOfAccounts.ts`. Do not copy unused SQL v3–v6 as truth. Do not write seed via `loadAccounts()` | `accountsStorage.ts`, `accounts.ts`, `chartOfAccounts.ts`, `FinanceAccountsPage.tsx` | R/W `chart_of_accounts` staff RLS. RT none. Journal lines FK this PK |
| `erp_accounts_schema` | — | 10 | **Skip** after seed (`numeric-v7` is `schema_version` on accounts) | — | — | Browser persist today | `accountsStorage.ts`, `erpStorage.ts` | drop; column on chart |
| `erp_accounting_schema_version` | — | 10 | **Skip** (`numeric-v6` mismatch vs v7 seed) | — | — | ETL sets chart `schema_version=numeric-v7` | `accountingDataMigration.ts` | drop |
| `erp_journal_entries_v3` | 37 | 20,575 | `erp_journal_entries` + `erp_journal_lines` (account_code, debit, credit) | `JE-*` | party_id; account_code→`chart_of_accounts` | Debit=credit or quarantine. Skip `JE-001`…`JE-006` if they are only seed (live 37 are production — import all balanced live ids; skip seed-only if absent from KV). Posted cannot delete | `journalEntries.ts`, `JournalEntriesPage.tsx`, POS accounting | R entries+lines. W draft upsert; post **`erp_post_journal`**. RT `erp_journal_entries` |
| `erp_treasury_transactions_v1` | 26 | 5,124 | `erp_treasury_transactions` (id, tx_type, amount numeric, tx_date, pay_via cash\|bank, created_by, extra) | `TX-*` | — | Parse `"1,000 ج.م"` → amount; original in extra | `posSaleCommit.ts`, `TreasuryPage.tsx` | R/W treasury; POS writes via checkout RPC. RT none (invalidate on checkout) |
| `erp_accounting_governance_v2` | 7 | 1,118 | `erp_accounting_governance` PK workspace_id (vat_rate, base_currency, settings jsonb) | workspace | — | One row. settings=enabledCurrencies, operationMap, costCenters, roleWorkflow. Live VAT builders force 0 — keep vat_rate but RPCs still 0 until product decision | `accountingGovernance.ts` | R/W one row. RT none |
| `erp_accounting_closings_v1` | 1 | 451 | `erp_period_closings` (id, close_date, close_type, balances jsonb) | closing id | — | Locks `erp_post_journal` | `accountingGovernance.ts` | R/W closings. RT none |
| `erp_accounting_audit_v1` | 307 | 217,357 | `erp_accounting_audit` (id, at, by, action, entity, entity_id, after jsonb) | audit id | — | Append-only. Bound growth later | `accountingAudit.ts` | insert-only. RT none |
| `erp_ops_audit_v1` | 49 | 16,514 | `erp_ops_audit` | audit id | — | extra=before/after | `opsAudit.ts`, `AuditTrailPage.tsx` | insert-only |
| `erp_expenses_v1` | 0 | 2 | `erp_expenses` (empty) | — | — | Do not migrate page seed | `ExpensesPage.tsx` | R/W empty |

### 4.5 HR / payroll / Google (55 keys)

| KV key | records | bytes | Target table(s) / columns | Primary id | FK mapping | History / dedup / tombstone | Files to change | Read/write/realtime after |
|---|---:|---:|---|---|---|---|---|---|
| `erp_employees_v1` | 20 | 15,905 | `erp_employees` (id, name, department_id, position, status, join_date, salary_amount, login_email, login_password_hash, extra) | `EMP-*` | department_id; activity_branch_id; primary_work_location_id | **Auth source.** extra=phones, bank, nationalId, work_location_ids[], family. Do not copy hashes into this doc. Do not use Lovable `employees`. Skip `DEFAULT_EMPLOYEES` | `employeesStorage.ts`, HR pages, **`supabase/functions/erp-access`** | R staff PostgREST (omit hash in client select). Edge reads `login_password_hash` via service_role / column privilege. W staff upsert. RT none |
| `erp_attendance_v2` | 223 | 121,907 | `erp_attendance` | `ATT-*` | employee_id; work_location_id | Employee JWT may punch self. Do not use SQL `attendance` | `attendanceStorage.ts`, Attendance pages | R list by date/employee. W **`erp_punch_attendance`**. RT `erp_attendance` |
| `erp_attendance_presence_v1` | 10 | 2,345 | `erp_attendance_presence` | presence id | employee_id | Employee-allowed. extra=name, heartbeatAtMs | `attendancePresence.ts`, `AttendanceTodayPage.tsx` | R/W presence via punch RPC heartbeat. RT attendance |
| `erp_leaves_v1` | 11 | 3,924 | `erp_leaves` | leave id | employee_id | extra=reason, payType, hours | `leavesStorage.ts`, `LeavesPage.tsx` | R/W leaves |
| `erp_hr_leave_types_v1` | 13 | 1,854 | `erp_leave_types` | type id | — | — | `leaveTypesStorage.ts`, `LeavePolicyPage.tsx` | R/W types |
| `erp_hr_policy_v1` | 5 | 4,164 | `erp_hr_policy` PK workspace (settings jsonb) | workspace | — | holidays, multipliers | `hrPolicyStorage.ts`, `HolidaysPolicyPage.tsx` | R/W one row |
| `erp_hr_shifts_v1` | 3 | 384 | `erp_shifts` (split jsonb) | `SH-*` | — | Skip `DEFAULT_SHIFTS` | `shiftsStorage.ts`, `ShiftsPage.tsx` | R/W shifts |
| `erp_departments_v1` | 26 | 2,398 | `erp_departments` (id, parent_id, name, extra) | dept id | parent_id | Skip `DEFAULT_DEPARTMENTS` | `departmentsStorage.ts`, `DepartmentsPage.tsx` | R/W departments |
| `erp_hr_work_locations_v1` | 7 | 1,815 | `erp_work_locations` (lat/lng **text**, radius_meters, extra) | `WL-*` | activity_branch_id | Do not copy live lat/lng into this mapping doc | `workLocationsStorage.ts`, `WorkLocationsPage.tsx` | R/W locations |
| `erp_hr_staff_accounts_v1` | 4 | 3,106 | `erp_hr_staff_accounts` (permissions jsonb, login_password_hash) | staff id | — | Passwords for erp-access only, never browser select | `hrStaffStorage.ts`, `AdminAccountsPage.tsx`, `erp-access` | Edge + admin upsert. Client must not select hash |
| `erp_hr_tasks_v1` | 24 | 43,117 | `erp_hr_tasks` (assignee_id, extra=members, checklist, invoicePrep, transferLines) | task id | assignee_id→employees | — | `hrTasksStorage.ts`, Tasks pages | R/W tasks |
| `erp_hr_task_categories_v1` | 5 | 641 | `erp_hr_task_categories` | cat id | parent_id | behavior=general\|warehouse_transfer\|invoice_prep\|delivery | `taskCategoriesStorage.ts`, `TaskCategoriesPage.tsx` | R/W categories |
| `erp_hr_task_notifications_v1` | 115 | 27,497 | **First-cut skip / extra** (proposed: not created). Optional: `erp_hr_tasks.extra.notifications[]` or later table | notif id | — | 115 rows; not first-cut SQL | `taskNotifications.ts` | keep KV until extra table; after freeze: extra or drop with `erp_notifications` if duplicated |
| `erp_hr_kpi_reviews_v1` | 1 | 218 | `erp_hr_kpi_reviews` (employee_id, period_key, extra=scores) | review id | employee_id | — | `hrKpiStorage.ts`, `KpisPage.tsx` | R/W reviews |
| `erp_hr_time_allowance_v1` | 1 | 63 | **extra** on `erp_hr_policy.settings` or `erp_employees.extra` (no table) | — | — | Tiny; first-cut extra | `hrTimeAllowance.ts` | write policy/employee extra |
| `erp_hr_purged_employee_ids_v1` | 3 | 697 | Apply as `deleted_at` on `erp_employees` then **skip** | purged ids | — | Tombstone-like | `hrPurgedEmployees.ts` | no table |
| `erp_hr_reset_v20261001` | — | 1 | **Skip** (wipe flag) | — | — | Honour historically; do not store | `systemDataBackup.ts` | drop |
| `erp_kpi_board_view_v1` | — | 5 | **Browser pref** `cards` | — | — | — | `KpiBoardViews.tsx` | localStorage |
| `erp_portal_logins_v1` | 0 | 2 | `erp_portal_logins` (empty; extra=employeeId, hashes) | — | — | erp-access | `portalLogins.ts`, `erp-access` | Edge read; empty |
| `erp_performance_adjustments_v1` | 0 | 2 | **Skip / extra** on KPI (empty) | — | — | — | `performanceAdjustmentsStorage.ts` | no I/O |
| `erp_payroll_v1` | 19 | 51,063 | `erp_payroll_lines` (run_id, employee_id, extra=PayrollStoredRow) | line id | run_id; employee_id | Do not expand 50+ sheet columns | `payrollStorage.ts`, `PayrollPage.tsx` | R/W lines. RT none |
| `erp_payroll_runs_v1` | 5 | 140,426 | `erp_payroll_runs` (id, period_key UNIQUE, extra=status, snapshot, journalRef) | run id / period_key | — | Object keyed by period → one row per period | `payrollIslamStorage.ts`, `PayrollGooglePage.tsx` | R/W runs |
| `erp_payroll_sync_log_v1` | **22,901** | **3,888,147** | `erp_payroll_sync_events` | event id | — | **Last 90 days only.** Drop older | `payrollSyncLog.ts` | append-only recent. No RT |
| `erp_payroll_sheet_layout_v1` | 32 | 3,920 | **extra** on `erp_payroll_runs` or settings jsonb (deferred sync today) | — | — | First-cut extra; not own table | `payrollSheetLayout.ts` | extra on runs/settings |
| `erp_payroll_sheet_removed_v1` | 5 | 613 | Apply as `deleted_at` on payroll lines then skip | ids by period | — | — | `cloudSyncMerge.ts`, `payrollStorage.ts` | no table |
| `erp_payroll_column_labels_v1` | 32 | 1,020 | extra on `erp_google_payroll_settings` or runs | — | — | Arabic labels | `payrollColumnLabels.ts` | extra |
| `erp_payroll_live_employees_v1` | 2 | 1,975 | **Skip first-cut** (live sheet cache; bulky, not outboxed) | — | — | Do not dump into SQL | `payrollLiveSnapshot.ts` | browser/session or skip |
| `erp_payroll_commission_v2` | 5 | 8,143 | **First-cut extra** on `erp_payroll_runs.extra.commission` (no table) | period keys | — | Proposed: not created | `payrollIslamStorage.ts`, `PayrollCommissionPage.tsx` | extra jsonb |
| `erp_payroll_commission_v1` | 0 | 2 | **Skip** legacy empty | — | — | — | none | no I/O |
| `erp_payroll_annual_incentives_v2` | 2 | 5,423 | **First-cut extra** (`2026`, `default`) on a run or policy jsonb | — | — | No table | `payrollIslamStorage.ts`, `PayrollAnnualPage.tsx` | extra |
| `erp_payroll_annual_incentives_v1` | 0 | 2 | **Skip** | — | — | — | none | no I/O |
| `erp_payroll_annual_pool_v1` | 0 | 2 | **Skip / extra** empty | — | — | — | `payrollIslamStorage.ts` | extra empty |
| `erp_payroll_custom_items_v1` | 1 | 207 | `erp_payroll_custom_items` | item id | — | — | `payrollIslamStorage.ts` | R/W items |
| `erp_payroll_debts_v1` | 7 | 2,162 | `erp_payroll_debts` | debt id | — | — | `payrollIslamStorage.ts`, `PayrollDebtsPage.tsx` | R/W debts |
| `erp_payroll_advance_requests_v1` | 7 | 3,094 | `erp_payroll_advances` | advance id | — | — | `payrollAdvances.ts` | R/W advances |
| `erp_payroll_auto_2026-08` | 0 | 2 | **Skip** (auto-run marker, empty array) | — | — | `ensureMonthlyPayrollAutoDeposit` | `payrollStorage.ts` | drop |
| `erp_payroll_auto_2026-09` | 0 | 2 | **Skip** | — | — | — | same | drop |
| `erp_payroll_auto_2026-10` | 0 | 2 | **Skip** | — | — | — | same | drop |
| `erp_payroll_auto_2026-11` | — | 1 | **Skip** (flag `1`) | — | — | — | same | drop |
| `erp_payroll_auto_2026-12` | — | 1 | **Skip** | — | — | — | same | drop |
| `erp_payroll_auto_2027-01` | — | 1 | **Skip** | — | — | — | same | drop |
| `erp_google_payroll_v1` | 4 | 535,374 | **First-cut extra** on `erp_payroll_runs` per period (do not store live grid here) | period keys `2027-01`…`2026-10` | — | Large; prefer snapshots table for point-in-time | `googlePayrollStorage.ts`, `google-payroll` edge | extra / later bound. No RT |
| `erp_google_payroll_snapshots_v1` | 12 | 1,083,546 | `erp_google_payroll_snapshots` (id, period_key, at, reason, extra=rows,totals,spreadsheetId) | snapshot id | — | Large; bound retention later | `googlePayrollStorage.ts` | R/W snapshots. No RT |
| `erp_google_payroll_live_v1` | 161 | 122,399 | **Skip first-cut** (live grid `period:employeeId`) | — | — | Not a table | `googlePayrollStorage.ts` | Google Sheets is source; SQL lines from payroll_v1 |
| `erp_google_payroll_audit_v1` | 12 | 3,805 | extra on snapshots or `erp_payroll_sync_events` (source=google) | audit id | — | 12 rows | `googlePayrollStorage.ts` | sync_events |
| `erp_google_payroll_settings_v1` | 9 | 358 | `erp_google_payroll_settings` (flags **without tokens**) | workspace | tokens stay `google_oauth_tokens` | Do not copy email/url/token into this doc | `googlePayrollStorage.ts`, `GoogleSheetsLinkPage.tsx`, `google-payroll` | R flags; tokens edge-only |
| `erp_google_payroll_wiped_sheets_v1` | 1 | 48 | **Skip** (also browser persist) | — | — | Flag | `erpStorage.ts`, google storage | drop |
| `erp_google_payroll_reset_v20261003` | — | 1 | **Skip** flag | — | — | — | `systemDataBackup.ts` | drop |
| `erp_google_payroll_reset_push_v20261003` | — | 4 | **Skip** (`done`) | — | — | — | same | drop |
| `erp_salary_repair_v1` | — | 24 | **Skip** (one-off timestamp) | — | — | — | `salaryRepair.ts` | drop |
| `erp_employee_chat_v1` | 2 | 626 | **Do not migrate as authority** — live send is `employee_chat_*` SQL | — | participant ids = employee ids | KV mirror secondary. SQL stays; add workspace_id (proposed ALTER) | `employeeChatService.ts`, `MessagesPage.tsx` | R/W `employee_chat_conversations` / `_messages`. Realtime already on messages. Drop KV mirror |
| `erp_contracts_v1` | 0 | 2 | `erp_contracts` (empty) | — | — | — | `contractsStorage.ts`, `ContractsPage.tsx` | R/W empty |
| `erp_contract_renewal_alerts_sent` | 58 | 581 | **Skip as table** — extra on `erp_contracts` or browser dedupe | string ids | — | Alert dedupe, not a table (proposed comment) | `contractRenewalAlerts.ts` | browser or extra |
| `erp_complaints_v1` | 0 | 2 | `erp_complaints` | — | — | — | `complaintsStorage.ts`, `SupportTicketsPage.tsx` | R/W empty |
| `erp_suggestions_v1` | 0 | 2 | `erp_suggestions` | — | — | — | `suggestionsStorage.ts`, `SuggestionsPage.tsx` | R/W empty |

### 4.6 Containers / ops / misc (12 keys) — 14+17+25+10+55+12 = **133**

| KV key | records | bytes | Target table(s) / columns | Primary id | FK mapping | History / dedup / tombstone | Files to change | Read/write/realtime after |
|---|---:|---:|---|---|---|---|---|---|
| `erp_container_types_v1` | 6 | 1,768 | `erp_container_types` (dims numeric mm/kg/cbm) | type id | — | ISO-ish; not DEFAULT seed if live 6 are production | `container/containerTypesStorage.ts`, `ContainerTypesPage.tsx` | R/W types |
| `erp_container_shipments_v1` | 1 | 832 | `erp_container_shipments` (extra=lines) | shipment id | — | — | `container/loadPlanStorage.ts`, container pages | R/W shipments |
| `erp_container_plans_v1` | 0 | 2 | `erp_container_plans` (empty) | — | — | — | `loadPlanStorage.ts` | R/W empty |
| `erp_notifications_v1` | 758 | 120,544 | `erp_notifications` (id, type, title, message, read, at) | notif id | — | Bound growth later | `useNotifications.tsx` | R list recent; W mark read. RT **`erp_notifications`** |
| `erp_legal_cases_v2` | 0 | 2 | `erp_legal_cases` | — | — | Empty | `legalCasesStorage.ts`, `LegalCasesPage.tsx` | R/W empty |
| `erp_maintenance_jobs_v2` | 0 | 2 | `erp_maintenance_jobs` | — | — | — | `maintenanceJobsStorage.ts`, `JobCardsPage.tsx` | R/W empty |
| `erp_maintenance_v1` | 0 | 2 | same `erp_maintenance_jobs` (do not second-table) | — | — | Empty page seed | `MaintenancePage.tsx` | same table |
| `erp_assets_v1` | 0 | 2 | `erp_assets` | — | — | — | `AssetsPage.tsx` | R/W empty |
| `erp_real_estate_v1` | 0 | 2 | `erp_real_estate` | — | — | — | `RealEstatePage.tsx` | R/W empty |
| `erp_mindmap_layout_v1` | — | 10 | **Browser pref** (`horizontal`) — optional `erp_mindmap_layout` PK workspace | — | — | UI only | `MindMapTree.tsx` | localStorage preferred; table optional |
| `erp_login_remember_v1` | — | 0 | **Skip** — should not be a cloud key; browser/auth only | — | — | Empty live | `loginRemember.ts`, `erpStorage.ts` | localStorage; never SQL |
| `erp_sync_tombstones_v1` | 46 | 57,837 | **ETL only** → `deleted_at` on target rows; then retire key | map of storage_key→ids | — | Apply first. No tombstone table | `cloudSyncMerge.ts`, `cloudSync.ts` | gone after freeze |

**133 keys accounted for.** Sum of sizes = **8,371,697**.

### 4.7 Operational SQL that stays (no KV migration into them as a second source)

| Relation | Live role | After cutover | Files |
|---|---|---|---|
| `erp_stock_balances` | POS on-hand PK `(workspace_id, sku)` — no warehouse. RPC writes; UI today ignores it | **Authoritative on-hand.** Recompute from movements at ETL; then RPC-only writes. ALTER qty to numeric(18,4) | `posCloudCheckout.ts`, `posLiveStock.ts` (retarget getSellableQty), item-card |
| `erp_stock_applied_movements` | Idempotent apply; **no client SELECT** | Keep; no client GRANT | checkout / movement trigger |
| `erp_checkout_commits` | POS idempotency PK `(workspace_id, idempotency_key)` | Keep; RPC only | `posCloudCheckout.ts` (`erp_pos_idempotency_v1:` session key) |
| `erp_employee_devices`, `erp_device_challenges`, `erp_access_sessions` | Edge `erp-access`; no-client RLS | Stay no-client | `supabase/functions/erp-access/index.ts` |
| `google_oauth_tokens` | PK workspace_id; refresh tokens; no-client | Stay no-client. Never browser | `google-payroll` |
| `employee_chat_conversations`, `employee_chat_messages` | Live chat (text participant ids). **Open USING(true) today** | ALTER add `workspace_id`; replace open policies with JWT workspace + staff/participant (proposed). Drop KV `erp_employee_chat_v1` | `employeeChatService.ts` |
| `user_roles` | Supabase Auth path only (`useAuth` `select role`) | Keep. Enum is **not** ERP JWT `admin\|hr\|employee` | `hooks/useAuth.tsx` |
| `profiles` | Auth trigger `handle_new_user` | Keep; not a business loader | — |
| `chart_of_accounts` | Unused SQL v3–v6 | **Becomes live GL.** Seed numeric-v7; PK `(workspace_id, code)` | `accountsStorage.ts`, journals |

Device tables: client SELECT denied (empty error, not missing-relation) — unchanged.

### 4.8 Unused Lovable tables — no data migration; leave unused

`employees`, `attendance`, `leave_requests`, `payroll`, `role_permissions`, `conversations`, `messages`, `hr_departments`, `hr_work_shifts`, `hr_work_locations`, `hr_employee_profiles`, `hr_attendance_sessions`, `hr_task_definitions`, `hr_task_assignees`, `hr_policy_settings`, `inventory_transfer_batches`, `inventory_transfer_lines`, `product_catalog_entries`, `product_units`, `product_brands`, `customers`, `suppliers`, `stock_movements`, `journal_entries` (no CREATE in repo).

Do not INSERT HAMAD KV into these. Do not DROP in the review script. Screens must not be pointed at them.

---

## 5. Module cutover (every implemented `App.tsx` area)

Repositories replace `loadX`/`saveX`. Pages keep the same routes and widgets.

### Sales

Routes: `/sales/invoices`, `/new`, `/:invoiceId/edit`, `/sales/pending`, `/sales/quotes`, `/sales/returns`, `/sales/installments`, `/sales/checks`, `/sales/promissory-notes`, `/sales/customers/:id/ledger`.

| Current files | After |
|---|---|
| `salesInvoicesStorage.ts`, `SalesInvoicesPage.tsx` | `from('erp_invoices').select('*, erp_invoice_lines(*)').eq('channel','sales')`; confirm `rpc('erp_confirm_sales_invoice')` |
| `PendingSalesPage.tsx` | same table `doc_kind=pending` |
| `QuotesPage.tsx` | `doc_kind=quote` |
| `ReturnsPage.tsx` | `erp_sales_returns` |
| `InstallmentsPage.tsx` / `ChecksPage.tsx` / `promissoryNotesStorage.ts` | `erp_installments` / `erp_checks` / `erp_promissory_notes` |
| `CustomerLedgerPage.tsx` | journal lines + party opening_balance (not SQL `customers.balance`) |
| `commercialStorage.ts` | **delete reads** of summary keys; reports use `erp_invoices` |

### POS

Routes: `/sales/pos`, `/sales/pos/invoices`, `/new`, `/:invoiceId/edit`, `/sales/pos/discounts`, `/sales/pos/customers`.

| Current files | After |
|---|---|
| `PosPage.tsx`, `posCloudCheckout.ts`, `posSaleCommit.ts`, `posCheckoutEngine.ts` | `rpc('erp_pos_checkout')` — **same args**; body writes rows not KV; ignore `kv_rows` |
| `posInvoicesStorage.ts` | `erp_invoices` `channel=pos` |
| `posLiveStock.ts`, `salesHoldStorage.ts` | `erp_stock_balances.qty` − `erp_stock_holds` (`POSDISC-`) |
| `posDiscountRequestsStorage.ts` | `erp_pos_discount_requests` |
| `PosCustomersPage.tsx` | `erp_parties` kind=customer |

### Parties

Routes: `/parties/customers`, ledgers, `/parties/suppliers`, `/parties/customer-suppliers`, `/parties/supplier-groups`, `/parties/opening-stock`.

`customersStorage.ts`, `suppliersStorage.ts`, `customerSuppliersStorage.ts`, `supplierGroupsStorage.ts`, `OpeningStockPage.tsx` → `erp_parties` / `erp_supplier_groups` / opening via `erp_adjust_stock` (`ref_type=opening`) not DEFAULT inventory.

### Products

Routes: `/products/all|new|:id/edit|card|:id/card|units|brands|origins|categories|sales-groups`.

`productCatalogStorage.ts`, `productMetaStorage.ts`, `categoriesStorage.ts`, `originCountriesStorage.ts`, `salesGroupsStorage.ts`, `sideKindsStorage.ts` + product pages → `erp_products` and children. List query **without** media bytes.

### Purchases

Routes: `/purchases/invoices/local|import`, shipments, customs, LCs, landed-cost, currency.

`purchaseInvoicesStorage.ts`, `PurchaseInvoicesPage.tsx` → `erp_purchase_invoices` + `rpc('erp_post_purchase_invoice')`. Thin extra tables for shipments/customs/LCs/landed. `currencyRatesStorage.ts` → `erp_currency_rates`.

### Warehouse / slotting

Routes: inventory, receipts, goods-receipts, dispatch, transfer, item-card, management, branches, slotting-setup, product-tree, placement, `/stocktake`.

`inventoryStorage.ts` → lots; `stockMovementsStorage.ts` → movements (RPC writes); `getItemQty` reads **balances** not Σ KV. `goodsReceiptsStorage.ts` → `erp_receive_goods`. `warehouses.ts` / `activityBranchesStorage.ts` / `slotting/layoutStorage.ts` / `transferStorage.ts` / `receiptsStorage.ts` / `dispatchStorage.ts` / `serialsStorage.ts` as in §4.2. `StocktakePage.tsx` → `erp_adjust_stock`.

### Finance / journal / treasury / reports

Routes: `/finance/treasury|accounts|expenses|reports|commercial-reports|journal|payment-plans|treemap`.

`journalEntries.ts` → draft upsert + `rpc('erp_post_journal')`. `accountsStorage.ts` → `chart_of_accounts` (never re-seed from empty). `TreasuryPage.tsx` → `erp_treasury_transactions`. `FinancialReportsPage.tsx` / `CommercialReportsPage.tsx` / `AccountsTreeMapPage.tsx` → SQL aggregates (journal lines join chart). `paymentPlansStorage.ts`, `ExpensesPage.tsx`, `accountingGovernance.ts`, `accountingAudit.ts` as §4.4.

### HR / attendance / tasks / KPI

Routes: employees CRUD, shifts, departments, holidays, attendance, today, locations, leaves, policy, tasks, categories, KPIs.

`employeesStorage.ts`, `attendanceStorage.ts` + `rpc('erp_punch_attendance')`, `attendancePresence.ts`, `departmentsStorage.ts`, `shiftsStorage.ts`, `workLocationsStorage.ts`, `leavesStorage.ts`, `leaveTypesStorage.ts`, `hrPolicyStorage.ts`, `hrTasksStorage.ts`, `taskCategoriesStorage.ts`, `hrKpiStorage.ts`, `hrStaffStorage.ts`. Task notifications: extra/skip first-cut.

### Payroll / Google

Routes: `/hr/payroll`, `/hr/payroll-2`, `/hr/google-sheets`, commission, annual, reports, debts.

`payrollStorage.ts`, `payrollIslamStorage.ts`, `googlePayrollStorage.ts`, `payrollSyncLog.ts`, `payrollAdvances.ts` → `erp_payroll_*` / `erp_google_payroll_*` / `erp_payroll_sync_events` (90-day). Edge `google-payroll` keeps `google_oauth_tokens`. Live grid not a table.

### Containers / AI

Routes: `/containers/*`, `/ai/assistant`, `/ai/insights`.

`containerTypesStorage.ts`, `loadPlanStorage.ts` → container tables. AI: `AiAssistantPage.tsx` / `AiInsightsPage.tsx` build facts from SQL aggregates (counts, on-hand, invoice totals) — **not** `JSON.parse` of KV. `erp_ai_learning` optional (`ai/learning.ts` can stay local). Edge `ai-chat` unchanged (POST facts, rate limits). Computer vision still reads product images via `erp_media` URLs.

### Legal / ops / notifications

Routes: legal cases/contracts, tickets, suggestions, maintenance, assets, realestate, messages, `/admin/audit|settings|accounts`.

Empty modules map to empty tables. `useNotifications.tsx` → `erp_notifications` + realtime. `opsAudit.ts` → `erp_ops_audit`. Chat → SQL `employee_chat_*` only. `SettingsPage.tsx` / `companyProfileStorage.ts`: `erp_company_profile` exists in proposed SQL but **is not** one of the 133 live keys — create-on-write, no ETL.

### Auth / erp-access

Routes: `/login`; `ProtectedRoutes` + `RoleRouteGuard`.

| Current | After |
|---|---|
| `erp-access` `readKv(erp_employees_v1 / erp_portal_logins_v1 / erp_hr_staff_accounts_v1)` | `from('erp_employees')` / `erp_portal_logins` / `erp_hr_staff_accounts` (service_role) |
| JWT `app_role` admin\|hr\|employee, 15 min access | unchanged |
| Devices/sessions SQL | unchanged |
| Demo session `erp_demo_session` | browser only; cannot write RPC (needs staff JWT) |
| `useAuth` + `user_roles` | unchanged Supabase Auth path |

### Reports

`FinancialReportsPage`, `CommercialReportsPage`, `PayrollReportsPage`, `LoadingReportsPage`, dashboard: replace whole-array loads with filtered aggregates. Dashboard today `getItem('erp_shipments_v1')` → `erp_shipments` select.

---

## 6. Cache invalidation

Replace `erpCommittedCache` `Map<workspace::storage_key, whole JSON>` with per-entity React Query (already `QueryClientProvider` in `App.tsx`).

| Event | Invalidate |
|---|---|
| Insert invoice / party / product / employee | list query `[table, ws, 'list', …]` |
| Update/delete row | `[table, ws, id]` |
| Any stock movement, POS checkout, purchase post, GR, adjust | `['erp_stock_balances', ws]`, `[sku]`, item-card, sellable qty |
| `erp_post_journal` / checkout journals | `['erp_journal_reports', ws]`, party ledger, financial reports |
| Punch | `['erp_attendance', ws]`, today list, presence |
| Notification insert/read | `['erp_notifications', ws]` |

**Realtime:** only the six tables in §1.4. Handler: `queryClient.invalidateQueries({ queryKey: [table, workspace] })` (row id from payload.new.id when present).

**Remove:** 180s `FULL_RECONCILE_MS` full pull; 60s incremental KV pull; `postgres_changes` on `erp_sync_kv`; BroadcastChannel full-key refetch; `ensureCommittedKey` pulling a whole KV blob.

POS remaining: UPDATE on `erp_stock_balances` is enough; drop `broadcastPosStockRemaining` KV fake.

---

## 7. Application files requiring changes (grouped)

### 7.1 Delete or thin after phase 4

| File | Fate |
|---|---|
| `src/lib/cloudSync.ts` | Delete business hydrate/outbox/KV realtime. Keep at most a thin “workspace id + hasCloud” helper or fold into supabase client |
| `src/lib/erpStorage.ts` | Keep `isBrowserPersistKey` (JWT, prefs, drafts). Drop business-dataset classification used to route into committed cache |
| `src/lib/erpCommittedCache.ts` | **Delete** business Map. React Query is the cache |
| `src/lib/kvCas.ts` | Unused for business writes (row transactions supersede CAS). Leave gated until a later decision; do not enable `revision` as part of this mapping |
| `src/lib/cloudSyncMerge.ts` | Tombstone/union-merge helpers die with KV |
| `src/lib/durableLocalBackup.ts` | Stop backing up syncable business keys |

### 7.2 Storage modules → SQL repositories

Each `*Storage.ts` (and page `usePersistentRows`) becomes a repo: `select`/`upsert`/`rpc`. Representative set: `productCatalogStorage.ts`, `productMetaStorage.ts`, `inventoryStorage.ts`, `stockMovementsStorage.ts`, `salesInvoicesStorage.ts`, `posInvoicesStorage.ts`, `purchaseInvoicesStorage.ts`, `customersStorage.ts`, `suppliersStorage.ts`, `journalEntries.ts`, `accountsStorage.ts`, `employeesStorage.ts`, `attendanceStorage.ts`, `payrollStorage.ts`, `googlePayrollStorage.ts`, `warehouses.ts`, `slotting/layoutStorage.ts`, plus the rest listed in §4.

`posCloudCheckout.ts`: keep `rpc('erp_pos_checkout', { p_workspace_id, p_idempotency_key, p_payload })`. Stop `adoptAuthoritativeCloudRows`. Remaining from `data.remaining` / balances query.

### 7.3 Edge / auth

`supabase/functions/erp-access/index.ts`: read `erp_employees`, `erp_hr_staff_accounts`, `erp_portal_logins` — **not** KV. `ai-chat` stays. `google-payroll` stays on `google_oauth_tokens` + payroll SQL.

### 7.4 App shell

`src/App.tsx`: **no route redesign**. `QueryClientProvider` already present — use it. Hydrate skeletons wait on first query, not `whenCloudHydrated` full KV.

### 7.5 Deploy

`public_html` static Vite build **unchanged**. No SSR, no MySQL.

---

## 8. What this does NOT do

- **No production SQL apply.** `PROPOSED_SCHEMA.sql` is review-only.
- **No UI redesign** and no change to Arabic copy, POS cart layout, or route tree.
- **No MySQL** and no new engine.
- **No eltemna merge** with another tenant or database.
- **CAS `revision` / `erp_kv_cas` stay gated.** Row transactions supersede CAS; enabling CAS is a later decision, not part of this mapping.
- **No DROP of `erp_sync_kv` in first cut** (freeze in phase 3, drop later).
- **No DROP of Lovable unused tables** in this review.
- **No migration of secrets into this document** (password hashes, tokens, PII samples, map URLs, live lat/lng).
- **No import of `DEFAULT_*` / journal seed `JE-001`…`JE-006` / page `initial*` arrays.**
- **No full 22,901-row payroll diary** (90 days only).
- **Does not split `erp_stock_balances` by warehouse** (matches live POS RPC).
- **Does not make demo session server-authoritative** (anon revoked; RPC requires staff JWT).

*Generated for architecture review. Inspection date 2027-01-02. No secrets included. No SQL applied. No app code changed.*
