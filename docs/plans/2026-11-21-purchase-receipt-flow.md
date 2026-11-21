# Plan: purchase receipt flow

Tier: Full · Branch: `feature/purchase-order-tracking` (user decision: continue on PR #378) · Module docs: [`docs/modules/purchase/receipt-flow/`](../modules/purchase/receipt-flow/README.md)

## Change brief

One supplier delivery gets one record: the Tracking shipment carries the SJ, and "Tandai Tiba" creates its QC incoming ([ui.md](../modules/purchase/receipt-flow/ui.md#tandai-tiba-dialog), [api.md](../modules/purchase/receipt-flow/api.md#new-endpoints)). For every incoming created after the release (`coverage_rule = COUNT`), the PO Open drops at the QC count, the arrival cap also subtracts received but uncounted goods, and a REJECT waits for a Purchasing follow-up ("minta pengganti" or "tutup kurang") ([flow.md](../modules/purchase/receipt-flow/flow.md)). The PO loses its destination warehouse; QC picks it at Penyerahan RM, where the "Kertas Tester" paired-FG rule moves ([data.md](../modules/purchase/receipt-flow/data.md)). Records in progress finish under the old rules (BR12). The Tracking production form names the supplier's production (BR14), and an appended manual PO line gets the master price (BR10, F4).

Non-goals: F1 approval without hierarchy (README BR11, separate delivery); supplier return or claim documents; payment terms after a REJECT or a remainder cancel; charge conversion on a currency change; invoice matching (README Scope).

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| ARC | Mikael Aditya N | T1, T2, T3 | contract SHA recorded, shared gate and app type checks green | BE, FE (Mikael Aditya N) |
| BE | Mikael Aditya N | T4–T9 | BE tasks green, security checkpoint closed, CODE review per track APPROVED | ARC records (Mikael Aditya N) |
| FE | Mikael Aditya N | T10–T16 | FE tasks green, strict parity after merge, CODE review per track APPROVED | ARC records (Mikael Aditya N) |
| ARC (records) | Mikael Aditya N | T17, T18 | module docs, PRD, Postman, and replaced rules updated before the branch CODE review | QA (Mikael Aditya N) |
| QA | Mikael Aditya N | T19–T22 | QA report PASS, user black box sign-off | user (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | contract | ARC | migration + shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_purchase_receipt_flow/`, `packages/shared/src/purchase/tracking/tracking.schema.ts` (+ test), `packages/shared/src/purchase/po/po.schema.ts` (+ test), `packages/shared/src/purchase/po/reject-followup/reject-followup.schema.ts` (+ test), `packages/shared/src/qc/incoming/incoming.schema.ts` (+ test), `packages/shared/src/enums.ts`; `destination_warehouse_slug` stays in the PO request schemas, marked deprecated (accepted, ignored after T7; see N5); the QC incoming and lot response `destination_warehouse` becomes nullable, with the null fallback in its four web readers `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `incoming-list-table.tsx`, `apps/web/src/features/qc/handover/components/handover-editor.tsx` (solo rule, feature-plan L115; see N6); no file under `apps/api/src/` (flow §6.2) | `backend-database`, `backend-dev-flow` | D01, D13, H01, H06, L111 | two-phase migration (see N1); the existing `bun run --cwd apps/api test:migration` suite stays green (the new migration regression test comes in T4, §6.2 step 2); the new and changed shared schema tests red then green; `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | – |
| T2 | contract | ARC | self-review | – | `backend-code-review` | D13, H06 | ledger row `self-review ARC`: data.md invariants present in the migration, every changed contract of api.md in the shared schemas | T1 |
| T3 | contract | ARC | hand-off | – | none (hand-off) | – | contract SHA recorded in Execution Context; hand-off to BE and FE | T2 |
| T4 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts`, `apps/api/src/modules/application/purchase/tracking/` (route, controller, service, schema re-export), `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (create refusal, cancel reopens the shipment), `apps/api/src/test/purchase/tracking/tracking.arrival.test.ts`, `apps/api/src/test/qc/incoming/`, `apps/api/src/test/migration/purchase-receipt-flow.test.ts`, `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/<ts>_qc_destination_nullable/` (see N6), the `apps/api/src/modules/application/qc/` readers of a QC incoming or lot destination | `backend-endpoint`, `backend-testing` | S01, S05, S11, D12, D14, A02, T01, T07, T08 | second migration in two phases (N6): destinations nullable, lot FK on (`incoming_id`, `qc_warehouse_id`), then `bun run --cwd apps/api typecheck` green; migration regression test for N1 and N6 (LEGACY backfill, `source_kind = COUNT` backfill, CHECKs, partial unique indexes, nullable destinations) with `bun run --cwd apps/api test:migration`; failing tests first: AC1–AC3, AC6, AC14, AC18, AB1, AB2 (parallel arrival under the cap), AB5; T08 for the arrival: replay with the same key and payload returns the first response, the replay carries `replayed: true`, the same key with another payload answers 409 `IDEMPOTENCY_CONFLICT`, the same key sent in parallel creates one QC incoming, the same key from another actor is not a replay (key scoped per actor); T07 for a QC cancel racing a second arrival (held lock, the shipment ends with one incoming); `NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/tracking src/test/qc/incoming` | T3 |
| T5 | be | BE | service (coverage) | `apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts`, `purchase.coverage.utils.ts`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (receive and counts by `coverage_rule`), PO detail and Tracking and QC detail mappers, tests under `apps/api/src/test/purchase/` and `apps/api/src/test/qc/incoming/` | `backend-database`, `backend-testing` | D09, D13, D14, S12, T07, H04 | failing tests first: AC4, AC5, AC6 cap, AC17 (LEGACY), AC20 four quantities equal on the three reads; T07 held-lock races: receive racing an arrival (cap never passed), count racing a remainder cancel (Open never negative), two counts of one lot (one posting); same bun test command plus `src/test/purchase` | T4 |
| T6 | be | BE | endpoint (reject follow-up) | `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`, `apps/api/src/modules/application/purchase/po/reject-followup/` (route, controller, service, schema re-export), `apps/api/src/modules/application/purchase/purchase.route.ts`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (decision creates, correction voids), tests | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S11, S14, D11, D12, D13, D14, T07, T08 | failing tests first: AC7–AC10, AC21, AB3 (parallel outcomes), VOIDED on a decision correction with the reversing correction; T08 for the follow-up: replay with `replayed: true`, same key with another payload 409, same key in parallel one effect, the same key from another actor is not a replay (key scoped per actor); T07: a decision correction racing a REPLACE follow-up (one of VOIDED or DONE wins, coverage moves once); bun test command on `src/test/purchase src/test/qc` | T5 |
| T7 | be | BE | service (destination) | `apps/api/src/modules/application/purchase/po/po.service.ts`, `purchase/po/approval/` (gate), `purchase/po/candidates/candidates.service.ts`, `apps/api/src/modules/application/qc/handover/` (service, `internal/fg-pair.shared.ts`), `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (no PO destination), `apps/api/src/modules/integration/purchase-order/purchase-order.service.ts`; tests that assert PO destination behavior: `apps/api/src/test/purchase/po/po.destination-warehouse.test.ts`, `po.completeness-gate.test.ts`, `completeness.utils.test.ts`, `apps/api/src/test/integration/purchase-order.service.test.ts`, `openapi.test.ts`; the other callers found by `rg -l destination_warehouse apps/api/src/test` keep compiling because the field stays accepted | `backend-endpoint`, `backend-testing` | A08, S10, D13, H06, T01 | failing tests first: AC11, AC12, AC13, AB4, pre-release lot default changeable (Q9), pre-release handover keeps its destination, a sent `destination_warehouse_slug` is ignored, the integration response gives `destination_warehouse: null` for a new PO; bun test command on `src/test/purchase src/test/qc src/test/integration` | T6 |
| T8 | be | BE | self-review | – | `backend-code-review` | all task rules | ledger row `self-review BE` | T7 |
| T9 | be | BE | hand-off | – | none (hand-off) | – | track settled after the security checkpoint and the per-track CODE review; hand-off to ARC records | T8 |
| T10 | fe | FE | api-client | `apps/web/src/features/purchase/tracking/tracking.service.ts`, `tracking.queries.ts`, `use.tracking.ts`, `apps/web/src/features/purchase/po/po.service.ts`, `po.queries.ts`, `use.po*.ts` (reject follow-up), tests under `apps/web/src/test/purchase/` | `frontend-api-client`, `frontend-testing` | FA02, FQ01, FQ07, FS10 | failing logic tests first (exact `apiFetch` call lists, one `idempotency_key` per dialog open); `bunx vitest run --config vitest.logic.config.ts src/test/purchase` | T3 |
| T11 | fe | FE | form + ui (Tracking) | `apps/web/src/features/purchase/tracking/components/` (shipments section, new arrival dialog, shipment form lock, production dialog wording, items table header), tests | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF05, FU08, DS-F04, DS-M01, DS-W01 | UI tests for AC2, AC3, AC14, AC18, AC19; `bunx vitest run --config vitest.ui.config.ts src/test/purchase/tracking` | T10 |
| T12 | fe | FE | form + ui (PO detail) | `apps/web/src/features/purchase/po/components/po-detail*.tsx`, `po-qc-coverage.tsx`, new reject follow-up section and dialog, removal of the Catat Kedatangan entry (`po-detail-actions.tsx`, `apps/web/src/features/qc/incoming/components/incoming-create-dialog.tsx` caller), tests | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF05, FS01, DS-G06, DS-M01 | UI tests for AC1, AC7–AC10, AC20, AC21 (hidden action for the decider); `bunx vitest run --config vitest.ui.config.ts src/test/purchase/po` | T10 |
| T13 | fe | FE | form (handover) | `apps/web/src/features/qc/handover/components/handover-editor.tsx`, `handover-forms.ts`, `handover.service.ts`; read-only labels in `handover-detail.tsx`, `handover-list-table.tsx`, `handover-approval-dialog.tsx`, `handover-receive-dialog.tsx`, `handover-print.ts`, `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `incoming-list-table.tsx`, `incoming.service.ts` (a destination may be null); tests under `apps/web/src/test/qc/` (`qc.fixtures.ts`, `handover/`) | `frontend-forms`, `frontend-testing` | FF01, FF05, DS-O02 | UI and logic tests for AC12, AC13 (FG options only for paired testers), pre-release default changeable; vitest logic and ui on `src/test/qc/handover` | T10 |
| T14 | fe | FE | form (PO wizard) | in `apps/web/src/features/purchase/po/components/form/`: `po-editor.tsx`, `po-line-editor.tsx`, `po-editor-defaults.ts`, `po-form-payload.ts`, `po.form.schema.ts`, `po-wizard-steps.ts`, `po-form-path.ts`, `po-wizard-summary-step.tsx`, `use-clear-warehouse-error.ts`, `use-incomplete-keys.ts`, `po-draft-diff.ts`; `apps/web/src/features/purchase/po/po-incomplete.ts`; tests in `apps/web/src/test/purchase/po/` found by `rg -l destination_warehouse apps/web/src/test/purchase` | `frontend-forms`, `frontend-testing` | FF01, FF02, FT01 | failing test first: appended line gets the master price (AC15, F4); destination field removed (AC11); vitest logic and ui on `src/test/purchase/po` | T10 |
| T15 | fe | FE | self-review | – | `frontend-code-review` | all task rules | ledger row `self-review FE`; `bun run check:parity` (warnings only before the merge) | T11, T12, T13, T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | track settled after the security checkpoint and the per-track CODE review; hand-off to ARC records | T15 |
| T17 | docs | ARC | docs (records) | `docs/modules/purchase/receipt-flow/` (status implemented), `docs/modules/purchase/flow-simplify/README.md` (BR4, BR5, BR8, BR10, BR11 replaced, link to receipt-flow), `docs/modules/purchase/tracking/README.md` (BR10 and the production wording), `docs/modules/qc/handover-to-fg/README.md` (BR1–BR4 replaced), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | L062 | `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api postman:validate`; links resolve | T9, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | records commit before the whole-branch CODE review; hand-off to QA | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-11-21-purchase-receipt-flow.md` | `frontend-testing`, `backend-testing` | AC1–AC21 except AC16 (F1, separate delivery) | one row per AC in the QA report, in the Orca browser after the user allows it | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-11-21-purchase-receipt-flow.md` | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | BR1–BR16 except BR11 (F1), AB1–AB5 | one row per BR and AB with code location and named test | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | ledger row `self-review QA` | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-11-21-purchase-receipt-flow.md` | none (hand-off) | – | QA sign-off; final verify through `branch-finish`; stop before push | T21 |

- N1 — Migration in two phases (`orchestrator` O4): the worker edits `schema.prisma` and stops; the orchestrator writes the SQL (`migrate dev --create-only`, or `migrate diff` when non-interactive, L085); the worker removes unintended statements, adds the backfill (`coverage_rule = 'LEGACY'` on existing incomings, `source_kind = 'COUNT'` on existing corrections) before the NOT NULL step, the CHECKs, and the partial unique indexes, applies it, runs `test:migration`, and commits. Data-preserving only: no drop, no recompute (Q9). Rehearse on a clone of production before deploy (memory rule, user owns deploy).
- N2 — Lock order (D14): PO row first, then the shipment, the incoming, and the lots in id order, for arrival, receive, count, decision, correction, reject follow-up, remainder cancel, and amend ([flow.md](../modules/purchase/receipt-flow/flow.md#locking-d14)).
- N3 — Cutover: every branch on behavior reads `qc_incomings.coverage_rule`; `LEGACY` keeps today's postings (AC17).
- N4 — Cross-module work goes through `internal/` primitives (A02): `qc/incoming/internal/` for the arrival, `purchase/internal/` for the reject follow-up, `qc/handover/internal/` for the paired-FG rule (A08).
- N5 — `destination_warehouse_slug` stays accepted in the PO request schemas for this release and the server ignores it after T7; the web stops sending it in T14. Removing the field is a later `chore/` (api.md compatibility). This keeps the contract lock out of `apps/api/src/` (flow §6.2) and gives every caller one owner.
- N6 — The contract migration (T1) is additive: new columns, the new table, enums, and the composite shipment FK. Making `qc_incomings` and `qc_lots` destinations nullable changes Prisma types read by 38 places in `apps/api/src/modules/application/qc/` (measured on the phase A schema, 2026-11-21), and the contract lock writes nothing there (flow §6.2). So T4 adds a second migration `qc_destination_nullable` with the same two phases: the destination columns become nullable, and the lot FK moves from (`incoming_id`, `qc_warehouse_id`, `destination_warehouse_id`) to (`incoming_id`, `qc_warehouse_id`) on a new unique of `qc_incomings`, so `QCLot.incoming` stays required; T4 fixes the API readers in the same commit. The shared response field is nullable from T1, so the `fe` track types against the final contract.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC | feature worktree, `feature/purchase-order-tracking` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/purchase/`, `packages/shared/src/qc/incoming/`, `packages/shared/src/enums.ts`, the N6 web null fallbacks (`apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `incoming-list-table.tsx`, `apps/web/src/features/qc/handover/components/handover-editor.tsx`) until the contract SHA | everything under `apps/api/src/` (flow §6.2), other `apps/web/src/` |
| be | BE | `feature/purchase-order-tracking-be` from the fork SHA | `apps/api/src/modules/application/purchase/`, `apps/api/src/modules/application/qc/`, `apps/api/src/modules/integration/purchase-order/`, `apps/api/src/test/purchase/`, `apps/api/src/test/qc/`, `apps/api/src/test/integration/`, `apps/api/src/test/migration/purchase-receipt-flow.test.ts`, `apps/api/src/test/inventory/rm/supplier-currency.races.test.ts` and `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts` (only when a PO destination assertion breaks); after the lock also the contract paths (solo) | `apps/web/`, `docs/` |
| fe | FE | `feature/purchase-order-tracking-fe` from the fork SHA | `apps/web/src/features/purchase/`, `apps/web/src/features/qc/`, `apps/web/src/app/(application)/purchase/`, `apps/web/src/app/(application)/qc/`, `apps/web/src/test/purchase/`, `apps/web/src/test/qc/`, `apps/web/src/routeTree.gen.ts` | `apps/api/`, `packages/shared/`, `docs/` |
| docs | ARC | feature worktree | `docs/modules/purchase/`, `docs/modules/qc/handover-to-fg/`, `docs/prd/README.md`, `apps/api/docs/postman/` | code |
| qa | QA | feature worktree | `docs/qa/2026-11-21-purchase-receipt-flow.md`, its review records, ledger rows | code |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-21)
- Transport: `orca`; reviewers use the read-only CLI transport
- Orchestrator: Claude Code `opus` (this session)
- Doc author: Claude Code `opus` (this session)
- Doc reviewer: Codex CLI `gpt-6-luna`, effort `high`
- Main executor (contract, or the only track; solo: may also run `be`): Claude Code `sonnet`
- Parallel executors (one per other track; team mode: `be` apart from the `ARC` contract executor): `be = Claude Code sonnet; fe = Claude Code sonnet`
- Code reviewer: Codex CLI `gpt-6-luna`, effort `high`
- Review cap: 5 per stage (Full)
- Finish: stop before push
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-21-purchase-receipt-flow.md`; black box AC1–AC21 except AC16, white box BR1–BR16 except BR11, and AB1–AB5 (AC16 and BR11 belong to the separate F1 delivery)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `e85f90f9d` (approval)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):

  | Owner | Worktree | Dev database (`.env` `REDIS_DB`) | Test database (`.env.test` `REDIS_DB`) | Command scope |
  |---|---|---|---|---|
  | contract (T1) | feature worktree `PO-Tracking` | `flamboyan_prf_contract` (14) | `flamboyan_prf_contract_test` (15) | migrate, `test:migration`, shared gate, typechecks |
  | be (T4–T7) | `../ERP-FLAMBOYAN-prf-be` | `flamboyan_prf_be` (8) | `flamboyan_prf_be_test` (9) | `bun test --serial` on `src/test/purchase src/test/qc src/test/integration src/test/migration` |
  | fe (T10–T14) | `../ERP-FLAMBOYAN-prf-fe` | – | – | Vitest only, no database, no Redis |
  | orchestrator O7 | feature worktree | reuses the contract slot after the contract track settles | – | baseline verify |

  Redis indexes in use elsewhere on this machine (checked 2026-11-21): 0, 1, 4, 6, 7 (other checkouts), 2 (foreign app), 11 (DRP tests flush it), 13 (live queue). Indexes 8 and 9 had `dbsize` 0. API port 3000 and Vite 3001 are not used by any track (no dev server in a track).

## GitHub

Only when `GitHub tracking: yes`. Filled by `github-tracking` after the approval.

- Milestone: #27
- Issues: contract #392, be #393, fe #394, docs #395, qa #396
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row, never an edit here

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN | r1 | Codex CLI gpt-6-luna high | `0593aac6e` | one read-only slice | REVISE, 4 medium / 4 low | [design r1](../reviews/2026-11-21-purchase-receipt-flow-design-r1.md); 7 accepted, D1-F3 partly (dedicated key rejected by user decision D3) |
| review-DESIGN | r2 | Codex CLI gpt-6-luna high | `60b07fd8f` | delta | REVISE, 2 medium | [design r2](../reviews/2026-11-21-purchase-receipt-flow-design-r2.md) |
| review-DESIGN | r3 | Codex CLI gpt-6-luna high | `48889ccea` | delta | APPROVED, 0 open | [design r3](../reviews/2026-11-21-purchase-receipt-flow-design-r3.md) |
| self-review ARC | plan | Claude Code opus | `8f50779f3` | feature-plan checklist | 0 | every task has Owner, REQUIRED SKILL, Rules, Verification; AC1–AC21 (except AC16) and BR1–BR16 (except BR11, F1) map to T4–T14 and T19–T20; one owner per §6.3 file; no fe task before T3 |
| review-PLAN | r1 | Codex CLI gpt-6-luna high | `a920943c3` | full plan | REVISE, 5 medium / 2 low | [plan r1](../reviews/2026-11-21-purchase-receipt-flow-plan-r1.md); 7 accepted |
| review-PLAN | r2 | Codex CLI gpt-6-luna high | `882f375c1` | delta | REVISE, 2 medium | [plan r2](../reviews/2026-11-21-purchase-receipt-flow-plan-r2.md); 2 accepted |
| review-PLAN | r3 | Codex CLI gpt-6-luna high | `c63419da1` | delta | APPROVED, 0 open | [plan r3](../reviews/2026-11-21-purchase-receipt-flow-plan-r3.md) |
| approval | start bundle | user | `27d76b4ac` | AskUserQuestion | 0 | module docs and plan approved; Execution mode 1; GitHub milestone #27, issues #392–#396 |
| readiness | O3 | Claude Code opus | `e85f90f9d` | `createdb` ×4, `migrate deploy` ×2 (contract), `prisma generate`, `apps/api build`, `redis-cli dbsize` 0–15 | 0 | Claude 2.1.311 / Orca 1.4.265 sonnet worker row passed 2026-11-20 (same versions, no new probe); Codex 0.169.0 reviewer row passed 2026-11-19; Postgres and Redis reachable; slots above |
| contract | T1 phase A | Claude Code sonnet (Orca, `ctx_434031c9e824`) | `abc7bd4dc` → uncommitted | edit `schema.prisma`, `prisma validate` | 0 | checkpoint; orchestrator check: nullable destinations give 38 API type errors in `qc/` → plan N6 (nullable step moves to T4); fix dispatch to the same worker |
