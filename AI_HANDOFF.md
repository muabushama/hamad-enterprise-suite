# AI handoff — `integration/ai-handoff`

## Original source branch

- Working branch: `work/pixel01`
- Base (also `main` / `origin/eltemna` at handoff time): `0435ab4`
- Remote: `https://github.com/muabushama/hamad-enterprise-suite.git`

## Source and handoff commit IDs

- Source / parent: `0435ab4` — *Fix attendance geofence and GPS, slim the Android app, and ship Temna 2.6.*
- Handoff branch: `integration/ai-handoff`
- Handoff commit: filled in the follow-up docs commit on this branch (`git log -1 --format=%H`)

## What this delivers

ERP system chat no longer depends on Vercel. Facts are read from live local ERP stores. A local company index (Naive Bayes + TF-IDF) retrains when catalog/HR/sales events fire. Reply text is generated from those facts; **GPT-4o-mini** (OpenAI) via Supabase Edge Function `ai-chat` polishes/generates Arabic from the same facts. Numbers are not invented by the LLM.

Computer Vision UI hiding and APK files were **not** included (unrelated WIP on `work/pixel01`).

## Changed files

### Added

- `src/lib/ai/companyModel.ts` — live company index, retrain on ERP events
- `src/lib/ai/generateAnswer.ts` — fact-grounded answer generation
- `src/test/aiSystemChat.test.ts`
- `supabase/functions/ai-chat/index.ts` — OpenAI/HF/Gemini proxy; CORS; no JWT
- `AI_HANDOFF.md`

### Modified (AI)

- `api/ai-chat.ts` — deprecated comment (Vercel leftover; SPA no longer calls it)
- `src/components/ai/LlmConnectionCard.tsx` — secrets live in Supabase, not Vercel
- `src/components/ai/SystemChatPanel.tsx` — generate from snapshot + optional neural reply
- `src/lib/ai/provider.ts` — `GET/POST` `${VITE_SUPABASE_URL}/functions/v1/ai-chat`
- `src/lib/ai/questionEngine.ts` — HR/treasury intents, retrieval, company-model classify
- `src/lib/ai/systemIndex.ts` — read-only snapshot: employees, attendance, leaves, tasks, treasury, POS, company name
- `src/main.tsx` — `startCompanyModelWatcher()`
- `src/pages/ai/AiAssistantPage.tsx` — chat shell + company-model card
- `supabase/config.toml` — `[functions.ai-chat] verify_jwt = false`
- `worker/index.ts` — `/api/ai-chat` forwards to Supabase function instead of Vercel

## Required migrations and dependencies

- **No Postgres migrations.** No new tables.
- **No new npm packages.**
- **Supabase Edge Function** `ai-chat` must be deployed (`npx supabase functions deploy ai-chat --project-ref zqaujjvipypanhushgjw`).
- **Secrets** (Edge Function env, never in git / `.env` client):
  - `OPENAI_API_KEY` (required for neural generation)
  - optional `OPENAI_MODEL` (default `gpt-4o-mini`)
- Client already has `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`.

## Shared-file modifications

| File | Why it is shared | What changed | POS / inventory / realtime impact |
| --- | --- | --- | --- |
| `src/main.tsx` | App boot | Starts AI watcher after existing boot/sync | Listen-only. Does not write POS/inventory keys. |
| `src/lib/ai/systemIndex.ts` | Reads many storage modules | Extra **loads** of employees, attendance, leaves, tasks, treasury, POS invoices | **Read-only.** Does not call `save*` or `flushCloudSync`. |
| `src/lib/ai/companyModel.ts` | Listens to existing events | `storage`, `erp-catalog-updated`, `erp-employees-changed`, `erp-attendance-changed`, `erp-leaves-changed`, `erp-hr-tasks-updated`, `erp-cloud-data-updated`, `erp-payroll-changed`, `erp-receipts-updated` | Retrain debounce 700ms. Does not mutate those stores. |
| `worker/index.ts` | Cloudflare/Hostinger worker | Only the `/api/ai-chat` branch now proxies to Supabase | `erp-sync`, upload, media, migrate paths unchanged. |
| `supabase/config.toml` | Shared functions config | Adds `ai-chat` JWT skip (same as `google-payroll` / `erp-access`) | No change to other functions. |

`src/lib/cloudSync.ts` is **not** modified on this branch.

AI still uses `sessionStorage` for provider probe cache (`erp_ai_provider_status_v1`) and existing `erp_ai_learning_v1` for thumbs up/down (unchanged module).

## Integration considerations

- Parallel localStorage/sync refactor: snapshot loaders (`loadSalesInvoiceRows`, `loadCatalog`, `loadInventory`, `loadEmployees`, …) must keep working or AI facts go stale. Prefer adapting `systemIndex.ts` loaders if key names change.
- Do not route AI writes through `erp_sync_kv`. Chat is derived state.
- GoDaddy static hosting: SPA calls Supabase function directly; worker proxy is only for leftover `/api/ai-chat` clients.
- If OpenAI secret is missing, chat still answers from local generation; neural badge will not appear.
- Merge conflict likely in `src/main.tsx` (boot) and `worker/index.ts` if the other branch touches the same fetch router.

## Intentionally excluded from this branch

- Computer Vision route/menu hide (`App.tsx`, `AppSidebar.tsx`, container dashboard/shipping, `permissions.ts`)
- APK binaries under `mobile/`
- Duplicate `.gitignore` `.vercel` line
- Secrets, `.env`, `.env.vercel`

## Test and build results

- `npx vitest run src/test/aiSystemChat.test.ts src/test/aiTraining.test.ts src/test/aiForecast.test.ts` — **12 passed** (3 files)
- `npm run build` — **succeeded** (Vite 5.4.19)

## Merge policy

Do **not** merge this branch into `main` or `eltemna` as part of this handoff. Integrate after the sync/localStorage work lands, then resolve shared files above.
