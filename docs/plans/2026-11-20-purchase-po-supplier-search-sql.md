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
| build | T1 | claude:sonnet-5-5 | f73f616f4 → 4f5bea403 → 51de14c13 | `bun run --cwd apps/api test:migration src/test/migration/purchase-index-plans.test.ts`; `bun run --cwd apps/api test src/test/purchase/po` | 0 | RED: lookup assertion failed. First fix was Fallback B; the user asked for the full goal, so 51de14c13 resolves the match in SQL. 265 pass, 854 pass. Lesson: see Record |
| security | T1 | claude:sonnet-5-5 | 51de14c13 → 98551ab8c | `bun run check:security` | 0 | `docs/reviews/2026-11-20-purchase-po-supplier-search-sql-be-security.md`, PASS |
| code review r1 | T1 | codex:gpt-6-luna medium | ae0466f9f | `codex exec -s read-only` | 0 | REVISE, F1 medium accepted and fixed: `docs/reviews/2026-11-20-purchase-po-supplier-search-sql-code-branch-r1.md` |
| code review r2 | T1 | codex:gpt-6-luna medium | 2b4a65a0e | `codex exec -s read-only` | 0 | APPROVED: `docs/reviews/2026-11-20-purchase-po-supplier-search-sql-code-branch-r2.md` |
| verify | T1 | claude:sonnet-5-5 | 51de14c13 | `backend-verify.ts --skip shared,migrate` | 0 | all steps green (see Record) |

## Record

Backend verification (code commit 51de14c13; later commits add records only):
- bun ✅  prisma ✅  migrate ⏭️ skipped (no schema change)
- conventions ✅  arch ✅  typecheck ✅
- shared ⏭️ skipped (no contract change)  test ✅  parity ✅
- web ✅  security ✅ PASS (evidence `docs/reviews/2026-11-20-purchase-po-supplier-search-sql-be-security.md`)
- migration-test ⏭️ not requested  bun audit ⏭️ no dependency change
- T9 planner suite: 265 pass, 0 fail. PO tests: 854 pass, 0 fail.
- A first full-suite run failed 114 tests while another worktree ran `bun test` on the same `flamboyan_test` and `REDIS_DB=4`. The rerun alone passed. The failures were in Supplier, Fragrance, and forecast tests that this change does not touch.

Design (shipped): `matched_suppliers AS MATERIALIZED` (name `ILIKE` plus the category SQL); `supplier_po` reads `purchase_orders` through `CROSS JOIN LATERAL (... WHERE supplier_id = ms.id OFFSET 0)`; `text_po` keeps the four text branches; `NOT EXISTS` removes overlap. No supplier id list and no `int[]` parameter cross into JavaScript. Variants A, A', A'', and the double fence are in the r1 review record.

Planner numbers (20,000 POs): mid 0.33 ms (was 3.6), selective 0.30 ms (0.28), broad 18.5 ms (17.3).

QA report: n/a — solo mode

Lessons: L199 (LATERAL needs OFFSET 0 to keep an index probe). Follow-up: add its rule line to `backend-database/references/queries.md` on a `docs` branch. No lesson for the BLOCKED r2 attempt: a one-step slip, fixed at once; L099 covers it.
