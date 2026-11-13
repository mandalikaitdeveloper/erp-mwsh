# Backend security evidence — SOP debt of PR #299, PR #306, and commit b1870273

Skill: backend-security-review
Scope: apps/api (PR #299: `forecast/rm/anchor-group/anchor-group.read.shared.ts`, `forecast/rm/internal/rm-planning.source.shared.ts`, `forecast/rm/internal/rm-planning.read.shared.ts`; PR #306: `inventory/rm/stock/stock.service.ts`, `forecast/internal/forecast.stock.shared.ts`, `forecast/rm/internal/rm-planning.scope.shared.ts`; b1870273: `inventory/rm/stock/import/bulk/bulk.upsert.ts`, `inventory/fg/stock/import/bulk/bulk.upsert.ts`, `inventory/rm/stock/import/import.service.ts`) and the contract `packages/shared/src/forecast/rm/rm-planning.schema.ts`
Findings: no high or medium finding. One low finding: the FG stock import preview has no thousands-dot check (S12). Correction 2026-11-13: FG rejects "1.580" (QTY must be an integer), but "1.000" reads as 1 and "12,5" as 125. Fixed by plan 2026-11-13 (BR7).
Remediation: none needed for the gate. The low finding is an open question for the user in `docs/modules/inventory/rm-stock/README.md`.
Re-review: The three changes went to `main` before this gate ran (lesson L150); this review ran on 2026-11-12 on the merged code. Checked: authorization (no route, permission key, or middleware changed; `check:conventions` BSEC001 passes in the API gate); SQL (tagged templates and `Prisma.join` only, no `$queryRawUnsafe`; the exact-month reads use the `(rm_id, location_id, stock_condition, period_month)` unique index and scan less than the former `DISTINCT ON` over every earlier month; one query per call, the summary keeps its 12-month cap); input (no request schema changed; the thousands-dot pattern is anchored and linear, and its message echoes the caller's own cell); data exposure (`yield_per_anchor_unit` is a group setting already readable through the anchor group read; it is now also on the planning row for `forecast:rm:read` holders, with no secret); integrity (the new period row is created in the import transaction after the warehouse share lock and the parent row lock, so two parallel imports of one item run in order; the row has the carried quantity and no movement, so no balance changes; `rm_stock_period_unique` and `fg_stock_period_unique` back the write; the ledger, its lock order, and posted movements are unchanged). Business rules BR1–BR7 each name a test in `docs/modules/inventory/rm-stock/README.md`. `bun run check:security --base 4e59151b` after this file is added.
Status: PASS

## Coverage

- Idempotency: not found. A second import of the same row writes nothing (`bulk.test.ts`, RM and FG, "a second import writes nothing").
- Race conditions: not found. The parent row lock orders the read and the create (`bulk.upsert.ts`).
- N+1: not found. No new query in a loop; the import keeps one transaction per row as before.
- OWASP Top 10:2025 and API Top 10:2023: n/a for access control, authentication, SSRF, misconfiguration, and components (no route, credential, outbound call, config, or dependency changed); not found for injection (tagged templates), unrestricted resource use (bounded reads), and data exposure (one business number).

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/inventory/rm/stock/import/*`, `/inventory/fg/stock/import/*` (execute) | ok: the server computes `qty_before` | ok: second import writes nothing | ok: unchanged `requirePerm` | n/a: no owner scope on stock | ok for RM (thousands dot rejected); low finding for FG | ok: no movement changed | ok: unchanged parser and formula handling |
