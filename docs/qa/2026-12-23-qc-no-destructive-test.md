# QA: qc-no-destructive-test

Date: 2026-12-23 · Branch: `hotfix/qc-no-destructive-test` · Plan: [2026-12-22-qc-no-destructive-test](../plans/2026-12-22-qc-no-destructive-test.md)
Modules: [qc/special-test](../modules/qc/special-test/README.md), [qc/full-inspection](../modules/qc/full-inspection/README.md)
Head commit: `34df8bebe` (the last commit that changes `apps/` or `packages/`; it holds `main` with PR #1078 and PR #1079) · Base: `e113537ce` · Team mode: team · QA holder: Kujangga
Result: PASS · Sign-off: 2026-12-23

## Environment

- API and web: no running server. The evidence is the automated suites on the head commit. No browser check ran; the user has not asked for one.
  So the look of the screens and the printed layout are not checked. The content is proved by the UI and print tests.
- Databases: `flamboyan_qcnd_full_test` with its clones `_w1` to `_w4`, and `flamboyan_qcnd_mig_test`, on `127.0.0.1:5432`. Never the production database.
- Accounts: each route test builds a token with an exact key set. This report holds no password, token, or cookie.
- Full run on `34df8bebe`, every command exit 0:

| Command | Result |
|---|---|
| `bun run --cwd apps/api test` | 11340 pass, 0 fail |
| `bun run --cwd apps/api test:migration` | 887 pass, 3 skip, 0 fail |
| `bun run --cwd packages/shared gate` | 2858 pass, 0 fail |
| `bun run --cwd apps/api gate` | conventions 0 error; arch 74 pass; type check |
| `bun run --cwd apps/web gate` | conventions 0 error, 3 warn; arch 11 pass; logic 5765 pass; type check |
| `bun run --cwd apps/web test:ui` | 5445 pass |
| `bun run --cwd apps/web build` | built |
| `bun scripts/check-parity.ts --strict`, `bun run check:bun`, `bun run check:workflow` | 0 error |
| `bun run check:security` | PASS (131 changed files, 2 security scopes) |
| `verify-greps.ts --include-ui` | no hit |

- An earlier run on `8a740f7df` had 9 API fails from local settings (plan ledger, row `baseline`). They pass here with corrected settings and a temporary Redis on 6379.
- The rows were first run on `6919fa684`. They passed again on `27e978b90` and `34df8bebe`, after each merge of `main`.
- Not run: `check:audit`, because no dependency changed.

Evidence paths: `api:` = `apps/api/src/test/qc/`, `po:` = `apps/api/src/test/purchase/po/`, `mig:` = `apps/api/src/test/migration/`,
`web:` = `apps/web/src/test/qc/`, `webpo:` = `apps/web/src/test/purchase/po/`, `shared:` = `packages/shared/src/qc/`.

## Black box

AC25–AC28, AC31–AC35, AC38–AC42, and AC44 are removed rules, so they have no case. AC54 is a migration rule: see WB5.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1, AC2, AC3, AC37 | main | Open "Cek Kualitas"; tick "Ada uji khusus"; add three tests; save without the tick | No test at the start; one card with the default standard; the add button is off at 3; a check without the tick saves as today | as expected | PASS | web:incoming/incoming-special-test.test.tsx → AC1, AC2, AC3, AC37; api:incoming/incoming.special-test.test.ts → AC37 |
| BB2 | AC4–AC9, AB5 | negative, boundary | Send 4 tests, no test, a repeated or empty name, no Total Issue, Total Issue 14 for 13 pcs, 6 photos | 422 at each path; nothing is saved; 13 saves | as expected | PASS | api:incoming/incoming.special-test.routes.test.ts → AC4–AC8, AB5; api:incoming/incoming.special-test.test.ts → AC9, AC23; web:incoming/incoming-special-test.test.tsx → AC5–AC9 |
| BB3 | AC10, AB7 | negative | Move the mark between the open and the save | 409 `SAMPLING_PLAN_CHANGED`; nothing is saved | as expected | PASS | api:incoming/incoming.special-test.routes.test.ts → AC10; api:incoming/incoming.special-test.test.ts → AC10, AB7 |
| BB4 | AC11–AC14, AC45 | main, permission | Mark, move, and archive the Default Uji Khusus; mark a draft; act without the key | One mark; 401 and 403; the archive and the draft are refused; the first mark asks a confirmation | as expected | PASS | api:sampling-standard/sampling-standard.routes.test.ts → T11 AC11, AC12; api:sampling-standard/sampling-standard.database.test.ts → BR6; mig:qc-special-test.migration.test.ts → AC13; web:sampling-standard/sampling-standard-page.test.tsx → AC45, AC11 |
| BB5 | AC15–AC18, AB3, AB4 | permission | Choose a version with and without the key; no default; a KG lot; no PO category grant; no token | 201 with the key; 403; 401; 422 `QC_SPECIAL_DEFAULT_MISSING` and `QC_SPECIAL_TEST_NOT_ALLOWED` | as expected | PASS | api:incoming/incoming.special-test.routes.test.ts → 401, AB4, AC15–AC18; api:incoming/incoming.special-test.test.ts → AC15–AC18 |
| BB6 | AC19–AC21, AC43 | main, negative | Visual 3 and a special test with 1, or with 0; Release with and without a reason | HOLD is recommended and names the test; Release against it needs a reason | as expected | PASS | api:incoming/incoming.special-test.test.ts → AC19–AC21, AC43; web:incoming/incoming-special-test.test.tsx → AC19–AC21 |
| BB7 | AC22–AC24 | boundary | 5 + 5 photos; 6 photos; Hold with a line without a photo | 201; 422 `QC_DEFECT_PHOTO_LIMIT`; 422 `QC_HOLD_PHOTO_REQUIRED` | as expected | PASS | api:incoming/incoming.special-test.routes.test.ts → AC22, AC23, AC24 |
| BB8 | AC29, AB6, AB9 | boundary, race | 39 sample units of a lot of 30; a manual Goods Issue at the same time | 422 `QC_SPECIAL_SAMPLE_ABOVE_LOT`; 26 saves; `hold_qty` never goes below 0 | as expected | PASS | api:incoming/incoming.special-test.routes.test.ts → AC29; api:incoming/incoming.special-test.race.test.ts → AB9 |
| BB9 | AC30, AC36 | main | Keputusan Akhir after a special test with 2 issues; archive the version later | Issue Kualitas 5; Riwayat keeps the stored version | as expected | PASS | api:incoming/incoming.final-decision.test.ts → AC30, AC36; web:incoming/incoming-final-dialog.test.tsx → AC30 |
| BB10 | AC46 | main | Tick "Ada uji khusus" | The card has no tick "Uji merusak sampel"; the other fields stay | as expected | PASS | web:incoming/incoming-special-test.test.tsx → AC46 |
| BB11 | AC47 | main | Visual 3 and "Uji Bocor" 1, Release with a reason, Keputusan Akhir | Issue Kualitas 4, Good 996 | as expected | PASS | shared:incoming/decision-calculation.test.ts → AC47; api:incoming/incoming.final-decision.test.ts → AC47, AC53 |
| BB12 | AC48 | main, permission | Save a special test as Cek ulang, Hold, and Release; only `qc:incoming:decide` | No Goods Issue; 1.000 undecided; no `qc:issue` key is needed | as expected | PASS | api:incoming/incoming.special-test-issue.test.ts → AC48 (2 cases); api:incoming/incoming.special-test.routes.test.ts → AC48 |
| BB13 | AC49 | main | Hold with 3 + 1 issues, then the follow-up | Held 1.000; Diperiksa 996; no Goods Issue | as expected | PASS | api:incoming/incoming.special-test-followup.test.ts → AC49; web:incoming/incoming-detail-decision.test.tsx → AC49 |
| BB14 | AC50 | main | "Tolak seluruh lot" after AC49 | REJECT 1.000; lot status REJECT | as expected | PASS | api:incoming/incoming.special-test-followup.test.ts → AC50; web:incoming/incoming-detail-decision.test.tsx → AC50 |
| BB15 | AC51 | main, state | Print the BA and Laporan Kualitas; open Riwayat; also with an old stored answer | No destroyed units and no Goods Issue of a test | as expected | PASS | web:incoming/ba-hold-print.test.ts; web:incoming/quality-report-print.test.ts → AC51 (2 cases); web:incoming/incoming-decision-history.test.tsx → AC51 |
| BB16 | AC52 | main | Open the Purchasing REJECT follow-up of REJECT 4 | 3 visual lines and the line of "Uji Bocor", with photos | as expected | PASS | po:po.reject-followup.test.ts → AC52; webpo:po-reject-followups.test.tsx → AC52 |
| BB17 | AC53 | main | Add a sample of 12 in Keputusan Akhir | Good 984; one Goods Issue `SAMPLING` of 12 | as expected | PASS | api:incoming/incoming.final-decision.test.ts → AC47, AC53 |
| BB18 | AC55 | main | "Sortir 100%" with the special test at its Re, without a reason | It saves; no warning; no Goods Issue; 996 to sort | as expected | PASS | api:incoming/incoming.full-inspection-quality.test.ts → AC55; api:incoming/incoming.full-inspection-result.test.ts → AC55; web:incoming/incoming-full-inspection-quality.test.tsx → AC55 (2 cases) |
| BB19 | AC56 | main, negative | Move the Hold to "Sortir 100%"; send an old `reason` | It saves without a reason; an old `reason` answers 422 | as expected | PASS | api:incoming/incoming.full-inspection.routes.test.ts → AC56 and "a reason that an older screen still sends is refused"; web:incoming/incoming-full-inspection-move.test.tsx → AC56 |
| BB20 | AC57 | negative | Reverse a Goods Issue of a sorted lot, then correct the result | Refused with "Lot sudah disortir. Koreksi hasil sortir dulu."; it posts after the correction | as expected | PASS | api:issue/issue.service.test.ts → AC57; web:issue/issue-detail.test.tsx → AC57 |
| BB21 | AC58, AB13 | state, negative | Open a kept entry with the old tick; send `destructive` true and false | Every entry is back and it saves; 422 with nothing saved and no file stored; the web shows a form message | as expected | PASS | web:incoming/incoming-special-test.test.tsx → AC58; api:incoming/incoming.special-test.routes.test.ts → AC58, AB13; web:incoming/incoming-special-test.test.tsx → AB13 (the visible form message); web:incoming/incoming-decision-form.schema.test.ts → AB13 |
| BB22 | AB1 | negative | Send `destroyed_qty` or a Goods Issue line | 422 at the field | as expected | PASS | api:incoming/incoming.special-test.routes.test.ts → AB1 |
| BB23 | AB14 | race | Send one check twice, and ten times in parallel; replay a check saved before this change | One decision; the replay gives the first answer; another body answers 409 | as expected | PASS | api:incoming/incoming.special-test-issue.test.ts → AB14 (4 cases); api:incoming/incoming.special-test.race.test.ts → AB14; api:incoming/incoming.decision-view.test.ts → AB14, H06 |
| BB24 | AC22 of form-templates, AC55 | regression | Print the inspection form of a lot with a special test, sorted with 20 more issues; print the BA with its four texts | Every special test with its result; Good 976, Issue 24; the four texts; no destroyed unit | as expected | PASS | api:incoming/incoming.inspection-form-full.test.ts → "a sort that finds more issues than Re allows keeps the visual and the special results of the own sample"; shared:incoming/inspection-form-calculation.test.ts → AC22; web:incoming/inspection-form-print.test.ts; web:incoming/ba-hold-print.test.ts |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR25 | `packages/shared/src/qc/incoming/incoming-decision.schema.ts` → `QCSpecialTestFieldsSchema` | strict object: old tick, sample quantity | shared:incoming/incoming-decision.schema.test.ts → AC58, AB13; web:incoming/incoming-decision-form.schema.test.ts → BR25, AB1 | PASS | |
| WB2 | BR26 | `decision-calculation.ts` → `rejectDefects`; `purchase/internal/reject-followup.shared.ts` → `rejectLinesOf` | sample owner and reuse; every special test | shared:incoming/decision-calculation.test.ts → AC47, "BR26: the lines of a later decision"; po:po.reject-followup.test.ts → AC52, BR26 | PASS | |
| WB3 | BR27 | `incoming.decision.service.ts` → `createSpecialTests`; `qc/internal/goods-issue.shared.ts` → `applyLotChanges`; `issue.service.ts` → `reverse` | no posting; status CASE both sides; full rollback | api:incoming/incoming.special-test-issue.test.ts → AC48, "flow.md → Failure"; api:issue/issue.lot-place.test.ts → "a loan of the whole RELEASE lot"; api:incoming/incoming.special-test-followup.test.ts → AC50 | PASS | |
| WB4 | BR28 | existing sample path of Keputusan Akhir | a sample after a special test | api:incoming/incoming.final-decision.test.ts → AC53 | PASS | |
| WB5 | BR29, AC54, AB15 | `prisma/migrations/20261223090000_qc_no_destructive_test/migration.sql` | guard: each count alone, together, and under a lock wait; every kept object | mig:qc-no-destructive-test.migration.test.ts → AC54 and AB15 (40 cases) | PASS | |
| WB6 | BR30 | `incoming-decision-form.schema.ts` → `parseDecisionDraft`; `incoming-decision-forms.ts` → `specialTestField` | old tick true and false; bare card path per code | web:incoming/incoming-decision-form.schema.test.ts → AC58, AB13 | PASS | |
| WB7 | BR31 | `incoming.full-inspection.service.ts` → `moveToFullInspection`; `takenByRecheck` | no reason; the units of a Cek ulang are its issues | shared:incoming/decision-calculation.test.ts → AC55, N9; api:incoming/incoming.full-inspection.routes.test.ts → AC56 | PASS | |
| WB8 | D09 (list) | `issue.service.ts` → `list` | 1 and 3 rows send the same statements | api:issue/issue.service.test.ts → "D09: the list of one Goods Issue and of three" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-23-qc-no-destructive-test-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-23-qc-no-destructive-test-fe-security.md` | 0 | PASS |

Both files hold a re-review up to `27e978b90`, with the migration, the contract removal, and the merge of PR #1078. The merge of PR #1079 changed no source line of this branch; the CODE review r5 covers it.

CODE review: `antigravity:gemini-4-neon-high` for fe r1, be r1 and r2, and branch r1 (APPROVED at `8a740f7df`).
`codex:gpt-6-luna` for branch r2 to r5 (APPROVED at `6919fa684`, `7d0cf658c`, `27e978b90`, and `34df8bebe`, no findings). Records: `docs/reviews/2026-12-23-qc-no-destructive-test-code-*.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB21 | The refusal of the old tick showed at "Standar" | FE | fixed in `6919fa684` |
| Q2 | low | WB3 | The rollback test of a check left with the removed tests | BE | fixed in `39aabe483` |
| Q3 | medium | BB21 | No test proved that the refusal of the old tick is visible | FE | fixed in `7d0cf658c` |
| Q4 | medium | QA review r1 | The report used a result that team mode does not allow | QA | fixed in this report |
| Q5 | medium | QA review r1 | The security evidence stopped before the contract and migration commits | BE, FE | fixed in `a4066ed09` |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.
- [x] The CODE review covers `34df8bebe` (r5, with the QA rows as a delta), and the QA final review r3 is APPROVED (`docs/reviews/2026-12-23-qc-no-destructive-test-qa-r3.md`).

QA sign-off: 2026-12-23, by the session of the QA holder Kujangga (claude-opus-5-6), on code head `34df8bebe`.
