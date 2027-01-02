# Relational migration progress

Branch: `refactor/full-relational-database`  
Production apply: **blocked** (schema, data, Edge Functions, public_html).  
Gated KV CAS migrations: **not applied**.

| Milestone | Status | SHA | Notes |
|---|---|---|---|
| Checkpoint + coverage | done | | 133 keys in COVERAGE.md |
| Corrected schema on isolated Postgres | done | | `20270103*` pack, no workspace fallback |
| Stock + financial RPCs | done | | canonical stock + POS/sales/purchase/returns/treasury/journal |
| Isolated ETL + reconcile | done | | localhost-only; archive commercial; full payroll log |
| Typed repositories + TanStack Query | done | | `src/lib/db/*`; Query bridge in App |
| Domain cutover | done | | SQL hydrate, erp-access/ai-chat SQL, POS/sales/purchase RPCs |
| Remove KV business path | done | | no KV fallback after SQL hydrate; no business IDB restore |
| Tests, build, ZIP, cutover runbook | done | | isolated schema/ETL/cutover tests; METRICS.json; dist ZIP at public_html.zip; production apply still blocked |

## Rules in force

- No dual-write / KV fallback after a domain is cut over.
- No hardcoded workspace in `erp_current_workspace`.
- Password hashes only in `private` schema.
- Do not drop payroll logs or historical KV; archive instead.
- Do not clamp negative historical stock.
- Cashier shift workflow is not in this branch.
