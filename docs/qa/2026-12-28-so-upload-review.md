# QA: count upload review and extreme differences

Date: 2026-12-28 · Branch: `feature/so-upload-review` · Plan: [2026-12-28-so-upload-review](../plans/2026-12-28-so-upload-review.md)
Modules: [warehouse/stock-opname](../modules/warehouse/stock-opname/README.md)
Head commit: `155174e44a` (last code commit: merge of the fixture fix `17f8564553`; the black box ran on `324e634033`, and the delta `324e634033..155174e44a` changes only the test fixture `apps/api/src/test/warehouse/stock-opname/fixtures.ts`, no production code) · Team mode: team · QA holder: Mikael (mikaeladityan), with codex:gpt-6-luna as the final reviewer
Result: PASS · Sign-off: Mikael (QA position), 2026-12-28, after the QA final review round

## Environment

- API: `localhost:3000` (feature worktree) · Web: `localhost:3001` (Vite dev) · Database: `flamboyan_sour_qa`, a clone of the local development database (never the production database)
- Accounts per role: system position account (PJ and approver; BR60 lets the ITEM PJ approve with the key)
- Tools: Orca embedded browser (live screenshots by a Haiku QA agent, checked by the orchestrator), Bun `fetch` scripts against the API
- Screenshots and harness: `.design-board/qa/so-upload-review/` (gitignored)
- State set by hand in the QA clone only: the harness and SO-202612-00006 move an opname to COUNTING round 2 to show the round 2 preview, because the PJ cannot return its own opname (BR18, expected).

## Black box

Saved assertions: API cases run in the harness `.design-board/qa/so-upload-review/bb-assert.ts` (QA clone, warehouse `gfg-sby`, tolerance 0 %); its run log `.design-board/qa/so-upload-review/bb-assert.log` ends `ALL PASS (30 assertions)`. Screen cases cite the UI component test that asserts each Expected clause, plus the live screenshot in `.design-board/qa/so-upload-review/shots/`. Evidence lives in `.design-board/qa/so-upload-review/` (gitignored, L208).

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence (saved assertion) |
|---|---|---|---|---|---|---|---|
| BB1 | AC41 | main (screen) | Round 1 opname; upload a CSV with known SKUs and 1 unknown SKU | Valid rows table: Baris, SKU, Nama, Dihitung; no Sistem, Selisih, or Ekstrem column | Headers BARIS, SKU, NAMA, DIHITUNG; rejected row `TIDAK-ADA` | PASS | `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:315` "AC41 lists line, SKU, name, and counted quantity of every valid row in round 1, with no system columns"; shot `08-preview-round1.png` |
| BB2 | AC41 | negative (BR10, AB10) | API preview in round 1 | Each valid row has `line`, `sku`, `name`, `counted_qty`; first data row is line 2; no `system_qty`, `difference`, `is_extreme`; unknown SKU rejected | As expected | PASS | harness clauses `BB2` (5 assertions) |
| BB3 | AC42 | main (screen) | Round 2 preview; type a SKU part in "Cari SKU atau nama" | Only matching rows show; Terapkan still saves every valid row | As expected | PASS | `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:329` "AC42 search PB2E leaves one row, and Terapkan still saves both valid rows"; `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:342` "AC42 searches the name too, ignoring case, and shows an empty message when nothing matches"; shot `07-preview-search.png` |
| BB4 | AC43 | boundary | Count one item to 0 (−100 %), one to ×3 (+200 %), one to system + 1 | `extreme_count` 2, `outside_count` 3; `extreme_only` lists exactly the two; the +1 item is not extreme | As expected | PASS | harness clauses `BB4` (4 assertions); screen: `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:146` "shows the card with the count once the result is visible", `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:172` "marks only the extreme row with the badge Ekstrem"; shots `01-detail-summary.png`, `02-filter-extreme.png` |
| BB5 | AC44, AC45 | main | Finish with extreme items | WAITING_APPROVAL | As expected | PASS | harness clause `BB5`; tolerance edge and correction path: `apps/api/src/test/warehouse/stock-opname/extreme-status.service.test.ts:42` (AC44), `:59` (AC45) |
| BB6 | AC46 | main | Round 2 preview of the same CSV | −100 % and +200 % rows show system, difference, `is_extreme` true; +1 row `is_extreme` false; screen shows Sistem, Selisih, Ekstrem | As expected | PASS | harness clauses `BB6` (3 assertions); `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:351` "AC46 shows system quantity, difference, and the Ekstrem badge in round 2"; shot `06-preview-round2.png` |
| BB7 | AC47 | negative (AB11) | Approve without the field, with 0, with 1 (2 extreme items) | Each answers 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED`; status stays WAITING_APPROVAL | As expected | PASS | harness clauses `BB7` (4 assertions) |
| BB8 | AC47 | main | Approve with `extreme_confirmed_count` 2 | 200; POSTED | As expected | PASS | harness clauses `BB8` (2 assertions) |
| BB9 | AB12 | negative | PJ post while the opname holds extreme items | 409 `STOCK_OPNAME_STATUS_CONFLICT`; status unchanged | As expected | PASS | harness clauses `BB9` (2 assertions) |
| BB10 | AC49 | main (screen) | Open "Approve" with 2 extreme items | Alert and list of both items; checkbox unticked; Approve disabled until ticked | As expected | PASS | `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:81` "AC49 lists both items and keeps Approve disabled until the confirmation is ticked"; shots `03-approve-dialog.png`, `04-approve-ticked.png` |
| BB11 | AC48 | main | Opname with one +1 difference and no extreme item; approve without the field | WAITING_APPROVAL with `extreme_count` 0; approve answers 200 and posts | As expected | PASS | harness clauses `BB11` (2 assertions); screen: `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:127` "zero extreme items: the dialog stays unchanged and sends count 0" |
| BB12 | – | permission (screen) | PJ opens its own ITEM opname in WAITING_APPROVAL | Approve shown (BR60), no "Kembalikan" (BR18) | As expected | PASS | `apps/web/src/test/warehouse/stock-opname/detail.test.tsx:300` "renders item opname details and actions for the PJ approver" (asserts no Kembalikan at `:309`) |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR29 | `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts:132` (TS), `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts:156` (SQL) | system 0 and counted > 0; \|rounded %\| ≥ 100; uncounted; 99.95 % | `apps/api/src/test/warehouse/stock-opname/extreme.service.test.ts:59` "marks the five AC43 cases"; `apps/api/src/test/warehouse/stock-opname/extreme.service.test.ts:67` "an uncounted line is never extreme, and the rounded percent decides at the edge"; `apps/api/src/test/warehouse/stock-opname/extreme.service.test.ts:77` "the item list marks is_extreme, filters extreme_only in SQL, and the summary counts them" | PASS | |
| WB2 | BR10, BR28 | `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts:272`, `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts:307`, `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts:326` | hidden → null or absent | `apps/api/src/test/warehouse/stock-opname/extreme.service.test.ts:112` "round 1 hides the mark, the count, and ignores extreme_only and the sort"; `apps/api/src/test/warehouse/stock-opname/preview-review.test.ts:51` "lists line, SKU, name, and counted quantity, and no system field in the JSON"; `apps/api/src/test/warehouse/stock-opname/preview-review.test.ts:65` "the route leaks no system quantity, difference, or extreme mark (AB10)" | PASS | |
| WB3 | BR31 | `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts:326` | visible → system, difference, mark | `apps/api/src/test/warehouse/stock-opname/preview-review.test.ts:81` "adds the system quantity, the difference, and the extreme mark per valid row"; `apps/api/src/test/warehouse/stock-opname/preview-review.test.ts:93` "reads the lines and the items in one query each, with no query per row (D09)" | PASS | |
| WB4 | BR30 | `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts:194` | outside OR extreme → WAITING_APPROVAL; neither → COUNTED | `apps/api/src/test/warehouse/stock-opname/extreme-status.service.test.ts:42` "AC44: tolerance 100 %, system 50 counted 0 (-100 %, inside the tolerance) → finish answers WAITING_APPROVAL"; `apps/api/src/test/warehouse/stock-opname/extreme-status.service.test.ts:51` "finish with no outside and no extreme item stays COUNTED"; `apps/api/src/test/warehouse/stock-opname/extreme-status.service.test.ts:59` "AC45: COUNTED with every item inside the tolerance; a correction to an extreme count → WAITING_APPROVAL"; `apps/api/src/test/warehouse/stock-opname/extreme-status.service.test.ts:71` "a correction that removes the last extreme item and the last outside item moves WAITING_APPROVAL back to COUNTED" | PASS | |
| WB5 | BR30, AB12 | `apps/api/src/modules/application/warehouse/stock-opname/decision/decision.service.ts:120` | post with extreme > 0 → 409 | `apps/api/src/test/warehouse/stock-opname/extreme-approve.routes.test.ts:134` "AB12: the PJ posts a stale COUNTED opname that holds an extreme item → 409 STOCK_OPNAME_STATUS_CONFLICT, nothing posts"; `apps/api/src/test/warehouse/stock-opname/extreme-approve.routes.test.ts:146` "the PJ posts a COUNTED opname with no extreme item" | PASS | |
| WB6 | BR32, AB11 | `apps/api/src/modules/application/warehouse/stock-opname/decision/decision.service.ts:121` | confirmed ≠ server count → 422 | `apps/api/src/test/warehouse/stock-opname/extreme-approve.routes.test.ts:86` "AC47: confirmed count 2 of 2 extreme items posts"; `apps/api/src/test/warehouse/stock-opname/extreme-approve.routes.test.ts:96` "AC48: 0 extreme items, approve %s posts"; `apps/api/src/test/warehouse/stock-opname/extreme-approve.routes.test.ts:105` "a confirmed count of 1 on 0 extreme items answers 422 (the number must be equal)" | PASS | |
| WB7 | BR32, S11 | `apps/api/src/modules/application/warehouse/stock-opname/decision/decision.service.ts:46-47` | hash covers the count | `apps/api/src/test/warehouse/stock-opname/extreme-approve.routes.test.ts:114` "S11: a replay with the same key and count answers replayed; another count answers 409 IDEMPOTENCY_CONFLICT" | PASS | count 0 keeps the old hash shape |
| WB8 | BR32, D12 | `apps/api/src/modules/application/warehouse/stock-opname/decision/decision.service.ts:119` (after `lockOpname`) | correction first, approve with the old count | `apps/api/src/test/warehouse/stock-opname/extreme-approve.routes.test.ts:156` "the correction that makes an item extreme runs first; the approve with the old count then answers 422" | PASS | held-lock test |
| WB9 | BR28, BR31 | `apps/web/src/features/warehouse/stock-opname/components/detail/upload-preview-table.tsx:18` (round 2 columns when `system_qty` is present), `apps/web/src/features/warehouse/stock-opname/components/detail/upload-preview-table.tsx:24` (search by SKU or name) | round 1 vs round 2 columns, search | `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:315` "AC41 lists line, SKU, name, and counted quantity of every valid row in round 1, with no system columns"; `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:329` "AC42 search PB2E leaves one row, and Terapkan still saves both valid rows"; `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:342` "AC42 searches the name too, ignoring case, and shows an empty message when nothing matches"; `apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:351` "AC46 shows system quantity, difference, and the Ekstrem badge in round 2" | PASS | |
| WB10 | BR32 | `apps/web/src/features/warehouse/stock-opname/components/detail/approve-dialog.tsx:72` (`allLoaded`), `apps/web/src/features/warehouse/stock-opname/components/detail/approve-dialog.tsx:155` (checkbox), `apps/web/src/features/warehouse/stock-opname/components/detail/approve-dialog.tsx:163` (Approve) | all pages loaded, no error, total within the window | `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:81` "AC49 lists both items and keeps Approve disabled until the confirmation is ticked"; `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:100` "keeps the checkbox disabled and shows Muat lagi until every page is loaded"; `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:110` "keeps the checkbox disabled when the list failed to load, and offers no approve"; `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:117` "keeps the checkbox and Approve disabled when the extreme total is above the list window"; `apps/web/src/test/warehouse/stock-opname/extreme-review.test.tsx:127` "zero extreme items: the dialog stays unchanged and sends count 0" | PASS | |

## Baseline (O7, feature worktree)

| Check | Result |
|---|---|
| `bun run check:bun` | exit 0 |
| `bun run --cwd apps/api gate` | exit 0 |
| `bun run --cwd packages/shared gate` | exit 0 (3467 pass) |
| `bun run --cwd apps/web gate` | exit 0 |
| `bun run --cwd apps/web test:ui` | exit 0 |
| `bun scripts/check-parity.ts --strict` | exit 0 |
| `bun run --cwd apps/api test:serial src/test/warehouse/` | first run 2294 pass, 1 fail (Q4); after the fix 2295 pass, 0 fail |
| `bun run --cwd apps/api test:serial` (full API suite) | run 1 (be worktree, worker): stopped at the 30 min limit, 3 fails in `src/test/qc/incoming/incoming.count-lines.test.ts` from an FK error in `src/test/forecast/rm/fixtures/item-planning.fixture.ts:339` cleanup; that file passes alone (26 pass). Run 2 (feature worktree, `155174e44a`): 14664 pass, 2 fail, both timing tests of `src/test/production/recipe/recipe.report.test.ts` (AB7 stale statistics, ~7.5 s) at host load ~7 from other sessions; that file passes alone (23 pass, 0 fail). The qc file passed in run 2. The branch changes no file under qc, forecast, or production. Recorded as environment flakes (Q5); CI runs the full suite on the PR |
| `bun run check:security` | exit 0, security-quality PASS (44 changed files) |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-28-so-upload-review-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-28-so-upload-review-fe-security.md` | 0 (finding 1 low fixed in `883b3542f8`) | PASS |

CODE review (another model family): `codex:gpt-6-luna`, round 1, verdict APPROVED (c4 F1 rejected with evidence), record
`docs/reviews/2026-12-28-so-upload-review-code-branch-r1.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB6 | At a viewport near 736 px the round 2 preview table needs a horizontal scroll to show Sistem, Selisih, and Ekstrem | FE | accepted (table scrolls; desktop width shows all columns) |
| Q2 | low | BB1 | The rejected rows table header still reads "Kode" for an ITEM opname; ui.md names it "SKU". The label predates this change (`origin/staging`) | FE | accepted, not in scope |
| Q3 | low | CODE r1 | `plan/plan.service.ts:194` lacks a space after `=` | BE | accepted (formatting only) |
| Q5 | low | O7 baseline | Full serial suite: order and load dependent fails in `qc/incoming/incoming.count-lines.test.ts` (run 1 only) and `production/recipe/recipe.report.test.ts` (run 2 only). Each passes alone; the branch touches neither area | – | accepted as pre-existing environment flakes; CI on the PR is the clean run |
| Q4 | medium | O7 baseline | `apps/api/src/test/warehouse/transfer/transfer.item-freeze-hold.test.ts` (AC117 BR61 held transfer) failed with 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED`: the shared fixture `postStartedItemOpname` (`apps/api/src/test/warehouse/stock-opname/fixtures.ts:239`) approved without `extreme_confirmed_count`. Test-only defect; production behavior is the intended BR32 | BE | fixed in `17f8564553` (fixture sends the finish summary `extreme_count`), merged `155174e44a`; rerun 16 pass, 0 fail |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA position), 2026-12-28, after the QA final review round.
