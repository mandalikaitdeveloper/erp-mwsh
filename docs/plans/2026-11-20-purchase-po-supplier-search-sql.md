# Plan: purchase PO supplier search SQL

Date: 2026-11-20 · Branch: `refactor/purchase-po-supplier-search-sql` (flow §2.0) · Tier: Fast · Job: refactor
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: issue #360 (S04-F1 of `docs/reviews/2026-11-19-purchase-flow-simplify-code-full-r1.md`). The PO list search loads every supplier id whose name matches into JavaScript, also suppliers outside the category scope.
- Expected result: the supplier name match runs inside the scoped search SQL. Only the bounded PO page of ids crosses into JavaScript. Results, totals, and the selective plans stay the same.
- Non-goals: the per-item line list (`listLines`, Prisma OR); new indexes; the contract.

## Design

Today `po.service.ts:467` runs `SELECT id FROM suppliers WHERE name ILIKE $1` and binds the ids as one `int[]` into the `matched_ids` CTE (`po.service.ts:468-469`).
The comment at `po.service.ts:464-466` says a supplier join inside the union inflates the planner estimate. So the change must keep the measured plans of `docs/reviews/2026-11-19-purchase-flow-simplify-code-be-planner.md`.
Approach A: a `matched_suppliers AS MATERIALIZED` CTE (name `ILIKE` plus the category SQL) in the same statement. The supplier branch of `matched_ids` reads `purchase_orders WHERE supplier_id IN (SELECT id FROM matched_suppliers)`.
Fallback B, only when A fails the planner assertions: keep the lookup, and add the category SQL to it. Record the measured plans of A in the Record.
Test: `apps/api/src/test/migration/purchase-index-plans.test.ts` T9 case. Add the assertion that the list sends no supplier id lookup and no `int[]` parameter (fails first). Keep the selective plan assertions (`purchase_orders_supplier_id_po_date_idx`, no PO seq scan) and the Prisma oracle checks.
Coverage: behavior is unchanged; the oracle tests over filters, paging, wildcards, and category scope prove it.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| build | T1 | claude:sonnet-5-5 | f73f616f4 → 4f5bea403 | `bun run --cwd apps/api test:migration src/test/migration/purchase-index-plans.test.ts`; `bun run --cwd apps/api test src/test/purchase/po` | 0 | RED: lookup assertion failed. A and A' failed 2 planner tests (Record). Fallback B: 265 pass, 0 fail; PO tests 854 pass, 0 fail. no lesson |
| security | T1 | claude:sonnet-5-5 | 4f5bea403 → ae0466f9f | `bun run check:security` | 0 | `docs/reviews/2026-11-20-purchase-po-supplier-search-sql-be-security.md`, PASS |
| code review | T1 | codex:gpt-6-luna medium | ae0466f9f → 37968ca24 | `codex exec -s read-only` | 0 | r1 REVISE, F1 medium rejected (Fallback B): `docs/reviews/2026-11-20-purchase-po-supplier-search-sql-code-branch-r1.md` |
| verify | T1 | claude:sonnet-5-5 | 37968ca24 | `backend-verify.ts --skip shared,migrate` | 0 | all steps green; log `/tmp/purchase-po-supplier-search-sql/verify.log` |
| T1 | be | BE | service query | `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/test/migration/purchase-index-plans.test.ts` | `backend-database`, `backend-testing` | `bun run --cwd apps/api test:migration src/test/migration/purchase-index-plans.test.ts` (new assertion fails first, then all pass); `bun run --cwd apps/api test src/test/purchase/po` | – |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet as an Orca agent (user, 2026-11-20)
- Code reviewer: codex:gpt-6-luna, effort medium
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Backend verification (final commit 37968ca24; later commits add records only):
- bun ✅  prisma ✅  migrate ⏭️ skipped (no schema change)
- conventions ✅  arch ✅  typecheck ✅
- shared ⏭️ skipped (no contract change)  test ✅  parity ✅
- web ✅  security ✅ PASS (evidence `docs/reviews/2026-11-20-purchase-po-supplier-search-sql-be-security.md`)
- migration-test ⏭️ not requested  bun audit ⏭️ no dependency change
- T9 planner suite: 265 pass, 0 fail. PO tests: 854 pass, 0 fail.

Approach A measured (fails the planner assertions, so Fallback B shipped):
- A: `matched_suppliers AS MATERIALIZED` + `supplier_id IN (SELECT id FROM matched_suppliers)`. 2 tests fail: Seq Scan `purchase_orders`, 20,000 rows, in the supplier-name selective case (execution 15.8 ms, shared_hit 848) and in "selective search has no large scans".
- A': same CTE with `supplier_id = ANY(ARRAY(SELECT id FROM matched_suppliers))`. The same 2 tests fail with the same Seq Scan.
- B (shipped): the lookup stays a separate statement and carries the category SQL. T9 asserts one lookup, scoped by category, and keeps the `int[]` parameter.

CODE review r1 (codex gpt-6-luna): F1 medium "ids still cross into JavaScript" rejected with the evidence above. Open for the user: the plan goal "no id list in JS" is not reached; a per-search cap or an id range probe needs a measured need first.

QA report: n/a — solo mode

Lessons: none — no incident; the plan anticipated Fallback B
