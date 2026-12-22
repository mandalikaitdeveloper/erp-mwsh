# QA: back-merge-qc-incoming-special-test

Date: 2026-12-22 · Branch: `feature/qc-back-merge-incoming-special` · Plan: [2026-12-22-back-merge-qc-incoming-special-test](../plans/2026-12-22-back-merge-qc-incoming-special-test.md)
Modules: [qc/incoming-item](../modules/qc/incoming-item/README.md), [qc/receive-quantity-difference](../modules/qc/receive-quantity-difference/README.md), [qc/special-test](../modules/qc/special-test/README.md), [qc/final-decision](../modules/qc/final-decision/README.md)
Head commit: `900b1ea3b` (code) · Base: `50e233fcc` · Main merge target: `63743280d` · Team mode: team · QA holder: Mikael Aditya N
Result: PASS (16 BB and 7 WB PASS; 0 open findings) · Sign-off: Mikael Aditya N (QA), 2026-12-22

Scope: the plan `## Discovery`, black box AC1–AC10 and AB1–AB3, white box BR1–BR7 (`docs/qa/README.md`). The BR, AC, and AB rows live in
the plan. The module folders carry the main rows of #1027 and #1037, which this branch keeps (BR1).

## Environment

- API tests: `bun test` against the test database `flamboyan_qcbm_test` (name contains `_test`) and the test Redis. Never the production
  database or the dev database `flamboyan_qcbm`.
- Live browser QA: API on port 3110 against the disposable database `flamboyan_qcbm_qa_test` with `REDIS_DB=14` (Redis 6383); web on port
  3121 (Vite dev, the repo config with the proxy target 3110, `VITE_API_URL` empty). The seed harness ran `resetDatabase()` and the
  test fixtures of the QC suites (scenario A: an Incoming with four items and SJ-QA-0001; scenario C: a COUNT plan with a Default Uji Khusus).
  Harness and screenshots: `.design-board/qa/back-merge-qc-incoming-special/` (gitignored). No file upload: the dev `.env` has real S3 keys.
- Accounts: route tests build a token with an exact key set (401 without a token, 403 without the key). The live run used the local
  test superadmin with a local QA password. No password, token, or cookie is in this report.
- Browser: Orca browser at 1440 × 900, driven by a Haiku subagent; the QA holder checked the screenshots.

Legend of the evidence paths: `api/` = `apps/api/src/test/`, `web/` = `apps/web/src/test/`, `shots/` =
`.design-board/qa/back-merge-qc-incoming-special/shots/`. "→" separates a test file and its test title.

## Test runs

| Exit | Command (from the repo root) | Commit | Result |
|---|---|---|---|
| 0 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | `e2f5f76b6` | conventions, arch, typecheck green (1 old R007 warning) |
| 0 | `bun run --cwd packages/shared gate` | `e2f5f76b6` | green |
| 0 | `bun run --cwd apps/api test` (4 parallel workers) | `e2f5f76b6` | 12960 pass, 0 fail, 825 files |
| 1 | `bun run --cwd apps/api test:migration` | `e2f5f76b6` | 1248 pass, 3 fail (`afterAll` 5 s timeout, fixed in `900b1ea3b`) |
| 0 | `bun run --cwd apps/api test:migration` | `900b1ea3b` | 1248 pass, 0 fail |
| 0 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | `900b1ea3b` | 0 errors (a run without the memory flag aborted with SIGABRT, L067) |
| 0 | `bun scripts/check-parity.ts --strict` | `e2f5f76b6` | 0 error, 0 warn |
| 0 | `bun run check:security -- --base 50e233fcc --head HEAD` | `e2f5f76b6` | PASS (394 changed files, 2 security scopes) |
| 0 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | `e2f5f76b6` | 6785 logic tests pass, 600 files |
| 0 | `bun run --cwd apps/web test:ui` | `e2f5f76b6` | 5905 pass, 447 files |
| 0 | `bun run --cwd apps/web build` | `e2f5f76b6` | built |
| 0 | `check-commit-msg`, `check:plan-gate`, `check:golden`, `check:positions`, `check-protected-branch`, `check:workflow` | `e2f5f76b6` | ok (one advisory 73-char subject warning) |
| 0 | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | `900b1ea3b` | ok (637 lessons, 76 active) |
| 1 | AC58 `rg` of `docs/modules/item/release/README.md:368` | `900b1ea3b` | no match (positive control: 98 files on `63743280d`) |
| 0 | `CREATE DATABASE flamboyan_qcbm_empty_test`; `bunx prisma migrate deploy` and `migrate status` with its URL (from `apps/api`); `DROP DATABASE` | `900b1ea3b` | 234 migrations applied, the last 5 are `20261222090000`–`090400`; "Database schema is up to date!" |
| 0 | ledger rows T0 and T2: `migrate deploy` on `flamboyan_qcbm` at `50e233fcc` | `5dc31e364` | applied exactly the 5 renamed folders, in order, after `20261221150100_item_s12f_english_names` |
| 0 | `cmp` of the 5 renamed migration SQL files with `git show 63743280d:<old>/migration.sql` | `900b1ea3b` | 5 equal |

The commit `900b1ea3b` changes only the `afterAll` timeout of 3 migration tests and adds 2 lessons, so the runs on `e2f5f76b6` hold
for every other file (`POLICY.md` → Manual merge rule, item 3; CODE delta review APPROVED).

## Black box

A route or service test counts as API black-box evidence, a Vitest component test as UI evidence. The live rows add the real screens.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Run the ported main tests of `qc/incoming`, `qc/sampling-standard`, `qc/issue`, and `me/notification` | Each passes with its main assertion; only item fixtures (BR3) and names (BR4) differ | The whole API suite passes, these files included | PASS | Full API suite on `e2f5f76b6`: 12960 pass, 0 fail |
| BB2 | AC2 | main | A lot of an item with 1.000 HOLD in Gudang QC; a check saves a destructive special test that destroys 13 units | 987 HOLD in the item ledger; one item movement of −13; no new legacy stock movement | As expected | PASS | The test uses 1.000 HOLD and 13 destroyed units: 13 is the special-test sample of a 1.000 lot (Uji Khusus AQL 1,0), so the AC numbers 10 and 3 cannot form a plan; the rule is the same (HOLD − destroyed, one item movement, no legacy row). `api/qc/internal/goods-issue.special-test.test.ts` → "AC2: a check that destroys 13 units of a lot with 1.000 HOLD leaves 987 HOLD in item_stock_balances, one item movement of -13, and no legacy stock movement row" |
| BB3 | AC3 | negative | The same lot with 2 HOLD left; the check destroys 13 units | Refused; no lot, issue, or item stock row changes | As expected | PASS | same file → "AC3, AB3: with 2 HOLD left in the item ledger, the check that destroys 13 units is refused; no lot, decision, issue, or stock row changes"; same file → "the check waits for another HOLD posting of the item, then sees its HOLD: 20 - 10 leaves 10, so 13 destroyed units are refused" (held lock) |
| BB4 | AC4 | main | An Incoming with four items; open the QC Incoming list | The row shows the first three item names; the popover shows all four | Live: the row SJ-QA-0001 shows three names and "+1 lainnya"; the popover "Semua item · QCI-202612-00001" lists four | PASS | `shots/01-row.png`, `shots/01-popover.png`; `web/qc/incoming/incoming-list-table.test.tsx` → "AC3: three items show all three names after Supplier by default, in order, without a click", "AC7: +5 lainnya opens all eight names in order outside the row, which keeps its three names"; `api/qc/incoming/incoming.service.test.ts` → "AC2, N5: a renamed item …" |
| BB5 | AC5 | main | Run the arch test `frozen-legacy-tables` | No new reader of a frozen table | 6 pass after T9 | PASS | `api/arch/frozen-legacy-tables.arch.test.ts` in the full suite and in `check:arch` (API gate) |
| BB6 | AC6 | main | Run the AC58 `rg` | No file | No match; the positive control finds 98 files on `63743280d` | PASS | Test runs row "AC58 `rg`" |
| BB7 | AC7 | main | Receive with a quantity difference, with `delivery_note_number`, `delivery_note_date`, and an `sj_files` part | 201 and one `QC_RECEIVE_DIFFERENCE` notification per recipient | As expected | PASS | `api/qc/incoming/incoming.routes.test.ts:494` asserts 201 on the first send and `:499` one receipt, one stock posting, and one `QC_RECEIVE_DIFFERENCE` row; `sendReceive` sends `delivery_note_number`, `delivery_note_date`, and an `sj_files` part by default (`incoming.routes.fixture.ts:31-38`). Test → "AC12, AB1, N10: a serial replay answers 201 then 200 with the same receipt and replayed; two parallel requests give one effect"; `api/qc/incoming/incoming.receive-notification.test.ts` → "AC6: item A 125 (confirmed) and item B 50 give R1 one row on the receipt; AC9: …"; `api/qc/incoming/incoming.receive-item.test.ts` → "BR15: the delivery note data and the file kinds keep the delivery note names" |
| BB8 | AC7 | live | Terima Fisik on SJ-QA-0001 with 90/100, 50/50, 33/30, 20/20; reason "Lebih kirim supplier" for 33 | Shortage and excess shown per item; the excess needs a reason; 33/30 is exactly 110%, so no confirmation (the rule is "above 110%", `receive-quantity-difference/README.md:13`); the receipt saves | "Kurang 10 PIQC-KG dari jumlah dikirim", "Lebih 3 PIQC-KG dari jumlah dikirim", field "ALASAN KELEBIHAN TERIMA*"; saved as RCV-202612-000002 with 50, 90, 33, 20 | PASS | `shots/02-form-diff.png`, `shots/02-form-reason.png`, `shots/02-after-save.png`. The bell of the actor stays empty ("Belum ada notifikasi.", `shots/03-bell.png`): the actor never receives (`quantity-difference-notification.shared.ts:16`), and no other QA account holds the keys |
| BB9 | AC8 | main | Empty `_test` database: `migrate deploy`; compare the 5 renamed files with main; a database at `50e233fcc`: `migrate deploy` | All migrations apply; the 5 files are byte-equal; on the staging base exactly these 5 apply in order | 234 applied on the empty database, schema up to date; 5 files equal; the staging-base database applied exactly the 5 | PASS | Test runs rows "`CREATE DATABASE flamboyan_qcbm_empty_test`", "ledger rows T0 and T2", and "`cmp`" |
| BB10 | AC9 | main | Run `lessons.ts check` | Passes; no lesson id twice | ok (637 lessons) | PASS | Test runs row "lessons" |
| BB11 | AC10 | main | Run the full API suite, `test:ui`, and `test:migration` | Each passes, the S12f history tests included | API 12960 pass; `test:ui` 5905 pass; `test:migration` 1248 pass on `900b1ea3b` | PASS | Test runs rows; the `test:migration` hook timeout is fixed in `900b1ea3b` (L637) |
| BB12 | AC4, special test | live | Open Cek Kualitas on `qcsp-in-qa-special` (1.000 PCS, COUNT plan) and tick "Ada uji khusus" | The card shows the Default Uji Khusus with 13 PCS, Ac 0, Re 1; nothing saved | "Uji Khusus AQL 1,0 (Default Uji Khusus)", "Diperiksa 13 PCS", "Issue 0 PCS (Ac 0)", "Issue 1 PCS atau lebih (Re 1)"; closed with Batal | PASS | `shots/04-cek-kualitas-open.png`, `shots/04-special-test-card.png`, `shots/04-after-batal.png`; `web/qc/incoming/incoming-special-test.test.tsx` → "AC2 the tick shows Uji Khusus 1 with Uji Khusus AQL 1,0, 13 Pcs, Diterima 0, Ditahan 1 or more" |
| BB13 | special test | live | Open Standar Sampling | The special version carries the Default Uji Khusus mark | "Uji Khusus AQL 1,0" with "TERBIT DEFAULT UJI KHUSUS"; "Umum AQL 4,0" with "TERBIT DEFAULT" | PASS | `shots/05-sampling-standard.png`, `shots/07-sampling-reload.png` |
| BB14 | AB1 | abuse | An account with `purchase:tracking:read` but without the PO category read key | No `QC_RECEIVE_DIFFERENCE` row listed or counted; mark-read answers 404 | As expected | PASS | `api/me/notification/notification.routes.test.ts` → "AB4: without the category read key the row is not listed, not counted, 404 on mark read, and stays unread" |
| BB15 | AB2 | abuse | Replay the same receive (same idempotency key), serially and in parallel | One receipt, one stock posting, one row per recipient | As expected | PASS | `api/qc/incoming/incoming.receive-notification.test.ts` → "AC12, AB1 (service): a serial replay and two parallel identical requests give one receipt, one stock posting, and one row per recipient"; BB7 route test |
| BB16 | AB3 | abuse | Save destructive units above the lot HOLD | Refused before any write | As expected | PASS | BB3 tests |

## White box

Locations are at `900b1ea3b`.

| ID | BR | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | the merge commit `a1ff0ebb2`; `docs/plans/…` → Design → Conflict resolution per layer | Main's behavior, contract, screens, and migration SQL kept; staging adapts only BR2–BR4 | Full API suite, web gate, `test:ui`; CODE review APPROVED per slice against main (S5a per-file diffs against `63743280d`) | PASS | Reviews `…-code-r1.md`, `…-code-final.md`, `…-code-delta.md` |
| WB2 | BR2 | `apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:226-231` (`postQcLotStock`, the item ledger adapter), `:3` (`lockItemStockWarehouse`) | The destroyed units post on the item ledger, one posting group per document | BB2, BB3; `api/qc/incoming/incoming.special-test-issue.test.ts`, `incoming.special-test-followup.test.ts`, `incoming.routes.test.ts` (no legacy row, read through `fixtures/legacy-rows.ts`) | PASS | L635 |
| WB3 | BR3 | `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:69` (`qcItemLineSelect`) | Reads name items, never `raw_materials` | BB4, BB5 | PASS | — |
| WB4 | BR4 | `packages/shared/src/qc/incoming/incoming.schema.ts:98`, `:295` (`delivery_note_number`), `:480` (`matches_delivery_note`) | The BR4 names in the contract; the stored-result reader keeps the old keys for replay (S11) | BB6, BB7 | PASS | — |
| WB5 | BR5 | `apps/api/prisma/migrations/20261222090000_qc_receive_notification_type` … `20261222090400_qc_special_test` | SQL byte-equal; order after the S12f migrations | BB9; `api/migration/notifications.migration.test.ts`, `qc-internal-batch.migration.test.ts`, `qc-special-test.migration.test.ts` | PASS | — |
| WB6 | BR6 | `docs/lessons/L624`–`L633`, `docs/lessons/README.md` | Main lessons renumbered; citations follow | BB10 | PASS | L636, L637 are this branch's own lessons |
| WB7 | BR7 | `apps/api/src/test/fixtures/legacy-rows.ts`; S12f history tests; the #1036 serial isolation in `api/setup.ts` | Staging-only behavior stays | Full API suite and `test:migration` (S12f replay tests included) | PASS | — |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | [be-security](../reviews/2026-12-22-back-merge-qc-incoming-special-test-be-security.md) | 0 (main's BE-SEC-01 and BE-SEC-02 carry over closed) | PASS (`Status: PASS`) |
| fe | [fe-security](../reviews/2026-12-22-back-merge-qc-incoming-special-test-fe-security.md) | 0 (no finding) | PASS (`Status: PASS`) |

`check:security` on the merge base `50e233fcc`: PASS (394 changed files, 2 security scopes).

CODE review (another model family): `codex:gpt-6-luna`, effort medium, parallel slices.

- [r1](../reviews/2026-12-22-back-merge-qc-incoming-special-test-code-r1.md): S6-F2 fixed in `0b205633c`; S2-F1, S3-F1, S6-F1 rejected with evidence.
- [rounds 2 to 5](../reviews/2026-12-22-back-merge-qc-incoming-special-test-code-final.md): every slice APPROVED on `0b205633c`.
- [delta](../reviews/2026-12-22-back-merge-qc-incoming-special-test-code-delta.md): APPROVED on `900b1ea3b` (replay hook timeout, L636, L637).

## Findings

None open. The two items below are not product findings; each has its fix and its lesson.

### Environment notes

- Status fixed (QA setup). The first live run could not log in: the web app called `localhost:3000` (another project's API). The QA web server now runs with
  `VITE_API_URL` empty, so the browser uses the `/api` proxy.
- Status fixed (QA harness). A full page load of an Incoming or PO detail showed "Gagal memuat Incoming." or a spinner, and `GET /api/app/me` answered 401 (`shots/06-*`).
  Cause: `resetDatabase()` creates no `users` profile row, and `getProfile` answers 401 without it (`me.service.ts:101`). The branch does
  not change the session or profile code. After the QA harness added the row, all three full reloads loaded (`shots/07-*`). Lesson L636.
- Status fixed (`900b1ea3b`). `test:migration` timed out in `afterAll` of the 3 QC replay tests twice, right after the parallel API suite. Each file passed alone.
  Fixed in `900b1ea3b` (120 s, as their `beforeAll`). Lesson L637.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

Black box: 16 rows (BB1–BB16), 16 PASS. Every AC from AC1 to AC10 and every AB from AB1 to AB3 has a row. White box: 7 rows (WB1–WB7),
7 PASS; every BR from BR1 to BR7 has a row.

Self-review QA (T18, `docs/qa/README.md` → Findings and result): every AC and AB has a BB row, every BR a WB row, every note a status.
QA final review: r1 REVISE (F1, F2, F4, F5 fixed; F3 rejected with evidence) and r2 APPROVED
([qa-final](../reviews/2026-12-22-back-merge-qc-incoming-special-test-qa-final.md)).

QA sign-off (T19): Mikael Aditya N (QA), 2026-12-22, in the end stop of this session.
