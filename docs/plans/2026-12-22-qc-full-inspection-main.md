# Plan: QC full inspection on `main` (Sortir 100%, Hitung 100%)

Date: 2026-12-22 · Branch: `feature/qc-full-inspection` (flow §2.0) · Tier: Full (migration, shared contract, both tracks)
Modules: [qc/full-inspection](../modules/qc/full-inspection/README.md)

Status: the DESIGN review is approved (r5, b03a44701). The plan waits for its review and the start bundle. Replaces [the plan on `staging`](2026-12-22-qc-full-inspection.md).

## Change brief

- The user chose `main` first (2026-12-22). The first build stands on `staging`, so this plan ports its code and does not merge its branches.
- Ported: BR1–BR18, with their tests. The backend track was approved in review r2. The web track has four open findings of review r4.
- New: BR19 (the issues of a "Cek ulang" stay in REJECT) and BR20 (the form opens after its draft is read).
- The refusal of "Sortir 100%" for a different PO unit is not part of this plan: a PO line on `main` has no unit. See After the merge.
- Non-goals: those of the first plan, a change of "Cek ulang" in Cek Kuantitas, and any S12 item code of `staging`.

## Base and release

1. Base: `origin/main` 63743280d. The PR goes into `main`.
2. Never merge `staging`, `feature/qc-full-sorting`, or its two tracks into this branch: `staging` is 3497 commits ahead of `main` (6330c09eb).
3. Sources of the port, each as a diff from 92821e287: `feature/qc-full-sorting` (dbb21a286), `-be` (131d1fa4d), and `-fe` (7807ca501, then
   the untested commit 4cab4d055). These branches stay until the merge.
4. A trial three-way merge of the sources onto `main` (2026-12-22) gave conflicts in 12 backend files and 11 web files, tests included.
   The table of the first plan → Base and release names the differences; use the names of `main`.
5. The migration keeps its folder name `20261222090500_qc_full_inspection`. It adds one clause to I7: the marker of a `RECHECK` is frozen. It is later than the newest folder of `main` (`20261221152205`).
6. Release notice: API and web ship together, and users reload every open ERP tab. An old tab copies the issues of a "Cek ulang" into Cek 2.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T2 | Ready again recorded, self-review done | ARC (Kujangga) |
| ARC | Kujangga | T3–T7, T18–T19 | Start bundle approved, contract SHA recorded; later the records | BE and FE (Kujangga); after T19 QA (Kujangga) |
| BE | Kujangga | T8–T11 | `be` tasks in the ledger, tests and typecheck green, security evidence, CODE review `APPROVED` | ARC (Kujangga) |
| FE | Kujangga | T12–T17 | `fe` tasks in the ledger, tests and typecheck green, security evidence, CODE review `APPROVED` | ARC (Kujangga) |
| QA | Kujangga | T20–T23 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

## Tasks

`SH` is `packages/shared/src/qc`. `API` is `apps/api/src/modules/application/qc`. `AT` is `apps/api/src/test`. `WEB` is
`apps/web/src/features/qc`. `WT` is `apps/web/src/test/qc`.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: BR19 and BR20 have an AC and a negative case; every new element names its data | – |
| T2 | docs | SA | hand-off | – | none (hand-off) | – | Ledger row `hand-off SA`, next ARC (Kujangga). SA stops | T1 |
| T3 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the commit that the PLAN review approves; the greps of plan-checks | T2 |
| T4 | docs | ARC | docs (approval) | this plan, `docs/prd/README.md`, `docs/modules/qc/full-inspection/`, planned-change pointers in `docs/modules/qc/{final-decision,special-test}/README.md` | `feature-plan`, `module-documentation` | – | After the start bundle. `git merge-base --is-ancestor origin/main HEAD` exits 0; one approval commit | T3 |
| T5 | contract | ARC | migration, shared contract (port) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261222090500_qc_full_inspection/`, `packages/shared/src/enums.ts`, `SH/incoming/`, `SH/issue/`, `docs/prd/README.md` (row) | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D07, D11, D13, H01, H06, H07, S10, S11 | M1. The ported shared tests pass, and the SQL has no name that only `staging` has. I7 refuses a change of the reason or the result of a `RECHECK`, each alone and in both directions, and accepts an insert without a reason; T8 holds this test beside the ported guard tests. `migrate status` clean. `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test:migration`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T4 |
| T6 | contract | ARC | shared contract (BR19) | `SH/incoming/decision-calculation.ts`, `SH/incoming/final-decision-calculation.ts`, their `.test.ts` | `backend-endpoint`, `backend-testing` | D07, H06 | M2. Tests fail first: AC36, AC38, AC39, AC40, AC41, AC43, AC48, AB12, a destructive test, and a corrected later check. `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/web test:logic src/test/qc`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T7 | contract | ARC | tests (reset), hand-off | `AT/setup.ts` | `backend-testing` | L290 | The reset with one order of each kind passes. Ledger row `hand-off ARC` with the contract SHA; next BE and FE (Kujangga). ARC stops | T6 |
| T8 | be | BE | service, endpoint (port) | `API/incoming/`, `API/issue/issue.service.ts`, `API/internal/`, `AT/qc/`, `AT/migration/qc-full-inspection.migration.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | A01, A04, D03, D09, D14, S01, S05, S10, S11, S13, T01, T02, T07, T08 | M1, M3. Every ported test of AC1–AC35 and AB1–AB11 is present and passes, or the ledger names its reason. `bun run --cwd apps/api gate`; `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api test:migration` | T7 |
| T9 | be | BE | service (BR19) | `API/incoming/{incoming.decision,incoming.final-decision}.service.ts`, `API/incoming/internal/{incoming-decision-posting,incoming-decision-rules,incoming-decision-view,incoming-count-posting}.shared.ts`, `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`, `API/incoming/internal/incoming-decision-correction.shared.ts`, `API/internal/goods-issue.shared.ts`, `API/issue/issue.service.ts`, `AT/qc/incoming/incoming.recheck-issues.test.ts` (new), `AT/qc/issue/`, `AT/purchase/po/po.reject-followup.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D09, D14, S05, S10, T01, T07 | M2, M4. Tests fail first: AC36 to AC44 (not the print of AC42), AC46, AC48, AB12, each write of data.md → Units that stay in the lot at the limit and one below, both orders of a Goods Issue against a "Cek ulang", a return and its reversal after a final decision, the same after the correction of that decision, each recovery of AC44 and the case without one, a VOIDED follow-up with later checks, the photo access of AC42 with a destructive, a replaced, a corrected, and another-PO photo, one key for the detail, a chosen version, and the save, and a fixed query count. `bun run --cwd apps/api test src/test/qc src/test/purchase`; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | self-review | `docs/reviews/2026-12-22-qc-full-inspection-main-be-security.md` | `backend-security-review` | – | Ledger row `self-review BE`; evidence file; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` exits 0 | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | `be` CODE review `APPROVED`, track merged by ARC, ledger row `hand-off BE`. BE stops | T10 |
| T12 | fe | FE | api-client, form, ui, prints (port) | `WEB/`, `WT/` | `frontend-api-client`, `frontend-forms`, `frontend-ui`, `print-report`, `frontend-testing` | FA02, FT02, FD02, FF01, FF05, FS01, FS10, FS12, FQ01, FQ02, FQ08, FU10 | M1. The source is 7807ca501. Every ported test is present and passes, or the ledger names its reason. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck` | T7 |
| T13 | fe | FE | ui (review r4) | `WEB/incoming/components/incoming-count-dialog.tsx`, `WT/incoming/` | `frontend-ui`, `frontend-testing` | FQ02, FQ04, DS-M01 | F1, F3, and F4 of `docs/reviews/2026-12-22-qc-full-inspection-fe-code-r4.md`, each with a test that fails first. 4cab4d055 is only an input. `bun run --cwd apps/web test:ui src/test/qc/incoming`; `bun run --cwd apps/web typecheck` | T12 |
| T14 | fe | FE | form (BR20) | `WEB/use.qc-draft.ts`, `WEB/incoming/`, `WT/` | `frontend-forms`, `frontend-testing` | FF01, FS10, FQ02, DS-M07 | M5. Tests fail first: AC45 for the three forms; AC47 for a reopened and for an open form, also after the correction of the "Cek ulang"; a draft of a replaced HOLD on a lot without a "Cek ulang"; a slow read; a read that fails; a close and a change of lot (A to B to A) during the read; an uncertain save that stays; an old draft without a slug. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe | FE | form, ui, prints (BR19) | `WEB/incoming/`, `WT/incoming/` | `frontend-forms`, `frontend-ui`, `print-report`, `frontend-testing` | FF01, FU07, FU08, FQ02, FQ04 | M2, M4. Tests fail first, with rendered text: AC36, AC37, AC38, AC40, AC41, AC48, the refusal texts of AC44 and AC46, and the print of AC42. Then check each `Elements` row and matrix line of `ui.md` against its component. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck`; `bun run check:parity` | T14 |
| T16 | fe | FE | self-review | `docs/reviews/2026-12-22-qc-full-inspection-main-fe-security.md` | `frontend-security-review` | – | Ledger row `self-review FE`; evidence file; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` exits 0 | T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | `fe` CODE review `APPROVED`, track merged by ARC, ledger row `hand-off FE`. FE stops | T16 |
| T18 | docs | ARC | docs | `docs/modules/qc/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api postman:validate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; final-decision BR32 and AC41 point to BR19; links resolve | T11, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC (records)`, next QA (Kujangga). ARC stops | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-12-22-qc-full-inspection.md` | `backend-testing`, `frontend-testing` | – | One row per AC1–AC48 and AB1–AB12; every row PASS | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-12-22-qc-full-inspection.md` | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1–BR20 with its code path and test; CODE branch review `APPROVED` | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-12-22-qc-full-inspection.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`. The PR text holds the release notice. End stop to the user before any push | T22 |

### Rule and AC map (L007, L217, L268)

BR1–BR18, AC1–AC35, and AB1–AB11 keep the map and the cases N12, N15 to N20 of the first plan. T5 proves its shared part, T8 its API part, and T12 its
UI and print part.

| Rule | AC and AB | Shared, API | UI, print |
|---|---|---|---|
| BR19 | AC36, AC38 | T6, T9 | T15 |
| BR19 | AC37, AC40 | T6 (AC40), T9 | T15 |
| BR19 | AC39, AC41, AC43, AB12 | T6, T9 | T15 (AC41) |
| BR19 | AC42 | T9 (lines and photo access) | T15 (Laporan Kualitas) |
| BR19 (A10) | AC44, AC46 | T9 | T15 (the refusal text in the count, correction, Goods Issue, and Balik Pengembalian dialogs) |
| BR4, BR19 | AC48 | T6, T9 | T15 |
| BR20 | AC45, AC47 | – | T14 |
| BR17, BR19 | I7: the marker of a `RECHECK` | T5 | – |

### Notes

- **M1 (T5, T8, T12).** Apply each source as a three-way diff from 92821e287. Take the behavior of the source and the names of `main`. A hunk
  that needs S12 item code (`lockItemLots`, `item_id`, `unit_id`, `matches_delivery_note`, `readLotLineUnit`) is rewritten with the symbol of
  `main`, never copied. `goods-issue.special-test.test.ts` does not exist on `main`: move its new cases to the closest QC issue test.
- **M2 (T6, T9, T15).** `DecisionLot` gets one optional number, the carried issue, with 0 as its absent value, so T6 stays additive. One shared
  function computes it from the checks (data.md → Issues of a "Cek ulang"). Both apps call it; neither has its own copy.
- **M3 (T8).** The unit of the box rules is the unit of the lot on `main` (`effectiveLotUnit`), because a lot has one unit. Keep the tests of
  finding F3 of the backend review r1 that still make sense with one unit.
- **M4 (T9, T15).** Present readers that leave out a Cek ulang: `activeDecisions`, `planQuantity` and `lotPlanBasis`, `samplingPlans`, `planDecision`,
  `incoming.final-decision.service.ts:94-102`,
  `later_decisions` of `reject-followup.shared.ts:72`, `startingCheck` of the web form, and `quality-report-print.ts:78`. Each gets the rule of
  BR19 or a line in the ledger with the reason why not. The Purchasing read stays one query per table.
- **M5 (T14).** The draft states of the web review r3 stay. T14 removes the entry before the read ends; it adds no second draft store.
  The PO detail renders each line that it gets, so AC42 needs no change under `apps/web/src/features/purchase/`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` (Kujangga) | `feature/qc-full-inspection` | `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `packages/shared/src/` | `apps/web/`, `apps/api/src/modules/`, other `apps/api/src/test/` paths |
| be | `BE` (Kujangga) | `feature/qc-full-inspection-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/purchase/po/po.reject-followup.test.ts`, `apps/api/src/test/migration/qc-full-inspection.migration.test.ts`, its security file | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts` |
| fe | `FE` (Kujangga) | `feature/qc-full-inspection-fe` | `apps/web/src/features/qc/`, `apps/web/src/test/qc/`, its security file | `apps/api/`, `packages/` |
| docs | `ARC` (Kujangga) | `feature/qc-full-inspection` | `docs/modules/`, `docs/prd/README.md`, `docs/product-context.md`, the Postman collection, the ledger | `apps/*/src/`, `packages/` |
| qa | `QA` (Kujangga) | `feature/qc-full-inspection`, after the records commit | `docs/qa/2026-12-22-qc-full-inspection.md`, its records in `docs/reviews/`, the ledger | `apps/`, `packages/`, `docs/modules/` |

## After the merge

The back-merge into `staging` is a job of its own and needs the go-ahead of the user. It resolves the same files again with the names of `staging`.
It adds one rule that the user approved on 2026-12-22: refuse "Sortir 100%", as a choice and as a move, when the unit of the PO line differs from the
unit of the item. The older defect (a destructive test of 13 PCS posts 13 BOX on `staging`) is a `bugfix` of its own.

## Execution Context

- Plan approved: PENDING
- Execution mode: PENDING
- Base and release path: `main` (user 2026-12-22)
- Transport: orca (Orca 1.4.314, user 2026-12-22)
- Orchestrator: this session, claude:claude-opus-5-6 (user 2026-12-22)
- Doc author: this session, claude:claude-opus-5-6
- Doc reviewer: codex:gpt-6.3-astra, effort high (user 2026-12-22)
- Main executor (contract): this session, claude:claude-opus-5-6 (user 2026-12-22)
- Parallel executors: `be = Claude Opus; fe = Claude Opus`, Orca workers, one worktree per track (user 2026-12-22)
- Code reviewer: codex:gpt-6.3-astra, effort high (user 2026-12-22)
- Review cap: 5 (user 2026-12-22)
- Finish: stop before push (user 2026-12-22)
- GitHub tracking: no (user 2026-12-22, first plan)
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-22-qc-full-inspection.md`; black box AC1–AC48 and AB1–AB12, white box BR1–BR20
- Contract SHA: PENDING
- Base commit: 63743280d
- Environment per track: PENDING. `main` has no migration that needs Postgres 18

## Ledger

| Track | Task | Agent | Commits | Verification | Exit | Notes |
|---|---|---|---|---|---|---|
| docs | self-review SA | claude:claude-opus-5-6 | – | BR19 → AC36–AC44, AC46, AC48, AB12; BR20 → AC45, AC47; refusals AC43, AC44, AC46, AC48 | 0 | The copy of the issue lines (final-decision BR32) would count units twice; BR19 replaces it for Cek Kualitas |
| docs | review-DESIGN r1 | codex:gpt-6.3-astra (high) | 8e324418e | Orca worker, detached review worktree | REVISE | 5 high, 4 medium, 1 low, all accepted; `docs/reviews/2026-12-22-qc-full-inspection-main-design-r1.md` |
| docs | review-DESIGN r2 | codex:gpt-6.3-astra (high) | 56f722a2c | Orca worker, new session, delta | REVISE | 1 high, 4 medium, 1 low; F5 accepted in part; `docs/reviews/2026-12-22-qc-full-inspection-main-design-r2.md` |
| docs | review-DESIGN r3 | codex:gpt-6.3-astra (high) | a86959feb | Orca worker, new session, delta | REVISE | 2 medium, accepted; `docs/reviews/2026-12-22-qc-full-inspection-main-design-r3.md` |
| docs | review-DESIGN r4 | codex:gpt-6.3-astra (high) | 574fe32aa | Orca worker, new session, delta | REVISE | 1 medium, accepted; `docs/reviews/2026-12-22-qc-full-inspection-main-design-r4.md` |
| docs | review-DESIGN r5 | codex:gpt-6.3-astra (high) | b03a44701 | Orca worker, new session, delta | APPROVED | 0 findings; `docs/reviews/2026-12-22-qc-full-inspection-main-design-r5.md` |
| contract | self-review ARC | claude:claude-opus-5-6 | – | checklist; plan-checks greps: callers of the changed shared functions and of the draft store, files of the first build outside `qc` | 0 | `incoming.final-decision.service.ts` and `incoming-decision-posting.shared.ts` added to T9 |
