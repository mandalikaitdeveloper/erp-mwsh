# QA: item slice S3b-2 — RM Recommendation on items (RM_ENGINE mode)

Date: 2026-12-10 · Branch: `feature/item-s3b2-rm-engine` · Plan: [2026-12-10-item-s3b2-rm-engine](../plans/2026-12-10-item-s3b2-rm-engine.md)
Modules: [forecast rm-items](../modules/forecast/rm-items/README.md)
Head commit: `218aafe93` · Team mode: team · QA holder: Mikael (mikaeladityan.99@gmail.com)
Result: PASS · Sign-off: Mikael (QA, through the O7b QA session), 2026-12-10

Head commit is the last code commit (merge of the `be` track Q3 fixes `62e448d39` and `89ff8f729`). The first live QA ran on `93539aa70` (code `f0983b1b8`).
`f0983b1b8..218aafe93` changes one production file, `internal/rm-forecast.run.shared.ts` (`resolveEmptyBatchOutcome` message), its test, and `ui.md` (Q1).
The QA rerun at `218aafe93` repeated the run cases (BB14, BB16, BB18, BB19) and checked Q3 (BB21, BB22); see "Rerun at `218aafe93`" below.
The first-run delta `f0983b1b8..93539aa70` changes only docs, review records, and the Postman collection text (no path under `apps/*/src/` or `packages/`).
The web code at the head equals the `fe` track commit `a13b8f352` (`git diff a13b8f352..HEAD -- apps/web` is empty).
Scope: S3b-2 = black box AC27–AC33, white box BR22–BR27 (README → QA scope). AC1–AC26 (with AC17b, AC26b) and BR1–BR21
are S3b-1 and are out of scope here ([S3b-1 report](2026-12-09-item-s3b1-rm-recommendation.md)).

## Environment

- API: `http://localhost:3310` (this worktree, `bun src/server.ts`, `CORS_ORIGINS=http://localhost:3314`) and the BullMQ worker process (`bun src/worker.ts`) · Web: `http://localhost:3314` (`vite dev --strictPort`, `VITE_API_URL` and `API_URL` = `http://localhost:3310`, L053, L205) · Database: `flamboyan_s3b2_contract` (the job's contract dev database; never production)
- Redis: 6382 DB 0 (job instance, no persistence)
- Data: `SEED_TARGET_DB=flamboyan_s3b2_contract bun run --cwd apps/api seed`, then a scratch seed from the test fixture `item-planning.fixture.ts` (`seed-qa.ts`, prefix `QA3B2-`, refuses any other database).
- Accounts per role: developer → `mikaeladityan.99@gmail.com`; a role without `forecast:rm:run` → `staff-purchasing@flamboyan.local` (both seeded).
- Tools: Orca embedded browser in a split pane, driven by a Haiku subagent; screenshots reviewed by the QA session. `curl` against the API, `psql` for the stored rows. Automated suites from the O7 baseline at `b32925344` (api 12225 pass / 0 fail, web `test:ui` 4977 pass, web logic 6276 pass; `/tmp/item-s3b2-rm-engine/baseline/summary.txt`, every step exit 0).
- Evidence (gitignored): `.design-board/qa/item-s3b2-rm-engine/` (`screens.md`, `api-checks.txt`, `api-checks-2.txt`, `api-checks.sh`, `api-checks-2.sh`, `seed-qa.ts`, `S*.png`); the same files under `/tmp/item-s3b2-rm-engine/qa/`.

Seed (run period 12/2026, settings `fg_forecast_active` = false, `safety_window_months` 4): RM `QA3B2-R1` (lead time 2, GOOD stock 30), RM `QA3B2-R9` (no issuance), RM `QA3B2-O1` (`is_others`), FG `QA3B2-A` (no flag; recipe R1 2, C 1), FG `QA3B2-C` ("Rencanakan Pembelian", lead time 3).
Item issuance for 2026-10 and 2026-11: R1 40 (channel 1) + 10 (channel 2), A 20, C 15, O1 7. Expected usage per month: R1 = 40 + 10 + 20 × 2 = 90; C = 15 + 20 × 1 = 35.

## Black box

API cases by the QA session (`api-checks.txt`, `api-checks-2.txt`), screen cases by the Haiku subagent (`screens.md`, L325); the QA session read every screenshot below.
An AC without a live seed path (an old RM row needs the legacy `raw_materials` data) is proven by its automated test.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC27 | main | Global run in RM_ENGINE for 12/2026, horizon 4; read the stored rows | R1 rows hold 90 per month (usage 2026-11 = 40 + 10 + 20 × 2) | `rm_forecasts` R1 2026-12…2027-03 base 90, final 90; screen "Okt 2026 90, Nov 2026 90" in the usage history | PASS | `api-checks.txt` "rows written"; `S1-master.png`, `screens.md` S1; `rm-usage.item.test.ts:42` "AC27: an RM item usage is …"; `rm-forecast.run.shared.test.ts:709` "AC27: an RM item run forecasts …" |
| BB2 | AC28 | main | Same run; flagged FG C | C usage = own 15 + component 20 = 35 | C rows 35 per month; chip "FG" | PASS | `api-checks.txt`; `screens.md` S1; `rm-usage.item.test.ts:57` "AC28: a flagged FG item usage is …"; `rm-forecast.run.shared.test.ts:737` "AC28: …" |
| BB3 | AC28 | negative | FG A without the flag, targeted run | 404, no row for A | 404 `NOT_FOUND`; A has no row | PASS | `api-checks.txt` "404"; `rm-forecast.run.route.test.ts:100`; `rm-forecast.run.shared.test.ts:798` "BR22: an FG item without the flag, …" |
| BB4 | AC29 | main | PATCH `/forecast/rm/safety-percentage` R1 10, then 12 | one parameter row with R1 `item_id`; second save updates it | rows 0 → 1 (10.00) → 1 (12.00) | PASS | `api-checks-2.txt` "AC29"; `rm-forecast.routes.test.ts:460`; `rm-forecast.mutation.shared.test.ts:249` |
| BB5 | AC29 | negative | Second save body adds `z_value: 9` (BR25) | safety % saved, `z_value` unchanged | `z_value` 1.65 before and after | PASS | `api-checks-2.txt`; `rm-forecast.routes.test.ts:472`; `rm-forecast.mutation.shared.test.ts:267` |
| BB6 | AC30 | main | Global run; Others RM item O1 with issuance 7 | no computed row; not listed as skipped | O1 has no `rm_forecasts` row; `skipped_items` = `["QA3B2-R9"]` only; screen row O1 shows 0 and no Run icon | PASS | `api-checks.txt`; `S1-master.png`; `rm-forecast.run.shared.test.ts:753` "AC30, BR26: …" |
| BB7 | AC30 | negative | Targeted run of O1 | 404 | 404 `NOT_FOUND` | PASS | `api-checks.txt` "404"; `rm-forecast.run.route.test.ts:100` |
| BB8 | AC31 | main | Set R1 2027-01 FINALIZED with final 77; targeted run of R1 | 2027-01 stays 77 FINALIZED; other months rewritten | 202, completed, 3 records; 2027-01 = 77 FINALIZED, other months 90 DRAFT; detail and screen show "Jan 2027 77" | PASS | `api-checks-2.txt` "AC31"; `screens.md` S1; `rm-forecast.run.shared.test.ts:771` "AC31, BR27: …" |
| BB9 | AC31 | boundary | Screen global run, default horizon 12, with the FINALIZED month | 2 items × 12 months − 1 FINALIZED = 23 records | "Forecast RM berhasil disimpan: 23 record." | PASS | `S3b-run-result.png`, `screens.md` S3 |
| BB10 | AC32 | main | GET `/forecast/rm` and the screen in RM_ENGINE | item rows only, SKU first, chip, month values, Safety; no mode Alert | API rows R1, C, O1, R9 (total 4); screen headers `SKU, NAMA, …`; R1 Safety 45, C 18 (17.5 rounded); Alert text absent; "Run Forecast" visible | PASS | `api-checks.txt` "AC32"; `S1-master.png`; `item-identity.test.tsx:142`, `:152` |
| BB11 | AC32 | main | Old RM X row and item R1 row for 2027-01 | only R1 shows; total counts only R1 | test green (no legacy RM data in the QA DB) | PASS | `rm-forecast.read.shared.test.ts:313` "AC32: an old RM X row and an item R1 row …"; `item-identity.test.tsx:152` |
| BB12 | AC32 | main | Sementara `/forecast/rm-tmp` (API `temporary_view=true` and screen) | same rows and values as Master; no Alert; no Finalize | same four rows and values; Alert absent; no Finalize button | PASS | `api-checks.txt` "Sementara"; `S2-rmtmp.png`, `screens.md` S2; `item-identity.test.tsx:196`; `rm-forecast.read.shared.test.ts:395` |
| BB13 | AC32 | main | GET detail of R1 in RM_ENGINE; of an unknown UUID | 200 with the item row; 404 | 200, months 90, 77, 90, 90; 404 `NOT_FOUND` | PASS | `api-checks-2.txt`; `rm-forecast.read.shared.test.ts:405` |
| BB14 | AC33 | main | PUT settings `fg_forecast_active` = true; POST `/forecast/rm/run` | 409 `RM_RUN_FG_FORECAST_ACTIVE`; no job | 409, code `RM_RUN_FG_FORECAST_ACTIVE`, message "Run RM hanya untuk mode RM Issuance. Forecast FG sedang aktif."; queue keys 8 before and after; settings set inactive again (200) | PASS | `api-checks.txt` "AC33"; `rm-forecast.run.route.test.ts:111` "AC33: 409 …, no lock and no job" |
| BB15 | AC33 | negative | FG Forecast turns active while a job waits, or after chunk 1 | the worker writes nothing more | tests green | PASS | `rm-forecast.run.service.test.ts:124`, `:146` (N4); `rm-forecast.run.shared.test.ts:478` (S22, D14) |
| BB16 | AC33 | permission | POST `/forecast/rm/run` without a token; as `staff-purchasing` | 401; 403 | 401 `UNAUTHORIZED`; 403 "Permission required: forecast:rm:run" | PASS | `api-checks.txt`, `api-checks-2.txt`; `rm-forecast.run.route.test.ts:63`, `:68` |
| BB17 | AC33 | negative | Targeted run with an unknown UUID; with `item_id` "abc" | 404; 422 | 404 `NOT_FOUND`; 422 | PASS | `api-checks.txt`; `rm-forecast.run.route.test.ts:75`, `:82`, `:90` (Trash) |
| BB18 | BR22 | main | Global run in RM_ENGINE (API) | 202; completed; rows keyed by item only | 202 with a job id; `completed`, 2 processed, 8 records, `skipped_items` `["QA3B2-R9"]`; `rm_forecasts` 8 item / 0 rm, `rm_safety_stocks` 8 / 0, decisions 2 / 0 | PASS | `api-checks.txt` "BR22"; `rm-forecast.run.route.test.ts:128`; `rm-forecast.run.service.test.ts:66` |
| BB19 | BR22 | main | Screen: Run Forecast → "Run Forecast RM" (global) | message, "N RM diproses, M dilewati", skipped SKU list, stays open until "Tutup" | "Forecast RM berhasil disimpan: 23 record.", "2 RM diproses, 1 dilewati", list `QA3B2-R9`, "Tutup"; open after 3 s; closed after "Tutup" | PASS | `S3a-run-dialog.png`, `S3b-run-result.png`, `S3c-after-close.png`, `screens.md` S3; `run-dialog.test.tsx:97` |
| BB21 | – (Q3) | negative | Rerun at `218aafe93`: global run 03/2027 (anchor 02/2027 has no issuance), every item skipped | message names the real cause; no "0 RM" part; counts right | `completed`: "Tidak ada pemakaian RM dari BOM atau RM issuance (anchor 2/2027) — 3 RM dilewati, tidak ada yang diproses.", `skipped_rm_count` 3, `skipped_items` C, R1, R9 | PASS | `rerun/api-rerun.txt` "Q3 live path"; `rm-forecast.run.shared.test.ts:524` |
| BB22 | – (Q3) | negative | Every eligible row corrupt (no live seed path: needs an invalid byte sequence) | only real causes, no "0 RM"; unreadable SKUs counted | tests green | PASS | `rm-forecast.run.shared.test.ts:591` "bulk run: names only the unreadable SKU count when every eligible row is corrupt and no SKU is readable", `:606` "… as unreadable data, not as a ratio or usage cause", `:621` "lists each real cause when a ratio skip and an unreadable SKU come together", `:636` (targeted), `:534` "names no skip count when no candidate exists and nothing was skipped" |
| BB20 | – | state | Browser console after login and the three steps | no error | 9 entries, 0 errors | PASS | `screens.md` S4 |

`screens.md` S3 marks the clause "List 'Item yang dilewati'" FAIL. The list has the accessible name "Item yang dilewati" (`run-dialog.tsx:169`, `aria-label`) and no visible caption.
The live script expected a visible label, which `ui.md:25-26` does not clearly ask for. The SKU list itself shows; see Q1.
`screens.md` S1 also lists "R1 status is FINALIZED: NOT VERIFIED". That clause was not in the QA spec; the subagent added it. BB8 proves the FINALIZED row by the stored status.
### Rerun at `218aafe93`

API, worker, and web restarted on `218aafe93` (same environment, dev DB `flamboyan_s3b2_contract`). Evidence: `.design-board/qa/item-s3b2-rm-engine/rerun/` (`api-rerun.sh`, `api-rerun.txt`, `screens.md`, `R1-run-result.png`, `R2-after-close.png`).
- BB16: POST `/forecast/rm/run` without a token → 401. PASS.
- BB14 (AC33): FG Forecast active → 409 `RM_RUN_FG_FORECAST_ACTIVE`, queue keys 13 before and after; settings set inactive again (200). PASS.
- BB18 (BR22): global run 12/2026, horizon 4 → 202, `completed`, 2 processed, 7 records (8 − the FINALIZED R1 2027-01), `skipped_rm_count` 1, `skipped_items` `["QA3B2-R9"]`; `rm_forecasts` 24 item rows, 0 rm rows. The QA script cleared the item model decisions of the dev DB before this run (QA rows only). PASS.
- BB19 (screen): default dialog (12 months) → "Forecast RM berhasil disimpan: 23 record.", "2 RM diproses, 1 dilewati", list `QA3B2-R9` with the accessible name "Item yang dilewati", "Tutup"; open after 3 s, closed after "Tutup"; Alert text absent; console 0 errors. PASS (`R1-run-result.png`, reviewed by the QA session).
- BB21, BB22 (Q3): table above.
- Note (not a finding): a targeted run of R9 (no anchor issuance) is enqueued (202) and ends `failed` with the generic status text "Forecast RM run gagal. Periksa log worker untuk detail.". The worker log names the cause ("Tidak ada pemakaian RM dari BOM atau RM issuance (anchor 11/2026)"). The generic text is the `main` behavior (`fc032c5c9^:…/run/run.service.ts:29`) and the CODE branch r1 F1 record.

States (L192): the loading and empty states of `/forecast/rm` are unchanged by S3b-2 (the diff removes only the Alert). The run dialog failed state is covered by `run-dialog.test.tsx:116`.
Screens are captured in a narrow split pane (mobile layout); table facts come from the DOM read in `screens.md`, not only the pixels.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR22 | `forecast/rm/run/run.service.ts:63` (mode gate before the lock and the enqueue); `internal/rm-forecast.run.shared.ts:56` `assertRmRunModeInactive` | FG Forecast active → 409, nothing enqueued; inactive → 202 | `rm-forecast.run.route.test.ts:111` (AC33), `:128` (202, lock, activity log) | PASS | message and code in one constant (`:48-49`) |
| WB2 | BR22 | `run/queue/run.worker.ts:23`; `internal/rm-forecast.run.shared.ts:617` (re-check first in `processRmRunChunk`), `:869` (engine entry) | mode flips after enqueue or between chunks | `rm-forecast.run.service.test.ts:124`, `:146` (N4); `rm-forecast.run.shared.test.ts:478` | PASS | security F1 fix `0ce262020` |
| WB3 | BR22 | `internal/rm-forecast.run.shared.ts:354` `findEligibleItemsForRun` (`is_others: false` on the planned-item scope); `:629` chunk re-check (Trash, Others, unflagged FG); `:432` `buildRmRunSuccessMessage` | RM item or flagged FG, not Trash, not Others; skipped SKUs only, unreadable SKU counted | `rm-forecast.run.shared.test.ts:348`, `:726`, `:274`, `:328`; `rm-forecast.run.route.test.ts:90`, `:100` | PASS | CODE be r1 s1-F1 and r2 F1 fixes (`cdf0b32bd`, `87173a0f4`) |
| WB4 | BR22 | `internal/rm-forecast.read.shared.ts:236` (`engine = !fgForecastActive`), `:69`, `:213` usage reads | RM_ENGINE list and detail read item rows; Sementara the same | `rm-forecast.read.shared.test.ts:313` (AC32), `:330`, `:395`, `:405` | PASS | S3b-1 empty list and 404 removed |
| WB5 | BR23 | `internal/rm-usage.shared.ts:78` `loadItemUsageMap`; `internal/rm-forecast.issuance.shared.ts:38` `fetchItemIssuanceMap`; `internal/rm-forecast.bom.shared.ts:74` `fetchItemBomUsageMap` | issuance of every channel + FG issuance × recipe line, unit converted, FG size | `rm-usage.item.test.ts:42` (AC27), `:70`, `:83`, `:94`; `rm-forecast.run.shared.test.ts:709` | PASS | ratio step reused from `forecast/recipe/recipe-bom.item.shared.ts` (DRY, T9) |
| WB6 | BR24 | `internal/rm-usage.shared.ts:86-90` (`type RM` or `FG` with `plan_purchase`) | flagged FG: own issuance + component usage; unflagged FG, Trash, inactive owner excluded | `rm-usage.item.test.ts:57` (AC28), `:110`; `rm-forecast.read.shared.test.ts:381` | PASS | |
| WB7 | BR25 | `internal/rm-forecast.mutation.shared.ts:518` `upsertSafetyPercentageRm` (upsert on `item_id`, update writes `safety_percentage` only); `internal/rm-forecast.run.shared.ts:210` (row z value or `DEFAULT_RM_Z_VALUE`) | first save creates, second updates; extra `z_value` ignored; run reads the row or 1.65 | `rm-forecast.mutation.shared.test.ts:249` (AC29), `:267`, `:281`, `:292`; `rm-forecast.routes.test.ts:460`, `:472`; `rm-forecast.run.shared.test.ts:121`, `:830` | PASS | |
| WB8 | BR26 | `internal/rm-forecast.run.shared.ts:358` (`is_others: false`), `:629`; `internal/rm-forecast.mutation.shared.ts:72`, `:134` (Others by hand, propagation); `buffer/buffer.read.shared.ts:20`, `:76` | Others: no computed row, hand edit only; buffer on RM_ENGINE reads (BA1–BA9, BA10) | `rm-forecast.run.shared.test.ts:753` (AC30), `:419`; `rm-forecast.mutation.shared.test.ts:151`, `:165`, `:177`, `:190`; `buffer/buffer.apply.test.ts:125-291`; `buffer/buffer.sort.test.ts` | PASS | no BA2 or AA6 case: anchor groups removed (BR12) |
| WB9 | BR27 | `internal/rm-forecast.run.shared.ts:744` (`WHERE "rm_forecasts".status <> 'FINALIZED'`), `:801` (decision only for a returned row) | FINALIZED row never changes; its decision stays | `rm-forecast.run.shared.test.ts:771` (AC31), `:1248` (AC22 decision) | PASS | |
| WB10 | BR3 (RM_ENGINE) | `internal/rm-forecast.mutation.shared.ts`, `internal/rm-forecast.reset.shared.ts` (item keys only) | old RM rows of the same month stay | `rm-forecast.mutation.shared.test.ts:96`, `:204`, `:301`, `:347`, `:367-429` | PASS | |
| WB11 | D09 (no N+1) | `internal/rm-forecast.run.shared.ts:280` `readRmPreviousModels`; chunk SQL | statement count fixed per chunk and per run | `rm-forecast.run.lookup-count.test.ts:58`, `:120`, `:136`; `rm-forecast.run.shared.test.ts:1332` | PASS | |

Code paths without a prefix are under `apps/api/src/modules/application/forecast/rm/`. Test paths without a folder are under
`apps/api/src/test/forecast/rm/` (API) or `apps/web/src/test/forecast/rm/components/` (web). The suites ran green at O7 (`b32925344`, same code as the head).

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-10-item-s3b2-rm-engine-be-security.md` (Status PASS; Re-review after the remediation `0ce262020`, `check:security --base 48310b0e8` PASS, 41 files; F1 low fixed, F2 low accepted risk by the orchestrator) | 0 | PASS |
| fe | `docs/reviews/2026-12-10-item-s3b2-rm-engine-fe-security.md` (Status PASS; Re-review at `a13b8f352`; N1 nit rejected, `Item.sku` is `@unique`) | 0 | PASS |
| qa | QA final security review of the delta `3415b1c7d..87173a0f4` (this report, below) | 0 | PASS |

QA final security review, delta `3415b1c7d..87173a0f4` (CODE be r1 and r2 fixes, after the be evidence Re-review), 1 production file:
- `internal/rm-forecast.run.shared.ts:411-428`: one read of the SKUs of skipped items, `$queryRaw` tagged template with `Prisma.join` of server-side ids (no interpolation of client input), outside a loop (D09).
- The run result lists SKUs only, never an item id; an unreadable SKU is counted and named in the message (`:432`). No route, `requirePerm`, permission key, or write path changes.
- The web side of the head equals `a13b8f352`, which the fe evidence covers.
Result: no finding.

Q3 fix delta `87173a0f4..218aafe93` (`62e448d39`, `89ff8f729`): only the message text of `resolveEmptyBatchOutcome` changes (`rm-forecast.run.shared.ts:454-487`). No query, route, permission, or write path changes; the message holds counts and the anchor month, no item data. Result: no finding.

`check:security`: PASS at `b32925344` (baseline, 66 files, 2 scopes).
QA final review: Codex gpt-6-luna medium, r1 REVISE at `d95dfa377` (F1 medium accepted, fixed in the ledger; F2 low accepted → Q3), record `docs/reviews/2026-12-10-item-s3b2-rm-engine-qa-r1.md`; r2 APPROVED at `95e9a7779` (delta, no findings), record `-qa-r2.md`. After the Q1 and Q3 fixes: r3 REVISE at `ab920af10` (F1 medium: Head commit should be the report commit; rejected, `docs/qa/template.md:8`, L384) → r4 APPROVED at `ec757b38b`, records `-qa-r3.md`, `-qa-r4.md`.
CODE review (another model family): Codex gpt-6-luna medium. Tracks: fe r1 REVISE → r2 APPROVED; be r1 (lows) → r2 REVISE → r3 APPROVED.
Whole branch: r1 at `b32925344`, only F1 low (Postman text), counts APPROVED; fixed in `93539aa70`. Record: `docs/reviews/2026-12-10-item-s3b2-rm-engine-code-branch-r1.md`.
Self-review rows in the ledger: `self-review SA` (hand-off note in README `## Ready`, `00fe8571c`; QA final review r1 F1), `self-review ARC` (`1ad893cf2`), `self-review FE` (`7e0d5a7fc`), `self-review BE` (`3415b1c7d`); `self-review QA` is added with this report.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB19 (live S3) | `ui.md:25-26` names the skipped SKU list "Item yang dilewati". The dialog uses that text only as the `aria-label` of the list (`run-dialog.tsx:169`); a sighted user sees the SKUs with no caption below "N RM diproses, M dilewati". The counts line gives the context, so the meaning is clear. Decision: (a) FE adds a visible caption, or (b) ARC states in `ui.md` that it is the accessible name. | ARC (decision), then FE or ARC | closed: ARC decision (b), `ui.md` names the accessible name, no visible caption, in `96594ee42`; rerun BB19 PASS |
| Q2 | low | Security review | The be evidence Re-review predates the CODE be fixes `cdf0b32bd` and `87173a0f4`. CODE be r3 approved that delta. | BE | closed by the QA final security review of that delta (Security review section) |
| Q3 | low | QA final review r1 F2 | `resolveEmptyBatchOutcome` (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:454-458`) names a wrong cause when every eligible item row of a global run is corrupt. With no readable SKU, `skippedSkus` is empty and `0 === 0` selects "Semua RM dilewati karena system ratio di luar batas … (0 RM)". With readable SKUs, it reads "0 RM tanpa pemakaian …, 0 RM dengan system ratio …". The counts are right; the message is wrong. `cdf0b32bd` made the empty-list case reachable. No live seed path (needs an invalid byte sequence in an item row). | BE | fixed in `62e448d39` and `89ff8f729` (merged `3f4792aff`, `218aafe93`; CODE be r4, r5 APPROVED); BB21, BB22 PASS |

Note (not a finding): the run dialog reads "2 RM diproses" while one of the two items is FG `QA3B2-C`. `ui.md:25` and `api.md:57` keep the RM wording and the `*_rm_count` names on purpose (L516).

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA position, through the O7b QA session), 2026-12-10, at head `218aafe93`.
