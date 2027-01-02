# Relational migration progress

Branch: `refactor/full-relational-database`  
Production apply: **blocked** (schema, data, Edge Functions, public_html).  
Gated KV CAS migrations: **not applied**.

| Milestone | Status | SHA | Notes |
|---|---|---|---|
| Checkpoint + coverage | in_progress | | CAS/Button/docs + this manifest |
| Corrected schema on isolated Postgres | pending | | |
| Stock + financial RPCs | pending | | |
| Isolated ETL + reconcile | pending | | |
| Typed repositories + TanStack Query | pending | | |
| Domain cutover | pending | | |
| Remove KV business path | pending | | |
| Tests, build, ZIP, cutover runbook | pending | | |

## Rules in force

- No dual-write / KV fallback after a domain is cut over.
- No hardcoded workspace in `erp_current_workspace`.
- Password hashes only in `private` schema.
- Do not drop payroll logs or historical KV; archive instead.
- Do not clamp negative historical stock.
- Cashier shift workflow is not in this branch.
