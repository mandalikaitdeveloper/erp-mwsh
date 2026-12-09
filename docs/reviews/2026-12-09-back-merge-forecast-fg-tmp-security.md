# Security evidence — back-merge-forecast-fg-tmp

Skill: backend-security-review, frontend-security-review
Scope: the item port of main #841/#842/#843 on `staging`: `packages/shared/src/forecast` (bound, `temporary_view`), `apps/api/src/modules/application/forecast/internal` (item read path, `itemGroupSalesJoin`), `forecast/recipe/recipe-bom.shared.ts`, `forecast/rm` (flag plumbing from main), `apps/web/src/features/forecast` (Sementara FG list on items, settings alerts), sidebar; commits 13182bccf..1923c8477
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` after this file is committed.
Status: PASS

## Backend Security Review

Main's evidence (`2026-12-08-forecast-fg-tmp-security.md`, `2026-12-08-forecast-group-alerts-security.md`) covers the flag, the boost, and the RM routes. This review covers the port delta only.

- A01 / API1 / API5: not found. No route, permission key, or scope changed. The item list keeps `forecast:read`; RM routes keep `forecast:rm:read`.
- A05 Injection: not found. The Main Bottle filter in `itemGroupSalesJoin` is a static `Prisma.sql` fragment; no user value enters it.
- A08 / S10–S14: not found. `temporary_view` changes only the read projection on items. API tests assert the stored `fg_safety_stocks` rows do not change.
- BR5 (S8): the boost reads item rows only; the legacy RM BOM keeps `item_id: null` and reads old FG rows, as on `staging` before.
- N+1 / resource limits: not found. No query per row; the 50,000 row caps stay.
- Input validation: the member percentage bound widens to 999.99 (`Decimal(5,2)` limit), so a stored value always parses and an overflow value is rejected before Prisma.
- A09 / A10: n/a: no log or error path changed.

## Frontend Security Review

- `/forecast/tmp` (`forecast.read`) and `/forecast/rm-tmp` (`forecastRm.read`) keep their `beforeLoad` guards; the backend stays the authority.
- The Sementara FG list sends `temporary_view: true` through `apiFetch` with the shared schema. No Web Storage, no `innerHTML`, no new dependency, no `VITE_*` change.
- Alert removal is presentation only; the API still returns `diagnostics` and `warning_count`.
