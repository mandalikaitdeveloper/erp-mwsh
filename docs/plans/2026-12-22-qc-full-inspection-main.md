# Plan: QC full inspection on `main` (Sortir 100%, Hitung 100%)

Date: 2026-12-22 · Branch: `feature/qc-full-inspection` (flow §2.0) · Tier: Full (migration, shared contract, both tracks)
Modules: [qc/full-inspection](../modules/qc/full-inspection/README.md)

Status: the DESIGN review is approved (r5, b03a44701). The PLAN review is approved (r3, 77cca05d4). The user approved the start bundle on 2026-12-22. Replaces [the plan on `staging`](2026-12-22-qc-full-inspection.md).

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
   M1 names the differences; use the names of `main`.
5. The migration keeps its folder name `20261222090500_qc_full_inspection`. It adds one clause to I7: the marker of a `RECHECK` is frozen. It is later than the newest folder of `main` (`20261221152205`).
6. Release notice: API and web ship together, and users reload every open ERP tab. An old tab copies the issues of a "Cek ulang" into Cek 2.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T2 | Ready again recorded, self-review done | ARC (Kujangga) |
| ARC | Kujangga | T3–T7, T23–T24 | Start bundle approved, contract SHA recorded; later the records | BE and FE (Kujangga); after T24 QA (Kujangga) |
| BE | Kujangga | T8–T14 | `be` tasks in the ledger, tests and typecheck green, security evidence, CODE review `APPROVED` | ARC (Kujangga) |
| FE | Kujangga | T15–T22 | `fe` tasks in the ledger, tests and typecheck green, security evidence, CODE review `APPROVED` | ARC (Kujangga) |
| QA | Kujangga | T25–T28 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

## Tasks

`SH` is `packages/shared/src/qc`. `API` is `apps/api/src/modules/application/qc`. `AT` is `apps/api/src/test`. `WEB` is
`apps/web/src/features/qc`. `WT` is `apps/web/src/test/qc`.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: BR19 and BR20 have an AC and a negative case; every new element names its data | – |
| T2 | docs | SA | hand-off | – | none (hand-off) | – | Ledger row `hand-off SA`, next ARC (Kujangga). SA stops | T1 |
| T3 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the commit that the PLAN review approves; the greps of plan-checks | T2 |
| T4 | docs | ARC | docs (approval) | this plan, `docs/prd/README.md`, `docs/modules/qc/full-inspection/`, planned-change pointers in `docs/modules/qc/{final-decision,special-test}/README.md` | `feature-plan`, `module-documentation` | – | After the start bundle. `git merge-base --is-ancestor origin/main HEAD` exits 0; one approval commit | T3 |
| T5 | contract | ARC | migration, shared contract (the lock) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261222090500_qc_full_inspection/`, `packages/shared/src/enums.ts`, `SH/incoming/`, `SH/issue/`, `docs/prd/README.md` (row `contract-locked`) | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D07, D11, D13, H01, H06, H07, S10, S11 | M1, M2, M6. One additive commit; its SHA is the contract SHA and the fork SHA of both tracks. It writes nothing under `apps/api/src/` or `apps/web/`. Tests fail first: the ported shared cases (N15) and the shared cases of BR19. `migrate status` clean; the SQL probe of M6. `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T4 |
| T6 | contract | ARC | tests (reset) | `AT/setup.ts` | `backend-testing` | L290, T05 | A commit of its own; its SHA is the reset SHA. The fork stays at T5. A probe in the scratch folder inserts one order of each kind and runs the reset: it fails before and passes after. `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck` | T5 |
| T7 | contract | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC` with both SHAs; next BE and FE (Kujangga). ARC stops | T6 |
| T8 | be | BE | tests (database) | `AT/qc/qc.fixture.ts`, `AT/migration/qc-full-inspection.migration.test.ts`, `AT/qc/reset-database.test.ts`, `AT/qc/sampling-standard/sampling-standard.reset.test.ts` | `backend-database`, `backend-testing` | D13, L290, T05 | First BE merges the reset SHA into its branch; `git merge-base --is-ancestor <reset SHA> HEAD` exits 0. The cases of N16, and I7 for the marker of a `RECHECK` (M6), each with a RED proof on a scratch schema without its guard. `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api test src/test/qc/reset-database.test.ts src/test/qc/sampling-standard/sampling-standard.reset.test.ts`; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service (quality, port) | `API/incoming/incoming.decision.service.ts`, `API/incoming/internal/incoming-decision-*.shared.ts`, `API/incoming/internal/{incoming-lock,incoming-stored-result}.shared.ts` where the source changes them, `API/internal/qc.shared.ts`, `API/issue/issue.service.ts`, `AT/qc/` | `backend-endpoint`, `backend-database`, `backend-testing` | D03, D09, D14, S05, S10, S11, S13, T01, T07, T08 | M1. Fails first: the ported tests of AC1, AC3, AC4, AC7–AC9, AC13, AC14, AC17–AC24, AC27, AC28, AC30, AC31, AC33, AC34, AB1–AB4, AB6–AB8, AB10. `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | service (count, port) | `API/incoming/incoming.count.service.ts`, `API/incoming/internal/{incoming-count-posting,incoming-count-view,incoming-decision-posting}.shared.ts`, `API/internal/qc.shared.ts`, `AT/qc/incoming/` | `backend-endpoint`, `backend-auth`, `backend-testing` | D14, S01, S10, S11, S13, T07, T08 | M1, M3. Fails first: the ported tests of AC2, AC5, AC10–AC13, AC25, AC26, AC32, AC35 and AB11 for a choice, AB3, AB4, AB9, AB10, and the audit payload of a count with its FG detail. `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | endpoint (move, port) | `API/incoming/incoming.full-inspection.service.ts` (new), `API/incoming/{incoming.controller,incoming.route,incoming.schema,incoming.decision.service}.ts`, `API/incoming/internal/{incoming-decision-rules,incoming-count-posting}.shared.ts`, `AT/qc/incoming/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A04, S01, S02, S05, S06, S11, H02, H05, T02, T08 | M1. Fails first: the ported route tests: 401, 403, 404, AC16, AC29, AB5, AC35 and AB11 for a moved order, the replays, and both race orders; the cancel and the correction of a moved HOLD give one sanitized log and keep the stored reason. `bun run --cwd apps/api gate`; `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/web typecheck` | T10 |
| T12 | be | BE | service (BR19) | `API/incoming/{incoming.decision,incoming.final-decision,incoming.full-inspection}.service.ts`, `API/incoming/internal/{incoming-decision-posting,incoming-decision-rules,incoming-decision-view,incoming-decision-correction,incoming-count-posting}.shared.ts`, `API/internal/goods-issue.shared.ts`, `API/issue/issue.service.ts`, `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`, `AT/qc/`, `AT/golden/`, `AT/purchase/po/po.reject-followup.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D09, D14, S05, S10, T01, T07 | M2, M4, M5. Tests fail first: the cases of M5. `bun run --cwd apps/api test src/test/qc src/test/purchase src/test/golden`; `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | self-review | `docs/reviews/2026-12-22-qc-full-inspection-main-be-security.md` | `backend-security-review` | – | Ledger row `self-review BE`; a new evidence file; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` exits 0 | T12 |
| T14 | be | BE | hand-off | – | none (hand-off) | – | `be` CODE review `APPROVED`, track merged by ARC, ledger row `hand-off BE`. BE stops | T13 |
| T15 | fe | FE | api-client, form (port) | `WEB/incoming/*.ts`, `WT/incoming/` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FT02, FD02, FD05, FF01, FF02, FF05, FS10, FS12, FQ01, FQ08 | M1. Fails first: the ported logic tests, with the hook cases of N12 for quality, count, count correction, and move. The UI cases that need T16 are named in the ledger and are green after T16. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web typecheck` | T7 |
| T16 | fe | FE | ui (dialogs, move, port) | `WEB/incoming/components/`, `WEB/incoming/*.ts`, `WT/incoming/` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | FU01, FU05, FU08, FU10, FS01, FQ02, FQ04, DS-B01, DS-M01, DS-M07 | M1. Fails first: the ported cases of N19 for the old T18, T19, and T8. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck` | T15 |
| T17 | fe | FE | ui (steps, history, prints, review fixes, port) | `WEB/incoming/components/`, `WEB/incoming/prints/`, `WEB/incoming/*.ts`, `WEB/issue/`, `WEB/components/{qc-labels.ts,qc-ui.tsx}`, `WEB/use.qc-draft.ts`, `WT/` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `print-report`, `frontend-testing` | FU07, FU08, FS01, FS03, FS10, FQ02, DS-C08 | M1. Fails first: the ported cases of N19 for the old T20, the ported cases of the fixes FE-r1 to FE-r3, AC35 for the five roles, the hook cases of N12 for the return and the reversal of a Goods Issue, and the SJ number and date in the detail. The web tree now has every row of M1. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck` | T16 |
| T18 | fe | FE | ui (review r4) | `WEB/incoming/components/{incoming-count-dialog,incoming-count-correction-dialog}.tsx`, `WEB/incoming/incoming-errors.ts`, `WT/incoming/` | `frontend-design`, `frontend-ui`, `frontend-testing` | FQ02, FQ04, DS-M01 | F1, F3, and F4 of `docs/reviews/2026-12-22-qc-full-inspection-fe-code-r4.md`, each with a test that fails first. F3 covers a corrected source and a HOLD that moved during the correction; the field text stays while the form exists. The four files of 4cab4d055 are only an input. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck` | T17 |
| T19 | fe | FE | form (BR20, start of a check) | `WEB/use.qc-draft.ts`, `WEB/incoming/`, `WT/` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FF01, FS10, FQ02, DS-M07 | M7. Tests fail first: AC45 for the three forms; AC37 (no issue line) and AC40 (empty form); AC47 after a reopening, after a 409 refresh, and after the correction of the "Cek ulang"; a draft of a replaced HOLD on a lot without a "Cek ulang"; a slow read; a read that fails; a close and a change of lot (A to B to A) during the read; an uncertain save that stays; an old draft without a base. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck` | T18 |
| T20 | fe | FE | ui, prints (BR19) | `WEB/incoming/`, `WEB/issue/`, `WT/incoming/`, `WT/issue/`, `apps/web/src/test/purchase/po/po-reject-followups.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-auth`, `print-report`, `frontend-testing` | FU07, FU08, FS01, FQ02, FQ04 | M2, M4. Tests fail first, with rendered text: AC36 (995 and 5), AC37 (the text and 995), AC38 (986), AC39 (998 and 2), AC41, AC42 (the Laporan Kualitas, and the PO lines with a photo), AC43 (10 of 10 refused), AC44 (both messages), AC46 (995 refused, 994 saved, the reversal at the limit), AC48. Then check each `Elements` row, each matrix line, and each loading state of `ui.md` against its component. The ledger names the visual evidence for loading, refusal, focus, and a narrow layout, or what nobody could inspect; a browser run needs the yes of the user. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web test:ui src/test/purchase/po/po-reject-followups.test.tsx`; `bun run --cwd apps/web typecheck`; `bun run check:parity` | T19 |
| T21 | fe | FE | self-review | `docs/reviews/2026-12-22-qc-full-inspection-main-fe-security.md` | `frontend-security-review` | – | Ledger row `self-review FE`; a new evidence file; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` exits 0 | T20 |
| T22 | fe | FE | hand-off | – | none (hand-off) | – | `fe` CODE review `APPROVED`, track merged by ARC, ledger row `hand-off FE`. FE stops | T21 |
| T23 | docs | ARC | docs | `docs/modules/qc/`, `docs/modules/README.md`, `docs/prd/README.md` (row `qa`), `docs/product-context.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api postman:validate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; final-decision BR32 and AC41 point to BR19; links resolve | T14, T22 |
| T24 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC (records)`, next QA (Kujangga). ARC stops | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-12-22-qc-full-inspection.md` | `backend-testing`, `frontend-testing` | – | One row per AC1–AC48 and AB1–AB12; every row PASS. Browser checks only after the user says yes | T24 |
| T26 | qa | QA | white box | `docs/qa/2026-12-22-qc-full-inspection.md` | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1–BR20 with its code path and test; CODE branch review `APPROVED` | T24 |
| T27 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T25, T26 |
| T28 | qa | QA | hand-off | `docs/qa/2026-12-22-qc-full-inspection.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`. The PR text holds the release notice. End stop to the user before any push | T27 |

### Rule and AC map (L007, L217, L268)

| Rule | AC and AB | Shared, API | UI, print |
|---|---|---|---|
| BR1, BR2 | AC1, AC2, AC3 | T5, T9, T10 | T16 |
| BR3 | AC4 | T5, T9 | T15, T16 |
| BR4 | AC5, AC29 | T5, T9, T10, T11 | T16 |
| BR5 | AC6 | T5 | T17 |
| BR6, BR7 | AC7, AC8, AC9, AC22, AC24, AC28, AC30, AB2 | T5, T9 | T15, T16 |
| BR6 (A5, A6) | AC23, AC32, AC34, AB8 | T9, T10 | T16, T17 |
| BR8 | AC10, AC11, AC26 | T5, T10 | T16, T17 |
| BR9 | AC12, AB6 | T9, T10 | T16 |
| BR10 | AC13, AC25, AB10 | T9, T10 | T16 |
| BR11, BR12 | AC14, AC15 | T9 | T17 |
| BR13 | AC16, AB5 | T11 | T16, T17 |
| BR14 | AC17 | T5, T9, T11 | T15, T16 |
| BR15 | AC18, AC19, AB1 | T5, T9 | T15, T16 |
| BR16 | AC20, AC31 | T9 | T15, T16, T17 |
| BR17 | AC21, AC27, AC33, AB7 | T5, T8, T9 | T17 |
| BR18 | AC35, AB11 | T10 (choice), T11 (move) | T17 |
| S05, S11, D14 | AB3, AB4, AB9 | T9, T10, T11 | T15 |
| BR19 | AC36, AC38, AC39, AC41, AC43, AB12 | T5, T12 | T20 |
| BR19 | AC37, AC40 | T5, T12 | T19, T20 |
| BR19 | AC42 | T12 | T20 |
| BR19 (A10) | AC44, AC46 | T12 | T20 |
| BR4, BR19 | AC48, for the choice and the move | T5, T12 | T20 |
| BR17, BR19 | I7: the marker of a `RECHECK` | T5 (probe), T8 (test) | – |
| BR20 | AC45, AC47 | – | T19 |

### Notes

- **M1 (T5, T9–T11, T15–T17): the port.** Replay the commits of the first build in their order, one task after the other. Take only the paths of
  this table; every other path of the sources stays out.

  | Source | Commits | Paths | Task |
  |---|---|---|---|
  | `feature/qc-full-sorting` | its head dbb21a286 | `apps/api/prisma/`, `packages/shared/src/` | T5 |
  | same | bf75cb4a7 | `apps/api/src/test/setup.ts` | T6 |
  | `-be` | a4ef158fb, 60bc3a4a6 | the four files of T8 | T8 |
  | `-be` | 8be399f21, 743e502dc, and the quality and issue part of ca3f79e6b | `apps/api/src/` | T9 |
  | `-be` | ba554d8b1, the choice guard and choice cases of 43bff5fc5, the count part of d6ff2735f, 0b3b4fa9c, and ca3f79e6b | `apps/api/src/` | T10 |
  | `-be` | 3d2bdcc8c, then bfecab83e, the moved orders and races of 43bff5fc5, the move part of d6ff2735f, and 4a96b8ea9 | `apps/api/src/` | T11 |
  | `-fe` to 7807ca501 | a193dce95 | `apps/web/src/` | T15 |
  | same | 386faa1c1, 31eaaaa59, ba7fcfd9a, ff6168cce | `apps/web/src/` | T16 |
  | same | 3986a0d2e, 2ddc6df26, e432bd054, then the fixes FE-r1 to FE-r3 with bdd353f19 between them, in the order of `git log --reverse` | `apps/web/src/` | T17 |

  Out: the docs, reviews, security files, and lessons L639 to L641 of the sources (their numbers can clash on `main`), and these changes for the units of `staging`:
  `goods-issue.special-test.test.ts`, `API/internal/lot-unit.shared.ts` (`readLotLineUnit`), `incoming.sampling-plan.fixture.ts` (`setLineUnit`), and each case with
  a PO unit that differs from the item unit. After T11 and T17, compare `git diff --name-only 92821e287...<source>` with the branch. Each path is
  ported, or it is in this "Out" list. A case that applies to `main` is never left out.

  Names and data of `main` that stay, also in new files and in hunks that merge without a conflict:

  | Topic | On `main` |
  |---|---|
  | Lot lock, plan quantity, whole numbers | `lockLots`, `LockedLot`, `planQuantity`, `assertFgWholeQuantities` |
  | Unit of the box rules | `effectiveLotUnit`; no `readLotLineUnit`, `item_id`, or `unit_id` |
  | Count columns and delivery document | `matches_sj`; `SURAT_JALAN`, `sj_number`, `sj_date` |
  | Item of a line | the RM fields (`item.rm`) |
  | Test fixtures | the RM and FG fixtures of `AT/qc/`, with the stock balance and movements of `main`; no `incoming.item-flow.fixture`, `po-item-qc.fixture`, or `itemStock` |
  | A broken FG quantity | `QC_FG_QTY_NOT_WHOLE` at `checked_qty`; no `QC_ITEM_UNIT_QTY_INVALID` |
  | Audit payload of a count | keeps `posting.fgs` (`incoming-count-posting.shared.ts:256`) beside `full_count` |

  Check: `rg -n -e lockItemLots -e unit_id -e delivery_note -e DELIVERY_NOTE -e readLotLineUnit -e setLineUnit -e itemStock
  -e item-flow.fixture -e po-item-qc -e QC_ITEM_UNIT_QTY_INVALID` on the added lines gives no hit.
- **M2 (T5, T12, T20): two values.** One shared function reads the checks and gives both: `carried` for `startDecisionQuantities` (REJECT and the rest to
  sort), and `waiting` for the plan, the bounds, BR4, and A10 (data.md). `DecisionLot` takes them as optional numbers with 0 as the absent value, so
  T5 stays additive. Both apps call this function. Shared cases: 5 carried and 0 waiting after a `DECIDED`; 5 and 5 after its correction; 0 and 0 for
  "Cek lagi", and back after its correction; a destructive test; a check without a reason.
- **M3 (T10).** A lot on `main` has one unit. The tests of finding F3 (backend review r1) use that unit: 500 and 501 `KG` boxes and a
  missing weight in T10, and the move of such a lot in T11.
- **M4 (T12, T19, T20): readers that leave out a Cek ulang.** `activeDecisions`, `planQuantity` and `lotPlanBasis`, `samplingPlans`, `planDecision`,
  `incoming.final-decision.service.ts:94-102`, `sortableHold` of the ported `incoming.full-inspection.service.ts`, `later_decisions` of
  `reject-followup.shared.ts:72`, `startingCheck` (T19), `lot-document.ts`, and `quality-report-print.ts:78`. Each follows BR19, or the ledger has its
  reason. The Purchasing read stays one query per table.
- **M5 (T12): cases.**
  1. AC36 to AC41, AC43, AC48, and AB12. AC48 for both POSTs: 422 `QC_FULL_INSPECTION_NOT_OFFERED`, and no order and no stock change.
  2. AC44 and AC46: each write of data.md → Units that stay in the lot, at the limit and one below; both orders of a Goods Issue against a
     "Cek ulang"; each recovery of AC44 and the case without one.
  3. A return and its reversal after a final decision, and again after the correction of that decision.
  4. The visual and the special plan key and the bounds are the same in the detail, in a chosen version, and at the save.
  5. AC42: a VOIDED follow-up with later checks; the photo of a destructive, a replaced, a corrected, and another-PO line is refused; the query
     count is fixed.
  6. `incoming.special-test-followup.test.ts`: `saveAc25` has one visual issue, so its lot now ends with GOOD 986 and REJECT 1. Change the status, loan,
     return, and handover numbers with it. The case that debits all units keeps a lot without a waiting issue, and a new case proves the refusal.
- **M6 (T5, T8): the marker.** The update guard of `qc_decisions` refuses a change of `result` or `deviation_reason` when the old or the new row is a
  `RECHECK`. T5 proves it with an SQL probe on a scratch database: a cleared reason, an added reason, and a changed result are refused, and an insert without
  a reason passes. T8 turns the probe into a test.
- **M7 (T19).** The draft states of the web review r3 stay. T19 removes the entry before the read ends and adds no second draft store. It also
  changes `startingCheck`, or a copy of the issue lines comes back without any draft. `incoming-decision-defects.test.tsx:131` and
  `incoming-decision-form.schema.test.ts:213` expect that copy today, so they change here.
  `incoming-lot-drafts.test.tsx:118-173` (from 7807ca501) types and saves while the read is open. T19 replaces it: no write and no save during the read, then the
  draft shows. The lost answer, the lost session, and the refusal are tested after the read. A save that was already uncertain keeps its own recovery path. "Cek lagi" and Cek Kuantitas keep their start values.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` (Kujangga) | `feature/qc-full-inspection` | `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `packages/shared/src/`, the row of this module in `docs/prd/README.md` | `apps/web/`, `apps/api/src/modules/`, other `apps/api/src/test/` paths |
| be | `BE` (Kujangga) | `feature/qc-full-inspection-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/purchase/po/po.reject-followup.test.ts`, `apps/api/src/test/golden/`, `apps/api/src/test/migration/qc-full-inspection.migration.test.ts`, its security file | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts` |
| fe | `FE` (Kujangga) | `feature/qc-full-inspection-fe` | `apps/web/src/features/qc/`, `apps/web/src/test/qc/`, `apps/web/src/test/purchase/po/po-reject-followups.test.tsx`, its security file | `apps/api/`, `packages/` |
| docs | `ARC` (Kujangga) | `feature/qc-full-inspection` | `docs/modules/`, `docs/prd/README.md`, `docs/product-context.md`, the Postman collection, the ledger | `apps/*/src/`, `packages/` |
| qa | `QA` (Kujangga) | `feature/qc-full-inspection`, after the records commit | `docs/qa/2026-12-22-qc-full-inspection.md`, its records in `docs/reviews/`, the ledger | `apps/`, `packages/`, `docs/modules/` |

## After the merge

The back-merge into `staging` is a job of its own and needs the go-ahead of the user. It resolves the same files again with the names of `staging`.
It adds one rule that the user approved on 2026-12-22: refuse "Sortir 100%", as a choice and as a move, when the unit of the PO line differs from the
unit of the item. The older defect (a destructive test of 13 PCS posts 13 BOX on `staging`) is a `bugfix` of its own.

## Execution Context

- Plan approved: yes, design and plan with A10 (user 2026-12-22, "1")
- Execution mode: 1 = Full execution (user 2026-12-22)
- Base and release path: `main` (user 2026-12-22)
- Transport: orca (Orca 1.4.314, user 2026-12-22)
- Orchestrator: this session, claude:claude-opus-5-6 (user 2026-12-22)
- Doc author: this session, claude:claude-opus-5-6
- Doc reviewer: codex:gpt-6.3-astra, effort high (user 2026-12-22)
- Main executor (contract): this session, claude:claude-opus-5-6 (user 2026-12-22)
- Parallel executors: `be = Claude Opus; fe = Claude Opus`, Orca workers, one worktree per track (user 2026-12-22)
- Code reviewer: codex:gpt-6.3-astra, effort high (user 2026-12-22). From 2026-12-23: antigravity:gemini-4-neon-high (user, because the usage limit of Codex lasts until 2026-12-27)
- Merge order: this branch goes into `main` before the removal of the destructive test (user 2026-12-23)
- Review cap: 5 (user 2026-12-22)
- Finish: stop before push (user 2026-12-22)
- GitHub tracking: no (user 2026-12-22, first plan)
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-22-qc-full-inspection.md`; black box AC1–AC48 and AB1–AB12, white box BR1–BR20
- Contract and fork SHA (T5): 87439ca0d
- Reset SHA (T6): b027cd734; only BE brings it in, before T8
- Base commit: 63743280d
- Environment per track: contract = Postgres 127.0.0.1:5432 `flamboyan_qcfi_contract` and `flamboyan_qcfi_contract_test`; be = `flamboyan_qcfi_be` and `flamboyan_qcfi_be_test`; the test Redis is port 6380; the `REDIS_DB` indexes are in the ledger of T5 and T8; fe runs Vitest only. `main` has no migration that needs Postgres 18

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
| contract | review-PLAN r1 | codex:gpt-6.3-astra (high) | adf67c0a7 | Orca worker, new session | REVISE | 1 high, 8 medium, 1 low, all accepted; the task table is new; `docs/reviews/2026-12-22-qc-full-inspection-main-plan-r1.md` |
| contract | review-PLAN r2 | codex:gpt-6.3-astra (high) | 25e3712b6 | Orca worker, new session | REVISE | 7 medium, 1 low, all accepted; `docs/reviews/2026-12-22-qc-full-inspection-main-plan-r2.md` |
| contract | review-PLAN r3 | codex:gpt-6.3-astra (high) | 77cca05d4 | Orca worker, new session, delta | APPROVED | 1 low, fixed after the round (one commit reference of M1); `docs/reviews/2026-12-22-qc-full-inspection-main-plan-r3.md` |
| docs | T4 | claude:claude-opus-5-6 | – | `git merge-base --is-ancestor origin/main HEAD` | 0 | approval commit; `origin/main` 63743280d |
| contract | baseline | claude:claude-opus-5-6 | e1c88c735 | shared gate; API and web typecheck; API `src/test/qc` 1,620 pass in database shards; migration 729 pass; web logic 1,048 and UI 1,230 pass; parity | 0 | A first run shared one database between two shards and failed: `test-parallel.ts:306` always takes `.env.test`. A typecheck needs an 8 GB heap (L067) |
| contract | T5 | claude:claude-opus-5-6 | 87439ca0d | shared gate 2,767 pass (RED: missing exports, then the BR19 cases); SQL probe of M6: 5 updates refused, 2 allowed; `migrate status` clean; API 1,620, migration 729, web logic 1,048, UI 1,230 pass; both typechecks; parity | 0 | test Redis `erp-qcfi-test-redis` on port 6381; no lesson |
| contract | T6 | claude:claude-opus-5-6 | b027cd734 | reset probe: RED on `qc_full_inspections_decision_id_fkey`, then GREEN; API `src/test/qc` 1,620 pass; API typecheck | 0 | – |
| contract | T7 hand-off ARC | claude:claude-opus-5-6 | 87439ca0d | contract and fork 87439ca0d, reset b027cd734 | – | next BE and FE (Kujangga) |
| contract | probe | claude:claude-opus-5-6 | – | readiness smoke on `orca` in the review worktree | 0 | first run of this model as a worker |
| be | T8 | claude:claude-opus-5-6 | 901b68290 | test:migration 815 pass; reset files 21 pass; API typecheck | 0 | RED 17 fail on `qc_full_inspections_decision_id_fkey`; 6 extra cases for the marker of a RECHECK |
| be | T9 | claude:claude-opus-5-6 | 740c1f1a5 | QC 1,696 pass in shards, migration 815 pass, API gate; ARC reran 63 full-inspection cases | 0 | RED quality 25, result 19, race 5, issue 9; 14 cases that passed at once are proven by mutation |
| fe | T15 | claude:claude-opus-5-6 | 1dcbc94ab | RED 74 logic cases; web logic 1,150 pass; typecheck | 0 | 4 UI cases needed T16 and are green after it |
| fe | T16 | claude:claude-opus-5-6 | 277278a4d | RED quality 5, count 18, KG weights 5, move 12; web logic 1,153 and UI 1,309 pass; typecheck; arch | 0 | no visual evidence |
| fe | T17 | claude:claude-opus-5-6 | 303d52ebb | RED per group; web logic 1,249 and UI 1,409 pass; typecheck; arch | 0 | two UI shards red in the first run under load, green in the second |
| fe | T18 | claude:claude-opus-5-6 | 640f001f6 | RED F1 5, F3 7, F4 by mutation; web logic 1,249 and UI 1,416 pass; typecheck; arch | 0 | F2 of r4 is T19. ARC: `hand-over-dialog.test.tsx` failed once at load 28 on 14 cores, then passed 3 of 3 alone, and it passes on the contract commit; this branch does not change it. Run the final UI suite on an idle machine |
| be | T10 | claude:claude-opus-5-6 | 5c0e21837 | QC 1,741 pass, migration 815 pass, API typecheck | 0 | RED 33; 12 cases that passed at once are proven by mutation |
| be | T11 | claude:claude-opus-5-6 | b7ffe71ff | QC 1,780 pass, migration 815 pass, API gate, web typecheck; ARC reran the count and route files | 0 | RED routes 32, cancel log 1. All 41 source paths: 38 ported, 3 in the "Out" list |
| fe | T19 | claude:claude-opus-5-6 | 0c4ba605a | RED draft hook 7, forms 21, schema 1; web logic 1,254 and UI 1,434 pass; typecheck; arch | 0 | tests that typed during an open draft read, or that copied the lines of a "Cek ulang", now follow BR19 and BR20. The text of a failed draft read is in ui.md |
| fe | T20 | claude:claude-opus-5-6 | 8e1707240 | RED UI 15 (3 by fixtures) and print 3; AC39 final, AC41, AC44, AC46 by mutation; web logic 1,260, UI 1,466, and PO 3 pass; typecheck; parity; arch | 0 | AC42 on the PO detail and AC43 "10 of 10" passed at once and are not proven by mutation: for the CODE review. No visual evidence |
| fe | self-review FE (T21) | claude:claude-opus-5-6 | 8e1707240 -> 052b82c48 | `frontend-security-review`; web logic 1,260 and UI 1,469 pass; typecheck; conventions; arch; parity; `check:security` PASS | 0 | 0 findings; `docs/reviews/2026-12-22-qc-full-inspection-main-fe-security.md`. The 403 cases of the three API rules are checked after the merge |
| fe | merge of `main` | ARC session | 18570b918 (`origin/main` 0369fc96a) | typecheck; web logic 1,262 pass; UI 1,485 of 1,488 in three shards under load, then `penyerahan` 61 of 61 twice alone | 0 | one conflict, in `incoming-final-dialog.test.tsx`. The red `penyerahan` cases are a load effect: the web code of 63743280d fails 14 cases there under the same load |
| fe | CODE review r1 | codex:gpt-6.3-astra | 18570b918 | `docs/reviews/2026-12-23-qc-full-inspection-main-code-fe-r1.md` | 0 | REVISE: 1 high, 3 medium, 2 low; all accepted |
| be | T12 | claude:claude-opus-5-6 | 35f8e1daa | QC 1,817 pass, migration 815 pass, purchase and golden 1,849 pass, API gate; ARC reran the 74 cases of the re-check and the follow-up | 0 | RED 23 and 7; 19 mutations caught. New file `internal/recheck-issue.shared.ts` inside the owned folder. Three expectations of `incoming.special-test-followup` changed because of BR19 (987 to 986) |
| fe | CODE review r1 fixes | claude:claude-opus-5-6 | 2513b0a23, 370797739, 618b338c9, b36a5daa7, aa0df1ce6, 453795d5e | RED then GREEN for F1 to F5; web logic 1,262, UI 1,509, arch pass; typecheck; `check:security` PASS | 0 | F6 closed: AC42 fails with a dropped line or a wrong photo slug, AC43 fails for 10 of 10 and 7 of 7 when the equal case passes. The quality dialog had a narrower F1, fixed too |
| be | self-review BE (T13) | claude:claude-opus-5-6 | 35f8e1daa -> 61f76cc6b | `backend-security-review`; QC 1,817, migration 815, follow-up 38, shared 2,767 pass; conventions; arch; parity | 0 | 5 low, 0 high or medium; the evidence file stays OPEN. BE-SEC-02 to 05 are older than this change: ARC accepts them as follow-ups. BE-SEC-01 (the box total of a full count) waits for the user |
| fe | CODE review r2 | codex:gpt-6.3-astra | 453795d5e | – | – | not run: the usage limit of Codex, until 2026-12-27 21:35 WIB. The choice of another reviewer waits for the user |
| review | probe | antigravity:gemini-4-neon-high | 453795d5e | readiness smoke on `orca` in the detached review worktree (AGY 1.6.2): three read-only commands exit 0, tree clean | 0 | replaces Codex (user 2026-12-23) |
| be | T13 closed | claude:claude-opus-5-6 | cea681fc0, 2f2dcabb2 | `check:security -- --base 63743280d --head HEAD`: PASS (98 files, 1 scope) | 0 | BE-SEC-01 accepted by the user; BE-SEC-02 to 05 are follow-ups |
| fe | CODE review r2 | antigravity:gemini-4-neon-high | 453795d5e | `docs/reviews/2026-12-23-qc-full-inspection-main-code-fe-r2.md` | 0 | APPROVED, 2 low: the hint of a copied check, and a file count in the evidence file |
| be | CODE review r1 | antigravity:gemini-4-neon-high | 61f76cc6b | `docs/reviews/2026-12-23-qc-full-inspection-main-code-be-r1.md` | 0 | REVISE: 1 high (A10 in a count correction with a Hold or Cek ulang), 2 low; all accepted |
| both | hand-off FE and BE | ARC session | 9552a1622 (fe 453795d5e), 59be6dcc8 (be 2f2dcabb2) | merged without a conflict. No check ran on the merged tree | – | BE merged before its CODE review was APPROVED: r1 F1 (high) is open, and its fix is in work |
| both | T23 to T28 | – | – | – | – | skipped by the user on 2026-12-23 ("skip test dan qa langsung push dan buat pr"): records, full verify, CODE review of the branch, QA report, QA final review |
| be | CODE review r1 fixes | claude:claude-opus-5-6 | 743788543 (F1), f3f949790 (F2) | the two changed test files: 27 and 40 pass | 0 | RED 4 and 1. ARC read both changes. No typecheck, broad suite, or security update for them (user: skip the tests) |
| be | CODE review r2 | antigravity:gemini-4-neon-high | f3f949790 | – | – | not run: the usage limit of Antigravity, until 2026-12-23 05:54 WIB |
| both | full verify of the merged tree | ARC session | cc83b3e3d | full API suite 11,089 of 11,090 pass in six shards; migration 815 pass, 3 skip; API typecheck, conventions, arch 74; shared gate 2,767; web typecheck, conventions, arch 11, logic 5,636, UI 5,151; web build; parity `--strict`; `check:security` PASS (189 files) | 0 | asked by the user on 2026-12-23. The one red case (`purchase-order.routes.test.ts`, AC37 of po-number-format) comes from the local `.env.test`: it sets `PURCHASE_FRAGRANCE_PO_PREFIX=FOM`, and the test needs an empty value. With an empty value the file passes 14 of 14; this branch does not change it. Code review BE r2, the browser check, and QA stay open |
| be | CODE review r2 | codex:gpt-6.3-astra | f3f949790 | `docs/reviews/2026-12-23-qc-full-inspection-main-code-be-r2.md` | 0 | APPROVED, 1 low: accepted risk, old partial decisions with the same millisecond |
| both | CI of PR #1077 | – | 2b093fcc4 | run 51143568070: `frontend-ui` fail, every other job pass | 1 | two focus cases of Cek Kuantitas; the fix is in work on the fe branch |
| fe | CI fix, and CODE review r2 F1, F2 | claude:claude-opus-5-6 | 18b18f85b, ed4854dda, 29dcf239e, 9c6a340ac | UI `src/test/qc/incoming` 1,088 and logic 1,262 pass; typecheck; conventions; `check:security` PASS | 0 | cause: a 0 ms timer looked for the errors before React rendered them, so a slow computer moved no focus. Four lot dialogs now use `useFocusFirstError` of `main` |
