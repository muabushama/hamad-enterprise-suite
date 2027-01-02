# Integration report — unified AI + POS baseline

## Result

- Branch: `integration/unified-baseline`
- Checkpoint of local POS/inventory/realtime work: `checkpoint/eltemna-working-20270102` @ `e1900ca949c2debac97807a17acd24d0eefb815a`
- Merge of `origin/integration/ai-handoff` (tip `2bed659102944d97ff87c4f18fc6c1b738c04f26`, feature `e719ed0`) into that checkpoint: `bfee4ec0cf182e770c5ddccf25c8204b3760f610`
- Integration commit (auth hardening + this report): see `git log -1` on `integration/unified-baseline`
- Base: `0435ab4`
- Not merged into `eltemna` / `main`
- Edge Function **not** deployed. No production SQL, no production data changes, no localStorage refactor.

## Strategy

The handoff was two commits on the same parent as local work (`0435ab4`). Local verified work was committed first, then `integration/unified-baseline` was branched from that checkpoint and `origin/integration/ai-handoff` was merged with `ort` (no cherry-pick needed). No force push, hard reset, or unrelated-history merge.

Untracked operational dumps left out of git: `scripts/_push-catalog-payload.json`, `scripts/wipe-non-hr-kv.mjs`.

## Conflicts

Git reported **no conflict markers**. Auto-merge of `src/main.tsx` kept both:

- POS/sync boot: `initializeCloudSync()`, `installLiveReleaseWatch()`, and keyed `erp-cloud-data-updated` (password migration only when `erp_employees_v1` is in the event)
- AI watcher: `startCompanyModelWatcher()` after existing init

`worker/index.ts` had no local edits; only the `/api/ai-chat` branch was taken from the handoff and then adjusted for ERP JWT forwarding. `/api/erp-sync`, websocket, upload, media, and migrate routes are unchanged.

## Preserved

- POS realtime, remaining-stock broadcast, atomic checkout path, invoice filters, discount gate, pending/quotes workspace
- Computer Vision route, menu, and page (`/containers/vision`) — handoff CV hide was not included
- APK / `mobile/` binaries — not touched
- `cloudSync.ts` was not modified by the AI branch

## AI snapshot compatibility

`src/lib/ai/systemIndex.ts` still calls current storage loaders:

`loadCatalog`, `loadInventory`, `loadSalesInvoiceRows`, `loadPurchaseInvoiceRows`, `loadEmployees`, `loadAttendance`, `loadLeaves`, `loadHrTasks`, `loadCompanyProfile`, `loadTreasuryTransactions` (`erp_treasury_transactions_v1`), `loadPosInvoiceRows` (`erp_pos_invoice_rows_v1`).

Read-only. `companyModel` retrains on existing events and does not `save*` / `flushCloudSync`.

## Security — `ai-chat`

Handoff shipped `verify_jwt = false` with **no request authentication**. Gateway JWT skip is still required because ERP uses a custom access JWT (`app_role`), not Supabase Auth. The function now enforces auth itself.

| Control | Behavior |
| --- | --- |
| Authentication | HMAC-verify ERP access JWT with the same secret as `erp-access`. Reject missing/invalid/expired tokens and `role=anon` (publishable key). |
| Authorization | `admin` allowed. `hr` allowed only when `erp_hr_staff_accounts_v1` has `permissions.manageAi === true`. `employee` and everyone else: 403. |
| Rate limit | 20 POST / 60 GET per session per minute. 429 + `Retry-After`. |
| Payload | Max 24 576 bytes; question 2000; answer 6000; 40 facts × 400 chars. |
| Secrets | Provider keys stay in Edge env only. Client sends publishable `apikey` + ERP `Authorization`. Worker no longer overwrites the caller token with the anon key. |
| Deploy | Source only. Function is **not** live until an authorized `functions deploy`. |

Local neural chat still falls back to fact-grounded text if the function returns 401/403/network.

## Tests

`npx vitest run` on:

- `src/test/aiSystemChat.test.ts`
- `src/test/aiTraining.test.ts`
- `src/test/aiForecast.test.ts`
- `src/test/aiChatProviderAuth.test.ts`
- `src/test/posStockDeduction.test.ts`
- `src/test/posCheckoutAtomic.test.ts`
- `src/test/posDiscountRequests.test.ts`
- `src/test/cloudSyncRealtime.test.ts`
- `src/test/dataTableFilters.test.ts`

**9 files, 43 tests, all passed.**

`npm run build` succeeded (Vite 5.4.19). `ComputerVisionPage` remains in the production bundle.

## Follow-up (not done)

1. Authorized deploy of `ai-chat` after this source lands.
2. Global localStorage / server-authoritative cache work stays on its own plan.
3. Do not merge this branch to `eltemna` until product review.
