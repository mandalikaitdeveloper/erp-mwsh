# Plan: QC full inspection (Sortir 100%, Hitung 100%)

Date: 2026-12-22 · Branch: `feature/qc-full-sorting` (flow §2.0) · Tier: Full (migration, shared contract, both tracks)
Modules: [qc/full-inspection](../modules/qc/full-inspection/README.md)

Status: replaced (user, 2026-12-22) by [2026-12-22-qc-full-inspection-main.md](2026-12-22-qc-full-inspection-main.md). The change goes to `main` first.
Notes N1 to N20 still hold where the new plan names them. The ledger is the record of the first build.

## Change brief

- A failed check gets one more way on: a full sort or a full count. It holds the lot with a BA, and QC staff save its result.
- "Cek ulang" and "Cek lagi" of Cek Kualitas need a reason. "Cek ulang" is refused at or above Re.
- Design: a HOLD plus one order row ([data.md](../modules/qc/full-inspection/data.md#approach)). Screens: [ui.md](../modules/qc/full-inspection/ui.md).
  Contract: [api.md](../modules/qc/full-inspection/api.md). States and locks: [flow.md](../modules/qc/full-inspection/flow.md).
- Non-goals: supplier charge-back, a new BA template, a Purchasing notice of a HOLD, defect classes, and switching rules.
- The build stands on `staging` 92821e287, which holds #1027 and #1037 (back-merge #1049, c8eb94c63). Line numbers point to that code.

## Base and release

Decided (user, 2026-12-22): the change goes to `staging` only. It reaches production with the `staging` release.

1. The build starts on `staging` after the back-merge of #1027 and #1037. The PR goes into `staging`.
2. No PR into `main`, and no back-merge for this feature.
3. Release notice (api.md → Contract changes): API and web ship together, and users reload every open ERP tab after the release. T28 puts it in the PR
   text for the person who releases `staging`. That person checks that both apps run the new version before users return.

Both sides hold every core symbol of this plan. The parts of #1037 (`assertSpecialTestsAllowed`, `special_sample_qty`, the special test card) reach
`staging` only with the back-merge. Known differences (read 2026-12-22, `staging` 50e233fcc):

| Topic | `main` | `staging` | Effect |
|---|---|---|---|
| Locked lot | `LockedLot`, `lockLots` | `LockedItemLot`, `lockItemLots` | type and call names |
| Whole quantities | `assertFgWholeQuantities` | `assertItemUnitQuantities` with paths | `checked_qty` uses the check of its side |
| Plan input | `planQuantity` | `planInput` with the PO line | T11 calls the one of its side |
| Count column | `matches_sj` | `matches_delivery_note` | fixtures |
| Migration names | QC folders dated `20261216`–`20261221` | the same changes with other names up to `20261221150100` | N1 |

T5 ran this table again on `staging` 92821e287 (2026-12-22). All five rows hold; the unit check now also covers the count. The migration names end at
`20261222090400_qc_special_test`. `QCIssueRelease` is a dormant table without an endpoint, so A5 needs no new case. No rule, contract, or task changed.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready recorded, self-review done | ARC (Kujangga) |
| ARC | Kujangga | T4–T7, T9, T23–T24 | Start bundle approved, base checked, contract SHA and fork SHA recorded; later the records | BE and FE (Kujangga); after T24 QA (Kujangga) |
| BE | Kujangga | T10–T16 | `be` tasks in the ledger, affected tests and typecheck green, security evidence, CODE review `APPROVED` | ARC (Kujangga) |
| FE | Kujangga | T8, T17–T22 | `fe` tasks in the ledger, affected tests and typecheck green, security evidence, CODE review `APPROVED` | ARC (Kujangga) |
| QA | Kujangga | T25–T28 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

## Tasks

`SH` is `packages/shared/src/qc`. `API` is `apps/api/src/modules/application/qc`. `AT` is `apps/api/src/test`. `WEB` is
`apps/web/src/features/qc`. `WT` is `apps/web/src/test/qc`.

The numbers are labels; `Depends` sets the order: T5, T6, T7, T9, then T10–T16 beside T17–T19, T8, T20–T22, then T23. Why: N14.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/full-inspection/README.md`, `docs/modules/qc/full-inspection/ui.md` | `feature-discovery`, `module-documentation` | – | Ready line in README `## Ready` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every refusal has a negative case, every element names its data | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Ledger row `hand-off SA`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the commit that the PLAN review approves: checklist, consumer of every endpoint, plan-checks greps (N8) | T3 |
| T5 | docs | ARC | docs (approval, base) | this plan, `docs/prd/README.md` (row `planned`), `docs/modules/qc/full-inspection/`, planned-change pointers in `docs/modules/qc/{final-decision,special-test}/README.md` (N9) | `feature-plan`, `module-documentation` | – | After the start bundle. The branch stands on its approved base; the table of Base and release was run again there; `git merge-base --is-ancestor <back-merge commit> HEAD` exits 0 on `staging`; one approval commit | T4 |
| T6 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_full_inspection/migration.sql`, `packages/shared/src/enums.ts`, `SH/incoming/{incoming-decision,incoming-count,incoming}.schema.ts` and their `.schema.test.ts`, `SH/issue/issue.schema.ts` and `.schema.test.ts`, `SH/incoming/{decision-calculation,final-decision-calculation,count-calculation}.ts` and their `.test.ts`, `docs/prd/README.md` (row `contract-locked`) | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D07, D11, D13, H01, H06, H07, S10, S11 | One commit; its SHA is the contract SHA and the fork SHA. It writes nothing under `apps/api/src/`. Tests fail first. Schema: each flag only with its result, strict objects, optional response fields, an old response still parses (AC21). Rules (N2, N3): the cases of N15. SQL: N1, no unintended `DROP`, `migrate status` clean. `bun run --cwd packages/shared gate`; `bun run --cwd apps/api gate`; `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. All green | T5 |
| T7 | contract | ARC | tests (reset) | `AT/setup.ts` | `backend-database`, `backend-testing` | D13, L290 | A commit of its own on `feature/qc-full-sorting` (N14). A probe in the scratch folder inserts one order of a count and one of a decision, then runs the reset: it fails before and passes after. The baseline of both tracks: `bun run --cwd apps/api gate`; `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc` | T6 |
| T9 | contract | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC` with the contract and fork SHA (T6), the reset SHA (T7), and the check output; next BE and FE (Kujangga). The row changes no code. ARC stops | T7 |
| T10 | be | BE | tests (database) | `AT/qc/qc.fixture.ts`, `AT/migration/qc-full-inspection.migration.test.ts` (new), `AT/qc/reset-database.test.ts`, `AT/qc/sampling-standard/sampling-standard.reset.test.ts` | `backend-database`, `backend-testing` | D13, L290, T05 | First BE merges the reset SHA of T7 into `feature/qc-full-sorting-be` and records it in the ledger. Then the cases of N16, each with the name of its constraint or trigger and a RED proof on a scratch schema without that guard; the time rule of N13. `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api test src/test/qc/reset-database.test.ts src/test/qc/sampling-standard/sampling-standard.reset.test.ts`; `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | service (quality choice) | `API/incoming/incoming.decision.service.ts`, `API/incoming/internal/{incoming-decision-rules,incoming-decision-posting,incoming-decision-view,incoming-lock,incoming-stored-result}.shared.ts`, `AT/qc/incoming/incoming.full-inspection-quality.test.ts` (new), `AT/qc/incoming/incoming.decision-body.fixture.ts`, the API tests of N4 | `backend-endpoint`, `backend-database`, `backend-testing` | D03, D14, E01, S05, S10, S11, T01, T08 | Fails first: a reason of a Cek ulang is stored (today it is dropped, `incoming.decision.service.ts:301`); AC1, AC3, AC4, AC17, AC18, AC19, AC20, AC21, AC24 (choice), AC31, AB1, AB4 (choice); the BR4 refusals of the quality choice (no plan, a sample equal to the lot); the replaced cases of N4; the parse rule of N5; the quality rows of N18 without a result; the replays and hashes of N17; the clock of N13; one detail read has no query per lot (D09). `bun run --cwd apps/api test src/test/qc/incoming`; `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | service (sort result, guards) | `API/incoming/incoming.decision.service.ts`, `API/incoming/internal/{incoming-decision-rules,incoming-decision-posting}.shared.ts`, `API/incoming/internal/incoming-decision-correction.shared.ts`, `API/internal/qc.shared.ts`, `API/issue/issue.service.ts`, `AT/qc/incoming/incoming.full-inspection-result.test.ts` (new), `AT/qc/incoming/incoming.full-inspection.race.test.ts` (new), `AT/qc/issue/issue.service.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D14, S10, S11, S13, T07, T08 | Fails first (N3, N6): AC7, AC8, AC9, AC13 (quality), AC14, AC22, AC23, AC24 (result), AC27, AC28, AC30, AC33, AC34, AB2, AB3, AB4 (result, correction), AB6, AB7, AB8, AB10; the quality rows of N18; the replays and hashes of N17; both winners of result against reversal, return, and count correction; a result before the count is refused; a corrected result opens the order again; the final decision posts 900 and 100. `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | service (count) | `API/incoming/incoming.count.service.ts` (`countItemHash`), `API/incoming/internal/{incoming-count-posting,incoming-count-view}.shared.ts`, `AT/qc/incoming/incoming.full-inspection-count.test.ts` (new), `AT/qc/incoming/incoming.count-body.fixture.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D14, S10, S11, S13, T07, T08 | Fails first (N7): AC2, AC5, AC10, AC11, AC12, AC13 (count), AC25, AC26, AC32 on every count path (N11), AB3, AB4, AB9, AB10 (count); the `KG` limit at 500 and 501 boxes; the count rows of N18; the hashes of N17, also in a correction; the clock of N13; a surplus full count keeps its reason and its confirmation. `bun run --cwd apps/api test src/test/qc/incoming`; `bun run --cwd apps/api typecheck` | T12 |
| T14 | be | BE | endpoint (move) | `API/incoming/incoming.full-inspection.service.ts` (new), `API/incoming/{incoming.controller,incoming.route,incoming.schema}.ts`, `AT/qc/incoming/incoming.full-inspection.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A04, S01, S02, S05, S06, S11, H02, H05, T02, T08 | Fails first: 401; 403 without the release key (AB5); refused without the category `read` key; 404 for a lot of another Incoming; 201 for both checks, also without `receive`. One order and one audit event of N8, both versions + 1, one activity log, the BA number, held quantity, and findings unchanged, no Goods Issue (AC16). A new key on the present versions 400 `QC_STATE_INVALID`; old versions 409 `STALE_VERSION`; the same key and body the first result; the same key with another body 409 `IDEMPOTENCY_CONFLICT`. BR4 422 (AC29, both variants); the BR14 reason 422; both winners of move against "Cek lagi"; the parallel sends of N17. `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T13 |
| T15 | be | BE | self-review | `docs/reviews/2026-12-22-qc-full-inspection-be-security.md` | `backend-security-review` | – | Ledger row `self-review BE`; evidence file; after its commit `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` exits 0 | T14 |
| T29 | be | BE | service (count correction) | `API/incoming/internal/incoming-count-posting.shared.ts`, `AT/qc/incoming/incoming.full-inspection-count.test.ts` | `backend-auth`, `backend-endpoint`, `backend-testing` | S01, S14, D14, S11, T07 | Fails first: AC35 and AB11, with and without a replacement, for a choice and for a move, and nothing stored; Kepala QC with the category `receive` key passes; staff still correct a plain HOLD, a full count, and a Release without a result; a resend returns the first result; a move and a correction at once (N20). `bun run --cwd apps/api test src/test/qc/incoming`; `bun run --cwd apps/api typecheck` | T15 |
| T16 | be | BE | hand-off | – | none (hand-off) | – | `be` CODE review `APPROVED`, track merged by ARC, ledger row `hand-off BE`, next ARC (Kujangga). BE stops | T29 |
| T17 | fe | FE | api-client, form | `WEB/incoming/{incoming-decision-forms,incoming-decision-form.schema,incoming-count-forms,incoming-count-form.schema,incoming.service,incoming-errors,use.incoming,use.incoming-decide,use.incoming-count,use.incoming-decision-form}.ts`, `WT/incoming/{incoming-decision-form.schema,incoming-forms,incoming-count-form.schema,incoming-count-forms,incoming.service}.test.ts`, `WT/incoming/{use.incoming-decision-form,use.incoming-decide,use.incoming-count,use.incoming}.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FT02, FD02, FD05, FF01, FF02, FF05, FF06, FS10, FS12, FQ01, FQ08 | Logic tests fail first: the request of each choice and result, the exact call of the move, AC4, AC8, AC9 (992 refused), AC17, AC18, AC19, AC20, AC31; an empty choice asks no reason (N4); the replaced cases of N4; an old draft still opens; the hook cases of N12 for quality, count, count correction, and move. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web typecheck` green | T9 |
| T18 | fe | FE | ui (quality) | `WEB/incoming/components/{lot-outcome-field,incoming-decision-lot,incoming-decision-dialog,decision-hold-panel,hold-recheck-card}.tsx`, `WEB/incoming/components/sort-result-form.tsx` (new), `WEB/incoming/components/full-inspection-move-card.tsx` (new), `WT/incoming/incoming-full-inspection-quality.test.tsx` (new), `WT/incoming/{incoming-decision-dialog,incoming-decision-hold,incoming-special-test,incoming-decision-defects,incoming-detail-decision}.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU01, FU05, FU08, FU10, FS01, FQ02, FQ04, DS-B01, DS-M01, DS-M07 | UI tests fail first, with rendered text: the T18 rows of N19. `bun run --cwd apps/web test:ui src/test/qc/incoming`; `bun run --cwd apps/web typecheck` | T17 |
| T19 | fe | FE | ui (count) | `WEB/incoming/components/{count-lot-dialog,count-hold-panel,incoming-count-dialog,incoming-count-correction-dialog,count-weights}.tsx`, `WT/incoming/incoming-full-inspection-count.test.tsx` (new), `WT/incoming/{incoming-count-dialog,incoming-count-correction-dialog,incoming-count-weights,incoming-count-limits}.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU01, FU05, FU08, FU10, FS01, FQ02, FQ04, DS-B01, DS-M07 | UI tests fail first, with rendered text: the T19 rows of N19. `bun run --cwd apps/web test:ui src/test/qc/incoming`; `bun run --cwd apps/web typecheck` | T18 |
| T8 | fe | FE | ui (move on the detail page) | `WEB/incoming/components/{incoming-detail,incoming-lot-work,full-inspection-move-card}.tsx`, `WT/incoming/{incoming-detail,incoming-detail-decision}.test.tsx`, `WT/incoming/incoming-full-inspection-move.test.tsx` (new) | `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FS01, FS10, FS12, FQ02, FQ08, FU10, DS-B01, DS-M07 | UI tests fail first, with rendered text: the T8 rows of N19, opened from the detail page. `bun run --cwd apps/web test:ui src/test/qc/incoming`; `bun run --cwd apps/web typecheck` | T19 |
| T20 | fe | FE | ui (steps, history, prints) | `WEB/incoming/components/{incoming-lot-work,incoming-decision-history,incoming-count-history,lot-check-view}.tsx`, `WEB/incoming/prints/{lot-document,ba-hold-print,count-report-print,quality-report-print}.ts`, `WEB/issue/components/issue-detail.tsx`, `WEB/issue/use.issue.ts`, `WT/incoming/{incoming-lot-status,incoming-decision-history,incoming-count-history}.test.tsx`, `WT/incoming/{ba-hold-print,count-report-print,quality-report-print}.test.ts`, `WT/issue/{issue-detail,issue-return,use.issue,use.issue-lot-decided}.test.tsx` | `frontend-ui`, `print-report`, `frontend-testing` | FU07, FU08, FS03, FQ02, DS-C08 | Tests fail first, with rendered text: the T20 rows of N19; the hook cases of N12 for reversal and return; the BA rule of N10. Then check each `Elements` row and each permission matrix line of `ui.md` against its component. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck`; `bun run check:parity` | T8 |
| T21 | fe | FE | self-review | `docs/reviews/2026-12-22-qc-full-inspection-fe-security.md` | `frontend-security-review` | – | Ledger row `self-review FE`; evidence file; after its commit `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` exits 0 | T20 |
| T30 | fe | FE | ui (history) | `WEB/incoming/components/`, `WEB/incoming/incoming-count-forms.ts`, `WT/incoming/` | `frontend-auth`, `frontend-ui`, `frontend-testing` | FS01, FQ02, FQ04 | UI test fails first: AC35 for the five roles of the permission matrix, for a choice and for a move; the button of a plain HOLD and of a full count stays (N20). `bun run --cwd apps/web test:ui src/test/qc/incoming`; `bun run --cwd apps/web typecheck` | T21 |
| T22 | fe | FE | hand-off | – | none (hand-off) | – | `fe` CODE review `APPROVED`, track merged by ARC, ledger row `hand-off FE`, next ARC (Kujangga). FE stops | T30 |
| T23 | docs | ARC | docs | `docs/modules/qc/full-inspection/` (status cells), `docs/modules/qc/{final-decision,special-test}/README.md` (N9), `docs/modules/README.md`, `docs/prd/README.md` (row `qa`), `docs/product-context.md` (Sortir 100%, Hitung 100%), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | On the merged branch: `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green, `bun scripts/check-parity.ts --strict` green, and `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` exits 0 with both evidence files. Links resolve; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T16, T22 |
| T24 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC (records)`, next QA (Kujangga). ARC stops | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-12-22-qc-full-inspection.md` → Black box | `backend-testing`, `frontend-testing` | – | One row per AC1–AC35 and AB1–AB11, and one per replaced rule of N9 with its new proof; every row PASS | T24 |
| T26 | qa | QA | white box | `docs/qa/2026-12-22-qc-full-inspection.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1–BR18 with its code path and test; security evidence PASS; CODE branch review `APPROVED` | T24 |
| T27 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T25, T26 |
| T28 | qa | QA | hand-off | `docs/qa/2026-12-22-qc-full-inspection.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`. The PR text holds the release notice of Base and release. End stop to the user before any push | T27 |

### Rule and AC map (L007, L217, L268)

An API or shared task proves the rule. A UI task proves the rendered value (N19).

| Rule | AC and AB | Shared, API | UI, print |
|---|---|---|---|
| BR1, BR2 | AC1, AC2, AC3 | T6, T11, T13 | T18, T19 |
| BR3 | AC4 | T6, T11 | T17, T18 |
| BR4 | AC5 (count), AC29 (both variants); quality: no plan, full sample | T6, T11, T13, T14 | T18, T19, T8 |
| BR5 | AC6 | T6 | T20 |
| BR6, BR7 | AC7, AC8, AC9, AC22, AC24, AC28, AC30, AB2 | T6, T12 | T17, T18; AC28 in T19 |
| BR6 (A5) | AC23, AB8 | T12 | T20 |
| BR6 (A6) | AC32, AC34 | T12, T13 | T19, T20 |
| BR8 | AC10, AC11, AC26 | T6, T13 | T19, T20 |
| BR9 | AC12, AB6 | T12, T13 | T18, T19 |
| BR10 | AC13, AC25, AB10 | T12, T13 | T18, T19 |
| BR11 | AC14 | T12 | T20 |
| BR12 | AC15 | T12 | T20 |
| BR13 | AC16, AB5 | T14 | T8, T18, T19, T20 |
| BR14 | AC17 | T6, T11, T14 | T17, T18, T8 |
| BR15 | AC18, AC19, AB1 | T6, T11 | T17, T18 |
| BR16 | AC20, AC31 | T11 | T17, T18, T20 |
| BR17 | AC21, AC27, AC33, AB7 | T6, T10, T11, T12 | T20 |
| S05, S11, D14 | AB3, AB4, AB9 | T11, T12, T13, T14 (N17, N18) | T17 |

### Notes

- **N1 (T6).** One folder: the table, the columns, the CHECKs, and the triggers of data.md. Its timestamp is later than the newest folder of `staging`
  at that moment, the back-merged folders included. No Prisma enum changes.
- **N2 (T6, T11, T17).** Today `needsDeviationReason` returns false for a `RECHECK` and true for a `RELEASED` after a HOLD
  (`packages/shared/src/qc/incoming/decision-calculation.ts:185`), and both apps call `findQualityCheckIssues` (`:226`). T6 keeps both results for
  every entry of today. The new fields change them only when present: `checked_qty` needs no reason, and `full_inspection` with a destructive test at
  Re needs one (BR14). The two new rules of BR15 come in a function of their own: a `RECHECK` needs a reason, and is refused at or above Re of any
  test. T11 and T17 call it, each with its tests in the same commit. No flag stays behind.
- **N3 (T6, T12).** The rest to sort is `startDecisionQuantities(lot).good_qty` (`decision-calculation.ts:172`), read under the lot lock. It leaves out the destroyed units and
  the open issue. The line source stays `SORTING`, and REJECT needs no new formula.
- **N4 (T11, T17).** The web entry uses `RECHECK` as the placeholder of an empty choice (`incoming-decision-forms.ts:347`). T17 stops that, or the
  form asks a reason before QC chooses. API tests with a Cek ulang: `incoming.{special-test,special-test-followup,special-test-issue,
  special-test.routes,special-test.race,decision-hold,decision-view,decision-defects,final-decision,count-outcome}.test.ts`. T11 gives each a reason;
  in `count-outcome` only the quality check of line 224, because a Cek ulang of the count has none. T11 also replaces the cases at Re. Each test keeps
  its assertions of number, order, photo, permission, and query count (L234):

  | Case today | Replacement in T11, or T17 for the form |
  |---|---|
  | `incoming.special-test.race.test.ts:44`: a Cek ulang whose only issue is one destructive failure at Re 1 | one visual issue below Re, and a destructive test of 13 with 0 issues |
  | `incoming.special-test.test.ts:168`: 13 is saved and 14 refused, with a Cek ulang | the same bounds, with a Release and a reason |
  | `incoming.special-test.test.ts:207` (AC43): a special-test failure opens Cek ulang | Cek ulang is refused; Hold and Release with a reason stay. New: the same refusal for a destructive test |
  | `incoming.special-test-issue.test.ts:81` (`recheckOf`), `incoming.special-test-followup.test.ts:82` and `:526`, `incoming.special-test.routes.test.ts:129`, `:171`: checks that only need a posted Goods Issue | one visual issue below Re, and each destructive test with 0 issues. Two tests still post two issues from one number allocation, and three checks still give the list its three rows |
  | `incoming.special-test-issue.test.ts:213`: an unknown photo is refused after the issue and the stock are written | `specialCheckOf` with a Release and a reason. The failed line and its unknown photo stay, so the refusal still comes after both inserts and proves the rollback |
  | `incoming.special-test-issue.test.ts:277`: a test that destroys nothing saves without a Goods Issue | `specialCheckOf` with a Release and a reason, with the same issue; the assertion of 0 Goods Issues stays |
  | `incoming.special-test.test.ts:156`, `:321`, `:394`, `incoming.special-test.routes.test.ts:189`, `:268`: saved lines or photos of a failed special test | a Release with a reason, with the same lines and photos. `:394` also keeps the refusal on the other lot |
  | `incoming.special-test.test.ts:337`, `:341`, `:350`, `:377`, `:378`, `incoming.special-test.routes.test.ts:259`: a photo refusal of a request at Re | a Release with a reason, so only the photo rule can refuse it |
  | `incoming-decision-form.schema.test.ts:303`: the request keeps the order of cards and photos | a Release with a reason |
  | `incoming-decision-form.schema.test.ts:93`: 8 issues save a Cek ulang without a reason | 8 is refused, 7 needs a reason |
  | `incoming-decision-form.schema.test.ts:354` to `:381`: bounds and photo rules with a Cek ulang at Re | a Release with a reason; the photo rule of Hold stays |

  T11 runs `rg -n RECHECK` over both test folders again, because `staging` can hold more cases.
  After a HOLD, a new sample needs `recheck_reason` for each end: Release, Hold, and Cek ulang. Cek ulang also needs `deviation_reason` (AC31).
  Web tests with a Cek ulang (`incoming-decision-defects`, `use.incoming-decide`, `incoming-detail-decision`) follow the same rule in T17 and T18.
- **N5 (T11).** The shared parse schema holds only rules that the item alone breaks. The new required reasons run under the locks after the
  second replay lookup, as the photo rules do (`incoming.decision.service.ts:255`). The new fields join the request hash only when present.
- **N6 (T12).** Order for a `RELEASED` item without a new sample after a HOLD: an open order and `checked_qty` make a result, without the release
  key. Everything else keeps the release key check first, so staff get 403 (AB6). `assertCountCorrectable` also reads an
  active sort result (`qc.shared.ts:410`). One guard for A5 runs after the lot lock in `reverse` and in `recordLoanEvents` (RETURN), for each line that
  credits HOLD: the source condition of the item for a reversal, `returnCondition` for a return. It reads only the lots of the lines that move, in one
  query. The detail shows the same answer: today `reversalBlockedOf` skips every Goods Issue without a special test (`issue.service.ts:248`), and T12
  adds `LOT_SORTED` for all of them. Tests: an ordinary HOLD issue, `LOT_DECIDED` first, a line of another lot still returns, old lot versions
  409 `STALE_VERSION`, the reversal works after the result is corrected, and the query count of both detail paths stays fixed (D09).
  The reversal of a return or of a settlement credits no HOLD; T12 verifies this in `issue.service.ts` first.
- **N7 (T13).** Today an item without an outcome is a Release (`incoming-count-posting.shared.ts:110`), and only the held quantity asks the key and the
  reason (`:125`), so another quantity passes. Order for a count while an order is open: `full_count` makes the full count, without the release key. Otherwise only the present
  Release with the held quantity, its key, and its reason is accepted; every other count gets 400. `correctCount` calls `postCount` after the
  reversal (`:366`), so the replacement meets the open order again. T13 checks the source `full_count` before that call, for every role.
- **N8 (T6, T7, T10, T14).** No audit event type is added. The move writes `INCOMING_UPDATED` with `kind: "FULL_INSPECTION"` in its payload, as the
  change of a supplier batch does (`incoming.supplier-batch.service.ts:174`). No code reads that type for a decision, and the check history shows the
  move from the order row. `issue.schema.test.ts:225` asserts the exact `QCIssueReversalBlocked` list, so it changes in T6; no web file has a `Record`
  of it. Resets of the new foreign keys: `setup.ts` (T7) and `qc.fixture.ts` (T10). No test makes an order before T10. No permission key is added.
- **N9 (T5, T23, T25).** Changed rules of final-decision: BR1 (opened boxes), BR12 (Cek ulang), BR13 and BR34 (Cek lagi), BR35 (release reason), BR36
  (release key). Of special-test: BR23 and AC42 (reversal after a sort), BR24 and AC43 (Cek ulang after a special-test failure). Their old text stays. T5 adds `planned change:` pointers, and T23 changes them to `changed by:`.
- **N10 (T20).** The user changes the BA content in another workspace (`feature/qc-ba-template`, no commit and no edit on 2026-12-22). That work owns the
  layout, the fields, and the question if a BA is frozen. This plan only fills "Tindakan Perbaikan" (`lot-document.ts:64`) and keeps the rest. The one
  that lands second keeps that line with the action. Before T20, read the state of that branch; a removed line goes to the user.
- **N11 (T13).** Today a count of 0 on a lot with a quality HOLD keeps `quality_status` HOLD with `hold_qty` 0, which the CHECK
  `qc_lots_quality_status_check` refuses (`20261222090400_qc_special_test/migration.sql:147`). T13 first proves the present failure with a test, then adds the guard of A6 before any posting.
- **N12 (T17, T20).** The post-replay codes of api.md → Lost answers join `use.incoming-decide.ts:15`, `use.incoming-count.ts:26` (count and correction),
  the new move hook, and `use.issue.ts:43` and `:85` (return and reversal). Each hook has these cases, new or already present:
  1. The first send gets an ordinary refusal: the form unlocks. The same input keeps its key, and a changed input gets a new key. A code that ends
     the command also gives a new key (`use-command-outcome.ts:305`).
  2. A lost answer, then the exact replay: the same key and body, and one success.
  3. A resend that gets a listed code: the refusal shows, and the form unlocks.
  4. A resend that gets a plain 422 or a 429: the save stays uncertain, with the same key.
  5. Offline: the send waits, and goes out once after the connection is back. When the account changes while it waits, nothing is sent, also after
     the connection is back.
  6. A success whose reload fails or pauses: the notice shows, and nothing is sent again.
  7. A closed and opened dialog keeps the attempt.
- **N13 (T10, T11, T13).** `created_at` of a new check follows data.md → Data rules on every insert path: `storeDecision`
  (`incoming-decision-posting.shared.ts:86`) and `createCount` (`incoming-count-posting.shared.ts:133`). T10 tests that I5 refuses a result with the same
  or an earlier `created_at`; T11 and T13 test two checks at one frozen clock time.
- **N14 (T6, T7, T10).** The lock writes nothing under `apps/api/src/` (flow §6.2), so the reset of `setup.ts` is a commit of its own. It comes after T6,
  because a `TRUNCATE` of a table that does not exist fails. Both tracks fork at T6. BE brings T7 in before its first order test; FE does not need it.
- **N15 (T6).** Shared cases: AC7 (900 and 100), AC9 (991 and 9; 992 refused), AC22 (830 and 170), AC24 (987 minus 3 is 984), AC8, AC10 (shortage 5),
  AC26 (shortage 4); AC4 and AC17 reasons; AC18 and AC19 through the new function; the BR4 offer for 3 and 40 boxes, 500 and 501 `KG` boxes, no plan,
  and a sample equal to the lot; all boxes for a full count. The wait state after an order, a result, a correction, and AC33 (back to a plain HOLD).
- **N16 (T10).** One case per clause of data.md. Deferred guards are read at commit.

  | Guard | Refused | Accepted |
  |---|---|---|
  | I1 | no owner; two owners; a blank reason; a reason on an order of the check itself (`at_check` true) | an order of a check without a reason; a move without and with a reason |
  | I2 | an owner that is not a HOLD; a quality HOLD without its own sample; an owner written later in the same statement; an update of an order; a delete of an order | both kinds of HOLD |
  | I3 | a full count that is not `RELEASED`; a null opened count; no lines; another sum; a line with boxes added after the commit | the header first, then its lines |
  | I4 | `checked_qty` 0 or NaN; on another result; without `sample_decision_id` | above 0 with all three |
  | I5 | no HOLD before; a HOLD without an order; the order of another lot, or of the other kind; a corrected HOLD; a second result; another `sample_decision_id`; an equal or earlier time; the second of two results at once, for each kind; a lot that is not visible yet, for each kind; another isolation than read committed | the result; a new result after its correction |
  | I6 | a blank `recheck_reason`, also U+00A0 alone (the same for I1) | null, and a reason |
  | I7 | any column of a check with an order, or of a result; an update that sets `full_count`, `checked_qty`, or `recheck_reason` on an ordinary check, each alone; an update at repeatable read | the insert paths |

- **N17 (T11, T12, T13, T14).** For each command: parallel sends with one key give one effect, and the others have `replayed: true`. The same key of another
  account is a new request. Each new field alone changes the hash: `full_inspection`, `checked_qty`, `recheck_reason`, and `full_count`, also in the
  replacement of a correction. A stored request and response from before this change, for a decision, a count, and a correction, replays without a
  second posting. One of them is a failed Cek ulang without a reason, sent with old versions.
- **N18 (T11, T12, T13).** The rows of api.md → Cases while a HOLD is open, by role, each with its exact status and `code`:
  - A result on a plain HOLD: 403 for staff, 400 for Kepala QC. Without a HOLD: 400. Both kinds of result.
  - With an order: a new sample 400. A Release or "Tolak seluruh lot" without a result: 403 for staff, saved for Kepala QC.
  - A count of 998 held, then 1.000 without `full_count`: 400, with and without `outcome`, for both roles.
  - A replacement of a full count that is not a full count: 422 for both roles, and the reversal rolls back. The reversal alone opens the order again.
  - A user without the PO category key sends each choice, result, and correction: refused, and no row changes. A lot of another Incoming: 404.
- **N19 (T8, T17–T20).** Rendered cases per UI task:
- **N20 (T29, T30).** The user added BR18 on 2026-12-22, after the start bundle. `correctCount` reverses the newest count and asks no release key today
  (`incoming-count-posting.shared.ts:347`). T29 reads the order under the lot lock, after the state checks and before any posting, and asks the release key when the
  source is the HOLD of an order without a result. T30 hides "Koreksi Hitung" of that HOLD without the key. The contract does not change.

  | Task | Cases |
  |---|---|
  | T18 | AC1; AC3 (error at the line); AC4; BR4 quality (no plan, full sample: no choice); AC7 and AC9 (the numbers in the form; 992 refused); AC8; AC13 with "Putuskan tanpa hasil" only for the release key; AC17; AC18; AC19; AC20 and AC31 (the fields and their errors); AC22; AC24 (984); AC29 (no own sample); AC30; the count notice |
  | T19 | AC2; AC5; AC10; AC11 (all boxes, text "Semua box dibuka: 40 box"); AC12; AC13 and AC25 (count, only for the release key); AC26 (996, shortage 4); AC28 and AC32 (the message of the refusal); a `KG` lot has one weight per box; AC29 (501 `KG` boxes) |
  | T8 | AC16: Kepala QC without `receive` opens the move of a count HOLD from the detail page and saves it, and count, result, and correction stay closed. Staff see no move. AC29: no move. BR14: warning and required reason. The page lock: the move waits for another uncertain write, and other writes wait for it. The attempt stays after the dialog closes |
  | T20 | AC6 for both checks: "Menunggu sortir" and "Menunggu hitung 100%", each with "Unduh BA" and "Isi Hasil", also after the reversal of the result alone; AC14 (step). History: "Hasil sortir: 991 diperiksa" and "Hasil hitung 100%"; AC7 and AC9 (Keputusan Akhir proposes 900 and 100, 991 and 9); AC22 (830 and 170); AC10 (the report "Hitung 100%: semua box dibuka", and the shortage); AC15 for both checks (BA action, held quantity, findings; quality report with 9, 91, and 991 checked). AC16 (the BA line stays empty; history has the account, time, and reason of the move). A count BA keeps 998 after a result of 995 and after its correction (A7). AC20, AC31, and AC21 (labels, and no line for an old check); AC23 and AB8 (text of `LOT_SORTED`, and `LOT_DECIDED` first); AC27, AC33, and AC34 (the step after a correction, and the refusal) |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` (Kujangga) | `feature/qc-full-sorting` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/setup.ts`, `packages/shared/src/qc/`, `packages/shared/src/enums.ts` | `apps/web/`, `apps/api/src/modules/`, other `apps/api/src/test/` paths |
| be | `BE` (Kujangga) | `feature/qc-full-sorting-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/test/qc/`, `apps/api/src/test/migration/qc-full-inspection.migration.test.ts`, `docs/reviews/2026-12-22-qc-full-inspection-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts` |
| fe | `FE` (Kujangga) | `feature/qc-full-sorting-fe` | `apps/web/src/features/qc/`, `apps/web/src/test/qc/`, `docs/reviews/2026-12-22-qc-full-inspection-fe-security.md` | `apps/api/`, `packages/` |
| docs | `ARC` (Kujangga) | `feature/qc-full-sorting`: T5 and the PRD row of T6, then after the tracks merge | `docs/modules/`, `docs/prd/README.md` (ARC is its only writer), `docs/product-context.md`, the Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | `QA` (Kujangga) | `feature/qc-full-sorting`, after the records commit | `docs/qa/2026-12-22-qc-full-inspection.md`, its records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Plan approved: user, 2026-12-22 ("okee" to design, plan, the D13 exception, and mode 1)
- Execution mode: 1 (full execution; the session continues from one position to the next without a question)
- Base and release path: `staging` after the back-merge; PR into `staging` (user 2026-12-22)
- Transport: orca (Orca 1.4.314, detected 2026-12-22)
- Orchestrator: this session, claude:claude-opus-5-6 (user 2026-12-22)
- Doc author: this session, claude:claude-opus-5-6
- Doc reviewer: codex:gpt-6.3-astra, effort high (user 2026-12-22 chose Codex; model and effort from the earlier proposal)
- Main executor (contract): Claude Opus (user 2026-12-22): this session, claude:claude-opus-5-6
- Parallel executors: `be = Claude Opus; fe = Claude Opus`, in parallel (user 2026-12-22); Orca workers, one worktree per track
- Code reviewer: codex (user 2026-12-22)
- Review cap: 5 (user 2026-12-22)
- Finish: stop before push (user 2026-12-22: the push waits for the go-ahead)
- GitHub tracking: no (user 2026-12-22)
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- Decisions A5–A7 (user 2026-12-22): A5 and A6 as designed. A7: the BA content is changed in another workspace, so this feature does not freeze it (N10)
- Exception to D13 (user 2026-12-22): the required reason of a Cek ulang has no database guard; service and form enforce it (data.md → Data rules)
- QA report: `docs/qa/2026-12-22-qc-full-inspection.md`; black box AC1–AC35 and AB1–AB11, white box BR1–BR18
- Contract SHA: e6cc723b0 (first lock 505452300; contract review r1 and r2 changed it, and both tracks merged it)
- Fork SHA: 505452300 (reset SHA of T7: bf75cb4a7)
- Base commit: `staging` 92821e287, merged as c6762da9a
- Environment per track. Postgres is the local container `erp-qcfi-pg18` (Postgres 18, `127.0.0.1:55439`), because the `staging` migration
  `20261221150100_item_s12f_english_names` fails on Postgres 17 and earlier. The host server is Postgres 17. Development Redis port 56390, test Redis port
  6380. The QC suite runs through `test:serial` in 8 shards. Each shard has its own database `flamboyan_qcfi_s<1..8>_test` and Redis index
  (7, 8, 10 to 15), so only one session runs the shards at a time:

  | Owner | Development database | Test database | `REDIS_DB` dev / test |
  |---|---|---|---|
  | contract (later QA) | `flamboyan_qcfi_contract` | `flamboyan_qcfi_contract_test` | 9 / 7 |
  | be | `flamboyan_qcfi_be` | `flamboyan_qcfi_be_test` | 9 / 8 |
  | fe | none (Vitest only) | none | none |

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-6 | – | checklist of `feature-design` step 6 part A | – | every BR has an AC; every refusal has a negative case; every Elements row names its data; A5 is new and open for the user |
| review-DESIGN | r1 | codex:gpt-6.3-astra (high) | f29e279b0 → fix commit | Orca worker, detached review worktree | REVISE | 6 high, 9 medium, 2 low; `docs/reviews/2026-12-22-qc-full-inspection-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6.3-astra (high) | 406eab924 → fix commit | Orca worker, same session, delta | REVISE | 2 high, 7 medium, 3 low; `docs/reviews/2026-12-22-qc-full-inspection-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6.3-astra (high) | db94f6e9d → fix commit | Orca worker, same session, delta | REVISE | 0 high, 2 medium, 2 low; `docs/reviews/2026-12-22-qc-full-inspection-design-r3.md` |
| review-DESIGN | r4 | codex:gpt-6.3-astra (high) | 9096ea041 | Orca worker, same session, delta | APPROVED | 0 findings; `docs/reviews/2026-12-22-qc-full-inspection-design-r4.md` |
| review-PLAN | r1 | codex:gpt-6.3-astra (high) | fa8099fe5 → fix commit | Orca worker, same worktree | REVISE | 7 high, 9 medium, 1 low; `docs/reviews/2026-12-22-qc-full-inspection-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6.3-astra (high) | bf8bb6570 → fix commit | Orca worker, same session, delta | REVISE | 2 high, 5 medium, 1 low; `docs/reviews/2026-12-22-qc-full-inspection-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6.3-astra (high) | db9e82ddb → fix commit | Orca worker, same session, delta | REVISE | 2 high, 2 medium, 2 low; `docs/reviews/2026-12-22-qc-full-inspection-plan-r3.md` |
| review-PLAN | r4 | codex:gpt-6.3-astra (high) | fe61e169b | Orca worker, same session, delta with the design changes | APPROVED | 0 findings; `docs/reviews/2026-12-22-qc-full-inspection-plan-r4.md` |
| self-review ARC | – | claude:claude-opus-5-6 | fe61e169b | checklist of `feature-plan`; map, task, and path scripts | – | every task has an owner, a skill, and a Verification; every BR, AC, and AB is in the map; every AC has a rendered case in N19; no builds or tests ran (docs only) |
| approval | T5 | claude:claude-opus-5-6 | c6762da9a → this commit | `git merge-base --is-ancestor c8eb94c63 HEAD` | 0 | start bundle approved; base table run again; line citations moved to `staging`; pointers of N9 added |
| baseline | T6 | claude:claude-opus-5-6 | 12454eb99 | shared gate; API gate; QC API shards; `test:migration`; web logic and UI of QC | 0 | 3227, 128 arch, 1681, 1248, 1058, 1253 pass. One UI test failed once under load and passed alone. L639, L640 |
| contract | T6 | claude:claude-opus-5-6 | 12454eb99 → 505452300 | shared gate; API gate; `test:migration`; QC API shards; web logic and UI of QC; `check:parity`; typecheck of both apps | 0 | RED: 3 missing exports, 8 failed schema cases. GREEN: 3260 shared, 128 arch, 1248 migration, 1681 QC, 1058 + 1253 web. 43 guard cases of N16 pass on the migrated database. Five unrelated `DROP INDEX` removed; `migrate status` clean |
| contract | T7 | claude:claude-opus-5-6 | 505452300 → bf75cb4a7 | probe in the scratch folder; API gate; QC API shards; web logic and UI of QC | 0 | RED: 23001 on `qc_full_inspections_decision_id_fkey`. GREEN: 1 pass. Both track baselines green (1681, 1058, 1253). no lesson |
| hand-off ARC | T9 | claude:claude-opus-5-6 | bf75cb4a7 | – | – | contract and fork SHA 505452300, reset SHA bf75cb4a7; next BE (Kujangga) and FE (Kujangga) |
| review-CODE contract | r1 | codex:gpt-6.3-astra (high) | 0e9b5c5c1 → f58eb8500 | Orca worker, detached review worktree | REVISE | 1 high, 6 medium, 3 low; 8 accepted, F3 and F8 rejected with a reason; `docs/reviews/2026-12-22-qc-full-inspection-contract-code-r1.md`; L641 |
| contract | T6 fix | claude:claude-opus-5-6 | 0e9b5c5c1 → f58eb8500 | all checks of T6; 53 guard cases; two results at once | 0 | 3261 shared, 128 arch, 1248 migration, 1681 QC, 1058 + 1253 web; the second result is refused for both kinds |
| review-CODE contract | r2 | codex:gpt-6.3-astra (high) | a16adf447 → e6cc723b0 | Orca worker, same worktree, delta | REVISE | 1 medium (rest of F1), accepted; F2 to F10 closed; `docs/reviews/2026-12-22-qc-full-inspection-contract-code-r2.md`. 55 guard cases, 1248 migration and 1681 QC tests pass. no lesson (part of L641) |
| review-CODE contract | r3 | codex:gpt-6.3-astra (high) | ae691c0c6 | Orca worker, same worktree, delta | APPROVED | 0 findings; `docs/reviews/2026-12-22-qc-full-inspection-contract-code-r3.md` |
| fe | T17 | claude:claude-opus-5-6 | 370fd8553 → a193dce95 | `test:logic src/test/qc`; typecheck; parity; web conventions and arch | 0 | 1160 passed, rerun by the orchestrator; RED for each group. The QC UI suite has 4 red cases until T18: a Cek ulang and a Cek lagi now need a reason (BR15, BR16). no lesson |
| be | T10 | claude:claude-opus-5-6 | 89f689528 → a4ef158fb | reset tests; `qc-full-inspection.migration.test.ts`; `test:migration`; typecheck | 0 | Reset SHA bf75cb4a7 merged by 89f689528. RED: 23001 on `qc_full_inspections_decision_id_fkey`, 9 fail. GREEN: 21 reset, 65 guard, 1313 migration |
| be | T11 | claude:claude-opus-5-6 | efe1edceb → 8be399f21 | QC API suite; API gate; parity; typecheck | 0 | RED: 24 of 30 fail; the other 6 fail with their behavior removed. 1715 QC, 128 arch. Contract e6cc723b0 merged by efe1edceb. A sort result answers 400 until T12 |
| be | T10 reviewed guards | claude:claude-opus-5-6 | 8be399f21 → 60bc3a4a6 | the same migration checks; QC API suite, rerun by the orchestrator | 0 | 80 guard cases, 1328 migration, 1715 QC. Each new refusal passes without its guard. no lesson (L641) |
| fe | T18 | claude:claude-opus-5-6 | a193dce95 → 386faa1c1 | `test:ui src/test/qc`; `test:logic src/test/qc`; typecheck; parity; web conventions and arch | 0 | RED 28 of 37, the other 9 fail with their guard broken; 1290 UI (rerun by the orchestrator) and 1160 logic pass; the 4 red cases of T17 are green. `lot-dialog-frame.tsx` added to the files of T18 (second footer action). Texts outside ui.md: T23 records them. No visual evidence yet. no lesson |
| fe | T19 | claude:claude-opus-5-6 | 386faa1c1 → 31eaaaa59 | `test:ui src/test/qc`; `test:logic src/test/qc`; typecheck; parity; web conventions and arch | 0 | RED 14 of 20, the other cases fail with their guard broken; 1311 UI and 1160 logic pass, rerun by the orchestrator. Open: kept weights of a `KG` HOLD after a move go to a fix before T8 (final-decision BR32). "Koreksi Hitung" of a Release without a result shows choices that the server refuses (N7): kept, for the CODE review. No visual evidence yet. no lesson |
| be | T12 | claude:claude-opus-5-6 | 60bc3a4a6 → 743e502dc | QC API suite; API gate; parity; typecheck | 0 | RED 15 of 22, 5 of 8, 9 of 9; mutations close the rest. 1754 QC, rerun by the orchestrator; 128 arch. `incoming.full-inspection.fixture.ts` added to the files of T12 (shared helpers). Refusal texts outside ui.md: T23 records them. no lesson |
| fe | T19 fix | claude:claude-opus-5-6 | 31eaaaa59 → ba7fcfd9a | `test:logic` and `test:ui` of the count files; typecheck | 0 | RED 3 logic and 2 UI; the weights of a `KG` HOLD go away when it gets its order (final-decision BR32). no lesson |
| fe | T8 | claude:claude-opus-5-6 | ba7fcfd9a → ff6168cce | `test:ui src/test/qc`; `test:logic src/test/qc`; typecheck; parity; web conventions and arch | 0 | RED 12 of 18, the other 6 fail with their guard broken; 1332 UI and 1163 logic, rerun by the orchestrator. The card opens from the held step, because the move needs no `receive` (AC16). F003 advisory: `incoming-detail.tsx` has 411 lines. `feature/qc-ba-template` read before T20 (N10): no commit and no edit. No visual evidence yet. no lesson |
| be | T13 | claude:claude-opus-5-6 | 743e502dc → ba554d8b1 | QC API suite; API gate; parity; typecheck | 0 | RED 25 of 33, mutations close the rest; N11 proven (`qc_lots_quality_status_check`). 1787 QC, rerun by the orchestrator; 128 arch. `nextCheckTime` moved to `qc.shared.ts` for both checks. Found, older than this change: `countItemHash` has no `release_reason`, so the same key with another reason replays the first answer; kept. Refusal texts outside ui.md: T23 records them. no lesson |
| fe | T20 | claude:claude-opus-5-6 | ff6168cce → 3986a0d2e | `test:ui src/test/qc`; `test:logic src/test/qc`; typecheck; parity; web conventions and arch | 0 | RED 29 UI and 16 logic, mutations close the rest; 1368 UI and 1203 logic, rerun by the orchestrator. Three source files added (`full-inspection-text.ts`, `qc-labels.ts`, `use.incoming.ts`). Each `Elements` row and matrix line has a component and a test (report §4). N10: `feature/qc-ba-corrective-action` (plan `2026-12-22-qc-form-templates`) lets QC type "Tindakan Perbaikan"; how both share the line is open for the user. No visual evidence yet. no lesson |
| be | T14 | claude:claude-opus-5-6 | ba554d8b1 → 3d2bdcc8c | QC API suite; API gate; parity; typecheck of both apps | 0 | RED 31 of 32 (no route); mutations fail 29 of 32, the rest are the 401 case and two result-after-move cases. 1819 QC, rerun by the orchestrator; 128 arch. The BR4 refusals of both checks take the error path, so the move shares them. Refusal texts outside ui.md: T23 records them; Postman: T23. no lesson |
| fe | T21 fix | claude:claude-opus-5-6 | 3986a0d2e → e432bd054 | `test:logic` and `test:ui` of `src/test/qc`; typecheck; parity; web conventions and arch | 0 | F1 low: the preset Total Issue 0 of an unknown Release stayed in the sort result after a move. RED 1, then 1204 logic and 1368 UI, rerun by the orchestrator |
| self-review FE | T21 | claude:claude-opus-5-6 | 3986a0d2e → 1ad37df2a | `frontend-security-review`; `check:security` | 0 | 1 low finding, fixed; `docs/reviews/2026-12-22-qc-full-inspection-fe-security.md`; scan PASS (108 files, 1 scope), rerun by the orchestrator |
| review-CODE fe | r1 | codex:gpt-6.3-astra (high) | 1ad37df2a | Orca worker, detached review worktree | REVISE | 6 high, 5 medium, 2 low, all accepted; `docs/reviews/2026-12-22-qc-full-inspection-fe-code-r1.md` |
| self-review BE | T15 | claude:claude-opus-5-6 | 3d2bdcc8c → fd63629a5 | `backend-security-review`; QC API suite; API gate; parity; typecheck; `check:security` | 0 | High 0, Medium 0, Low 6: BE-SEC-01 fixed (RED, then GREEN), BE-SEC-02 is approved design and goes to the user, four are older than this change. 1821 QC and scan PASS (88 files), rerun by the orchestrator; `docs/reviews/2026-12-22-qc-full-inspection-be-security.md`. no lesson (L139 covers it) |
| rule change | BR18 | user (SA, ARC: Kujangga) | – | answer to BE-SEC-02 | – | The user chose to close the way around "Hitung 100%" by a count correction: BR18, AC35, AB11, T29, T30, N20. The user also chose that a typed "Tindakan Perbaikan" replaces the action on the BA (BR12) |
| review-CODE be | r1 | codex:gpt-6.3-astra (high) | fd63629a5 | Orca worker, detached review worktree | REVISE | 3 high, 4 medium, 1 low. F3, F6, F7, F8 accepted; F4, F5 rejected with a reason; F1, F2 are an older open unit question and wait for the user; `docs/reviews/2026-12-22-qc-full-inspection-be-code-r1.md` |
| be | T29 | claude:claude-opus-5-6 | fd63629a5 → 5f82284e1 | QC API suite; API gate; parity; typecheck of both apps; `check:security` | 0 | BR18. RED 5 of 47, mutations close the other 9 new tests. 1835 QC and scan PASS, rerun by the orchestrator; 128 arch. BE-SEC-02 closed. The delta waits for CODE review r2. no lesson |
| fix r1 fe | F1–F13 | claude:claude-opus-5-6 | 1ad37df2a → a02468880 | `test:logic` and `test:ui` of `src/test/qc`; typecheck; parity; web conventions and arch; `check:security` | 0 | The entries of a dialog or a draft name their stage and HOLD (`lot-entry-origin.ts`). RED per group; four present test files that proved the old behavior changed. 1229 logic and 1396 UI, rerun by the orchestrator; scan PASS (112 files). The text of a replaced HOLD: T23 records it |
| fe | T30 | claude:claude-opus-5-6 | a02468880 → 4339d16a5 | `test:logic` and `test:ui` of `src/test/qc`; typecheck; parity; web conventions and arch; `check:security` | 0 | BR18, AC35 for the five roles. RED 1 logic and 3 UI. 1230 logic and 1403 UI, rerun by the orchestrator; scan PASS. A 403 closes the count dialog without a text, as lot-inspection ui.md says: kept. no lesson |
| review-CODE fe | r2 | codex:gpt-6.3-astra (high) | 4339d16a5 | Orca worker, new session, delta | REVISE | F1 to F13 of r1 closed. 2 high, 3 medium, all accepted; `docs/reviews/2026-12-22-qc-full-inspection-fe-code-r2.md` |
| fix r1 be | F3, F6, F7, F8 | claude:claude-opus-5-6 | 5f82284e1 → 131d1fa4d | QC API suite; API gate; parity; typecheck of both apps; `check:security` | 0 | RED per finding; mutations close the 5 tests that passed at once. 1842 QC and scan PASS (90 files), rerun by the orchestrator; 128 arch. F1 and F2 wait for the user. no lesson |
| review-CODE be | r2 | codex:gpt-6.3-astra (high) | 131d1fa4d | Orca worker, new session, delta | APPROVED | 0 new findings; F3, F6, F7, F8 closed; F4, F5 reasons accepted; F1, F2 outside the verdict, wait for the user; `docs/reviews/2026-12-22-qc-full-inspection-be-code-r2.md` |
| fix r2 fe | F1–F5 | claude:claude-opus-5-6 | 4339d16a5 → 05fb45089 | `test:logic` and `test:ui` of `src/test/qc`; typecheck; parity; web conventions and arch; `check:security` | 0 | Entries name their lot, stage, and HOLD; one read of the draft per visit. RED 17 logic and 13 UI. 1243 logic, 1420 UI, and scan PASS (116 files), rerun by the orchestrator. Three regression cases have no failing run (report §3). no lesson |
| review-CODE fe | r3 | codex:gpt-6.3-astra (high) | 05fb45089 | Orca worker, new session, delta | REVISE | F1 to F5 of r2 closed. 0 high, 5 medium, 1 low, all accepted; `docs/reviews/2026-12-22-qc-full-inspection-fe-code-r3.md` |
| fix r3 fe | F1–F6 | claude:claude-opus-5-6 | 05fb45089 → 7807ca501 | `test:logic` and `test:ui` of `src/test/qc`; typecheck; parity; web conventions and arch; `check:security` | 0 | One draft state per visit, from a table of its events. RED 9 logic and 11 UI; 4 breaks recorded. 1259 logic, 1431 UI, and scan PASS (120 files), rerun by the orchestrator. no lesson |
| review-CODE fe | r4 | codex:gpt-6.3-astra (high) | 7807ca501 | Orca worker, new session, delta | REVISE | F1 to F6 of r3 closed. 2 medium, 2 low, all accepted; the user chooses the fix of F2; `docs/reviews/2026-12-22-qc-full-inspection-fe-code-r4.md` |
| paused | all | user 2026-12-22 | be 131d1fa4d, fe 7807ca501 | – | – | The user stopped the work. Nothing is pushed or merged. The fix of fe r4 F1, F3, F4 is unfinished and uncommitted in the fe worktree. Open: fe r4 F2 (draft), be r1 F1 and F2 (unit of the PO line), then T16, T22, T23 and later tasks |
