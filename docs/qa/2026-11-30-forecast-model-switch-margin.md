# QA — Forecast RM model switch margin

Date: 2026-11-30 · Branch: `feature/forecast-model-switch-margin` · Team mode: solo · QA holder: kujangga

Result: PASS · Sign-off: kujangga, 2026-11-30

Local QA closed on the feature branch. The owner signed the black box and approved local closure on 2026-11-30. The integrated migration suite passed. [Q1 closure](#integration-and-verification-on-the-feature-branch)

[Approved plan and ledger](../plans/2026-11-30-forecast-model-switch-margin.md) · [Rules and acceptance examples](../modules/forecast/model-switch-margin/README.md)

## Scope confirmed with the owner’s question

**Jawaban untuk pemilik.** Margin berlaku saat menjalankan **Forecast RM** untuk bibit, dengan **FG Forecast nonaktif**, metode **Model**, dan pilihan **Auto**. Auto mengganti model jika perbaikan MAPE **lebih besar** dari margin. Jika MAPE model lama melewati ambang, Auto langsung mengambil model terbaik. Margin nol juga langsung memilih MAPE terendah. Pilihan manual tetap dipakai, dinilai hingga enam titik, dan dicatat sebagai acuan periode berikutnya. Forecast FG, Prodev, dan Forecast RM saat FG Forecast aktif melewati aturan margin.

The settings contract rejects Percentage with FG Forecast off. Enabling Model alone does not select Auto for a run. Missing incumbent scores and missing candidate scores have separate outcomes in WB4 and WB12.

## Evidence and environment

- The clean original `sevengill` checkout was at `0fbcdf174`. QA ran the acceptance checks in `stingaree` on identical product code. The CODE branch slices reviewed `4c9c11273`. The intervening edits corrected three module documentation findings and added review records and ledger evidence.
- Local fixtures only. Bun 1.4.5, PostgreSQL 17.12 on 5432, and private Redis instances on loopback. HTTP used `flamboyan_fed908_http_test` and Redis index 10. The full suite used four separate QA worker databases and four private worker indices.
- **HTTP** means an actual loopback request to the integrated Hono app. The client queued targeted and global jobs through the public run endpoints. Real BullMQ workers wrote forecasts. The client polled their status and read the history, details, and settings through HTTP.
- Fixture setup supplied monthly issuance, active test accounts, and legacy timestamps. Only the race fixture used a held SQL lock. The reader had `forecast:rm:read` without adjustment rights. Separate test claims covered administrative operations, denied requests, and anonymous requests.
- The regular raw material **QA-BIBIT** used a one-unit FG recipe with actual FG issuance. It switched to WMA at margin 0.01 and kept THETA at 100. Other fixtures used direct RM issuance. The Master RM list returned QA-BIBIT, QA-MARGIN and QA-BRIDGE.
- **G1–G14** are the unchanged, owner-approved numerical examples. They ran through the engine test entry points. HTTP used actual issuance and independently varied margin and threshold. Its scores can differ from the workbook examples.
- **UI** means Vitest/Testing Library with jsdom and mocked data hooks. No interactive browser session or screenshot is claimed. The preview smoke test used HTTP through the web proxy in both worktrees.
- Local artifacts under `.design-board/qa/forecast-model-switch-margin/` include `http.ts`, `http-results.json`, `focused-ui.log`, and `focused-api.log`. QA copied the local evidence to `sevengill` and checked the copies. The tables below preserve the observations in Git.

## Black box

November 2026 is the run period unless specified. WMA means weighted moving average, and SMA means simple moving average. The HTTP response for each completed run included a processed record count. The history response supplied the models, scores, and decision reason.

| ID | AC | Steps and expected outcome | Actual result | Evidence | Result |
|---|---|---|---|---|---|
| BB1 | AC1 | Run Auto after manual THETA. Set margin below the improvement. Expect the lowest MAPE. | THETA 11.82, WMA 11.28, margin 0.01. WMA won with `MARGIN`. G1 chose ETS for 18.50 versus 16.00. | HTTP AC1, G1 | PASS |
| BB2 | AC2 | Raise the margin above the improvement. Expect the previous model and its own score. | Margin 100 retained THETA and stored 11.82. G2 retained THETA at 17.20. | HTTP AC2/10, G2 | PASS |
| BB3 | AC3 | Set the margin equal to the score difference. Expect retention. | 11.82 − 11.28 equaled 0.54. THETA stayed. G3 also retained THETA at exactly 2.00. | HTTP AC3/24, G3 | PASS |
| BB4 | AC4 | Set the threshold below the previous score and the margin above the gain. Expect the threshold to choose the best. | 11.82 exceeded 11.81. WMA won with `THRESHOLD` despite margin 100. | HTTP AC4, G4 | PASS |
| BB5 | AC5 | Set the threshold exactly equal to the previous score. Expect the margin comparison to apply. | Threshold 11.82 retained THETA. G5 retained THETA at threshold 15.00. | HTTP AC5, G5 | PASS |
| BB6 | AC6 | Run Auto without a previous decision or forecast. Expect the best scored model. | September recorded WMA 9.93, previous null, reason `NEW`. G6 chose ETS. | HTTP AC6, G6 | PASS |
| BB7 | AC7 | Give one month of usage. Expect the sparse-history fallback and no score. | Linear regression, `NO_MAPE`, null best and chosen scores. | HTTP AC7, G7 | PASS |
| BB8 | AC8 | Give constant usage and a prior THETA. Set margin zero. Expect the first candidate on a tie. | THETA and SMA scored 0.00. Auto selected SMA, `MARGIN_OFF`. G8 repeated the tie at 10.00. | HTTP AC8, G8 | PASS |
| BB9 | AC9 | Choose THETA in October, run November, then change October to SMA. Rerun November with a large margin. | November kept its original previous THETA and chose THETA. | HTTP AC9/17 | PASS |
| BB10 | AC10 | Run October manually with THETA. Run November Auto with a margin above the gain. | Previous and chosen model were THETA, with selected MAPE 11.82. | HTTP AC2/10 | PASS |
| BB11 | AC11 | Supply ten months, choose prior SMA, and run Auto. Compare the previous score with six independent one-step errors. | Six points gave 28.19 in both calculations. G11 returned 10.00 for the specified nine-point fixture. | HTTP AC11, G11 | PASS |
| BB12 | AC12 | Include zero actual usage inside the final six points. Expect the other five errors to determine MAPE. | Independent five-point average and observed SMA score both equaled 40.31. G12 returned 30.00. | HTTP AC12, G12 | PASS |
| BB13 | AC13 | Turn FG Forecast on. Run RM Auto. Expect the existing MAE selection and no decision for that month. | October detail showed WMA, MAPE 13.8945. October had no history row. The service test compared against the existing MAE selector. | HTTP AC13, RM run test AC13 | PASS |
| BB14 | AC14 | Turn FG Forecast off. Run FG Auto after THETA with margins 0 and 100. Expect the same unrestricted result. | Both FG details showed WMA and MAPE 13.4787. The engine test independently verified the lowest-MAPE choice without the RM options. | HTTP AC14, engine test AC14 | PASS |
| BB15 | AC15 | Save −1 as an administrator. Expect HTTP 422 and the prior setting. | `VALIDATION_ERROR` identified `auto_switch_margin`. The stored value stayed 7. | HTTP AC15/AB2, UI field-validation test | PASS |
| BB16 | AC16 | Read one RM’s history with read permission. Open the dialog component with the approved November fixture. | HTTP returned November, October, September in order. The dialog showed THETA 18,50%, ETS 16,00%, chosen ETS, margin reason, margin 2 and an empty threshold dash. | HTTP AC16, history route and dialog tests AC16 | PASS |
| BB17 | AC17 | Rerun November after the previous comparison changes. Expect one November decision with the latest choice. | Exactly one November row remained, with THETA chosen. | HTTP AC9/17 | PASS |
| BB18 | AC18 | Choose THETA in September and skip October. Expect November to use September’s decision. | Prior THETA, chosen THETA, `KEPT`. | HTTP AC18 | PASS |
| BB19 | AC19 | Reset November through the public reset endpoint. Read history, then rerun November after October changed. | Previous THETA survived reset. November chose THETA again. | HTTP AC19, RM run test AC19 | PASS |
| BB20 | AC20 | Supply an October THETA forecast last written before the release cutoff, with no decision. Run November. | November used prior THETA and retained it. | HTTP AC20/28 | PASS |
| BB21 | AC21 | Choose THETA in September. Run October with FG Forecast active and SMA. Turn FG Forecast off for November. | November read September’s THETA and retained it. | HTTP AC21 | PASS |
| BB22 | AC22 | Finalize November, lower the threshold, and rerun. Expect no forecast or decision replacement. | Zero records written. The complete history row matched its pre-run value. The service test also checked forecast status and model. | HTTP AC22, RM run test AC22 | PASS |
| BB23 | AC23 | Choose THETA manually. Expect the chosen model’s window score, manual reason and empty best model. | HTTP returned THETA 11.24, `MANUAL`, and null best model and MAPE. The integration test compared its six-point score. | HTTP AC23, RM run and dialog tests AC23 | PASS |
| BB24 | AC24 | Compare 18.004 and 16.000 at margin 2. Inspect the decision and its formatted scores. | G9 retained THETA at 18.00 and 16.00. The dialog displayed 18,00% and 16,00%. HTTP separately retained the exact rounded boundary at 0.54. | G9, UI AC24, HTTP AC3/24 | PASS |
| BB25 | AC25 | Save 7, then send a settings update without a margin. Expect 7 on save and read. | The update and subsequent read returned 7 in the route test. The live update also returned 7. | HTTP AC25, settings route AC25 | PASS |
| BB26 | AC26 | Save 2 then 3. Read settings history. Render current and legacy snapshots. | The API returned before 2 and after 3. The component rendered “Margin Ganti Model” and the legacy em dash “—”. | HTTP AC26, UI history snapshot diff tests | PASS |
| BB27 | AC27 | Run Auto on four and twenty months. Compare SMA against an independent calculation capped at fourteen months. | Three points gave 50.00 for the short history. Six points gave 13.64 for the long history. G13 returned 20.00 on its approved inputs. | HTTP AC27-short/long, G13, engine AC27 | PASS |
| BB28 | AC28 | Supply two legacy rows without a decision, on opposite sides of the same UTC cutoff. Run the next period. | Before cutoff gave previous THETA and `KEPT`. After cutoff gave null previous and `NEW`. The integration test also used the specified November/December periods. | HTTP AC20/28, RM run test AC28 | PASS |
| BB29 | AC29 | Choose ETS manually after a prior THETA. Inspect both scores. | Prior THETA had null MAPE. Chosen ETS scored 13.88, reason `MANUAL`. The component showed the dash. | HTTP AC29, UI AC29 | PASS |
| BB30 | AB1 | Save a changed margin without settings permission. Read the stored setting as an administrator. | HTTP 403. The original 7 remained. | HTTP AB1 | PASS |
| BB31 | AB2 | Submit −1, 100.01 and 2.005. Expect field validation and no change. | Each returned 422 on the margin field. A read confirmed 7. Route tests accepted 0 and 100. | HTTP AC15/AB2, settings route AC25 | PASS |
| BB32 | AB3 | Read history anonymously, without permission, and with read permission alone. | Anonymous 401, denied 403, reader 200. | HTTP AB3 | PASS |
| BB33 | AB4 | Read an unknown slug and a soft-deleted RM. Expect 404. | Both returned 404. The deleted RM returned `NOT_FOUND`. The route test also checked the code for the unknown slug. | HTTP AB4, history route AB4 | PASS |
| BB34 | AB5 | Queue targeted and global runs together. Then commit an earlier decision while a global run waits for the RM lock. | Two jobs completed with one November row. The held-lock run skipped QA-LOCK and wrote no November decision. The service test verified the existing forecast survived. | HTTP AB5 and AB5-lock, both RM run AB5 tests | PASS |

The HTTP empty-history read returned an empty list. Dialog component tests covered loading skeletons, empty text, network error, deleted RM, seven reason labels, newest-first order and “Tutup”. Column tests covered Master RM, recommendation mode, FG active, and a reader without adjust permission.

## White box

Paths starting with `api/` refer to `apps/api/src/`. Paths starting with `web/` refer to `apps/web/src/`.
**Engine** is `api/lib/planning/forecast.engine.ts`. **RM run** is `api/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`.
The engine and RM test titles below refer to `api/test/forecast/forecast.engine.test.ts` and `api/test/forecast/rm/rm-forecast.run.shared.test.ts`.
A G reference names the test “G<n> matches its hand-computed values” in `api/test/golden/model-switch-margin.golden.test.ts`.

| ID | Rule | Source and branch | Test evidence | Result |
|---|---|---|---|---|
| WB1 | BR1 | RM run:175 and :892 select the six-point window in RM mode and pass the incumbent for Auto. Engine:481 returns directly for a concrete model. `packages/shared/src/forecast/settings/settings.schema.ts:43` rejects Percentage with FG off. | RM tests “FG Forecast active keeps the current pick and window and returns no decision”, AC13 and AC23. HTTP MODE returned 422 on `forecast_method`. | PASS |
| WB2 | BR2 | RM run:168 trims pre-usage months. Engine:348 and :362 limit one-step errors before excluding zero actuals. Both Auto and manual use that window. | Engine AC11, AC12, both AC27 cases, and “a manual model without the window keeps every point and an unrounded MAPE”. G11–G14. | PASS |
| WB3 | BR3 | RM run:287 resolves the current frozen previous model, latest prior choice, then the pre-cutoff M−1 row. The conflict update at :520 omits `previous_model`. | RM tests AC9/17, AC10, AC18–AC21, AC28 and “reads the previous models of 1 and of 500 RM with one query each”. | PASS |
| WB4 | BR4 | Engine:430 finds the prior score. At :459 an absent prior model or missing prior MAPE selects the best candidate. | G6, RM AC6 and engine “treats a previous model without a MAPE as no previous model”. | PASS |
| WB5 | BR5 | Engine:460 checks the rounded prior score strictly above a non-null threshold before the margin. | G4, G5, G10 and engine “rounds the previous MAPE before the threshold check”. HTTP BB1 exercised the null threshold. | PASS |
| WB6 | BR6 | Engine:461 compares the gain in whole hundredths with a strict greater-than operation. | G1 and G3. Engine AC1 and AC3 exercised both sides. | PASS |
| WB7 | BR7 | Engine:462 retains the previous model. At :489 the engine returns that model’s forecast and score. | G2 and G3. Engine AC2 checks the previous forecast and MAPE. RM AC2 checks persistence. | PASS |
| WB8 | BR8 | Engine:458 bypasses the margin at zero. `packages/shared/src/forecast/settings/settings.schema.ts:21` bounds the value. `api/modules/application/forecast/settings/settings.service.ts:218` preserves an omitted value. | G8, settings route AC15/AB2 and AC25, feature migration default test, and “falls back to the default 2 when the response has no margin” in the settings panel suite. | PASS |
| WB9 | BR9 | RM run:250 builds the manual record. At :561 it checks the frozen value under lock. At :747 only a returned month-M forecast permits the transactional decision upsert. | RM tests AC17, AC22, AC23, AC29, both AB5 tests, and feature migration uniqueness, cascade and constraint cases. | PASS |
| WB10 | BR10 | `api/modules/application/forecast/rm/rm-forecast.route.ts:249` gates reads. `api/modules/application/forecast/rm/model-history/model-history.service.ts:16` checks the active RM, scopes the query, orders descending and limits to 36. `web/features/forecast/rm/components/columns.tsx:338` gates the action. | `rm-model-history.routes.test.ts` tests AC16, 401, AB3, both AB4 cases, empty, length validation and cap. `columns.test.tsx` tests the reader action. | PASS |
| WB11 | BR11 | RM run:183 uses the original options while FG is active. `api/modules/application/forecast/internal/forecast.run.shared.ts:167` and `api/modules/application/prodev/forecast/forecast.service.ts:108` omit the RM incumbent. | RM AC13, engine AC14, HTTP BB14 and `api/test/prodev/forecast/forecast.service.test.ts` “defaults to AUTO and stores the concrete model the engine chose”. Prodev was also checked by source inspection. | PASS |
| WB12 | BR12 | Engine:436 handles an empty score pool before checking the margin. Engine:399 selects the fallback by nonzero usage count. | G7, engine AC7 and “keeps the previous model in the decision when no candidate has a MAPE”. HTTP BB7 used one usage month. | PASS |
| WB13 | BR13 | Engine:339 rounds to hundredths before ranking and comparisons. The history service from WB10 at :38 serializes stored decimals. `web/features/forecast/rm/components/model-history-dialog.tsx:43` displays the scores. | G9, engine AC24, history route AC16 and dialog AC24. G10 and G14 exercised approved large values. | PASS |

Settings writes and snapshots share a transaction. The pre-existing finalize and reset services retain their authorization. Review B2 checked the run lock, atomic writes, and conflicting periods. The separate forecast-output column retains the width limitation listed below.

## Verification

| Check | Result and provenance |
|---|---|
| Feature suites on integrated code | 218 API/golden tests across seven files, 15 migration cases, and 101 UI component tests across four files passed. All approved G1–G14 passed. |
| Full API and contract | 8,518/8,518 API tests passed with four workers. The API gate, API build, shared gate and all 2,115 shared tests passed. |
| Frontend | Web gate passed, including 4,123 logic tests. All 3,108 UI tests passed. Web build passed. |
| Repository | Bun pin, strict parity, security scan, plan gate, golden fixture check, frontend verification greps and Postman validation passed. Prisma validation and migration status passed on the contract development and QA test databases. SSH authentication failed. An HTTPS fetch verified `origin/main` at `248b98294`. |
| Before the Q1 patch | PostgreSQL 17.12 locally and 16.15 with the CI port, database and user each gave **440 pass, 3 fail, 3 skip**. The purchase index-plan suite declares the three skips. |
| Same failures on the merge base | The unmodified three test files at `248b98294` gave 24 pass and the same three failures on each server. Each expected `23001` and observed `23503` for a restricted delete. |
| Earlier O7 baseline at `7aa649447` | Earlier evidence only. The recorded API result was 8,517/8,518 without shared Redis on 6379. Migration was 358 pass, eight failures, including five connection-target guards. |
| Golden approvals | The approved plan records kujangga’s 2026-11-30 start bundle. No golden inputs or expected values changed during QA. A future PR requires `golden-fixture-approved`. |

Before integration, the three baseline tests for anchors, warehouse supply links and RM notes blocked the migration gate. Both model-decision migrations passed. The integrated rerun below closed the gate locally. GitHub CI has not run for this local branch.

## Security review and findings

| Track | Evidence | Open high/medium feature findings | Result |
|---|---|---|---|
| Backend | [Backend security review](../reviews/2026-11-30-forecast-model-switch-margin-be-security.md) | 0 | PASS |
| Frontend | [Frontend security review](../reviews/2026-11-30-forecast-model-switch-margin-fe-security.md) | 0 | PASS |

The backend CODE slices A, B1 and B2 were approved. The frontend CODE review closed at round 2. Both integrated CODE slices were approved. Commit `0fbcdf174` addressed three low documentation findings. Final QA review found two remaining wording corrections in the module UI and sequence diagram. [Branch S1](../reviews/2026-11-30-forecast-model-switch-margin-code-branch-S1-r1.md) · [Branch S2](../reviews/2026-11-30-forecast-model-switch-margin-code-branch-S2-r1.md)

| ID | Severity / owner | Finding and disposition |
|---|---|---|
| Q1 | Release gate / tooling | Closed in `0b552732e`. Six named FKs enforced RESTRICT. The corrected tests passed on PostgreSQL 16.15. [Integrated verification](#integration-and-verification-on-the-feature-branch). |
| Q2 | Low / backend | Three fast polls briefly reported failed. Rereading those jobs returned completed, with processed counts of 1, 1 and 13. The job status reader fetches its job payload and state separately. The same HTTP observation reproduced at `248b98294`, attempt 15, with one record written. The UI stops polling on a failed status. Backend follow-up. |
| Q3 | Low / backend | Existing settings response exposes `id` and `use_size_calc_default`. Existing `rm_forecasts.mape` has limited width. Both remain follow-ups from BE security. |
| Q4 | Low / backend | The prior review recorded the misleading targeted concurrent-skip error and the missing query-count helper. Batch query counts and execution plans are in the T8/T10 ledger. |
| Q5 | Low / frontend | Forecast RM cache cleanup at logout remains the existing FE security follow-up. |

Round two closed all five earlier documentation findings at `ab75616d3`. On 1 December, the independent reviewer approved the integrated patch and QA closure at `e3cd1d5cb` with zero findings. [Round two](../reviews/2026-11-30-forecast-model-switch-margin-qa-final-r2.md) · [Final integration review](../reviews/2026-12-01-forecast-model-switch-margin-qa-final-r3.md)

## Restricted-delete investigation (Q1)

**Finding.** All six foreign keys enforced `ON DELETE RESTRICT`. Three baseline tests expected PostgreSQL 18's SQLSTATE on the PostgreSQL 16 CI target. The feature and its merge base produced identical results on 16.15.

### Reproduction

QA used fresh PostgreSQL instances on a private network, separate from the other ERP job. Each instance started with zero public tables. Each used its own storage and bound the CI port to loopback. Prisma applied the migrations from the indicated Git archive. The role was `purchase_test` and the database was `purchase_hardening_test`. [CI configuration](../../.github/workflows/sop-gate.yml#L301)

From `apps/api`, QA ran `bun run test:migration` for the full suite. The focused run used `NODE_ENV=test bun test --serial` with the three original files below.

| Revision | PostgreSQL | Focused result | Full suite | SQLSTATE from each probe |
|---|---|---|---|---|
| Feature `cfcdafdb1` | 16.15, CI image | 24 pass, 3 fail | 440 pass, 3 fail, 3 existing skips | `23503` |
| Merge base `248b98294` | 16.15, CI image | 24 pass, same 3 fail | Focused run only | `23503` |
| Feature `cfcdafdb1` | 17.11 | 24 pass, same 3 fail | Focused run only | `23503` |
| Feature `cfcdafdb1` | 18.6 | 27 pass, 0 fail | Focused run only | `23001` |

All four rows are local runs from this investigation. The earlier PostgreSQL 17.12 evidence is in [Verification](#verification). HTTPS confirmed that `origin/main` still pointed to `248b98294`. All three test files and their defining migrations matched the merge base byte for byte.

### Test failures and retained rows

The test lines below refer to the original cases at merge base `248b98294`.

1. **Forecast discontinue anchors.** “restricts the delete of an FG or an RM that an anchor references” starts at line 268. Line 273 tries the FG first, then the RM. Line 283 expects `23001` and stops the test after the first DELETE on 16.15. [forecast-discontinue.test.ts](https://github.com/mandalikaitdeveloper/erp-flamboyan/blob/248b982946a99e6212ee40eee97a46919e408150/apps/api/src/test/migration/forecast-discontinue.test.ts#L268)
2. **Warehouse supply links.** “stores a pair once, refuses a self pair, and refuses a Warehouse delete while a row names it” starts at line 181. Lines 194–197 delete A, then B, with reciprocal supply rows present. Line 197 expects `23001` and stops after A on 16.15. [warehouse-transfer-scope-supply.migration.test.ts](https://github.com/mandalikaitdeveloper/erp-flamboyan/blob/248b982946a99e6212ee40eee97a46919e408150/apps/api/src/test/migration/warehouse-transfer-scope-supply.migration.test.ts#L181)
3. **RM planning notes.** “an RM with a note or a revision cannot be deleted (D11, Restrict)” starts at line 79. Lines 83 and 88 supply `23001` for distinct parents. The helper fails at line 41 for the current note, before the named-constraint check or revision case. [rm-planning-notes.test.ts](https://github.com/mandalikaitdeveloper/erp-flamboyan/blob/248b982946a99e6212ee40eee97a46919e408150/apps/api/src/test/migration/rm-planning-notes.test.ts#L79)

The independent probe attempted each DELETE, including the paths hidden by the first failing assertion. It captured the server error before rolling back to the statement savepoint. It compared the parent key and child values before and after each refusal. The outer transaction then rolled back the fixtures.

| Attempted DELETE by parent key | Referencing column | Constraint named by PostgreSQL | Rows retained after the refusal |
|---|---|---|---|
| `finish_goods.id = 'fg-fdisc-r'` | `discontinue_anchors.fg_id` | `discontinue_anchors_fg_id_fkey` | FG and the November 2026 anchor with quantity 1 and RM `rm-fdisc-r` |
| `raw_materials.id = 'rm-fdisc-r'` | `discontinue_anchors.anchor_rm_id` | `discontinue_anchors_anchor_rm_id_fkey` | RM and the same anchor referencing FG `fg-fdisc-r` |
| `warehouses.id = A`, with (B, A) only | `warehouse_supplies.supplier_warehouse_id` | `warehouse_supplies_supplier_warehouse_id_fkey` | Supplier A and the (B, A) link |
| `warehouses.id = B`, with (B, A) only | `warehouse_supplies.warehouse_id` | `warehouse_supplies_warehouse_id_fkey` | Receiving warehouse B and the (B, A) link |
| `warehouses.id = A`, then `B`, with reciprocal links | `warehouse_supplies.warehouse_id` for both diagnostics | `warehouse_supplies_warehouse_id_fkey` | Each targeted warehouse and both (B, A) and (A, B) after each DELETE |
| `raw_materials.id = 'rm-note-restrict'` | `rm_planning_notes.rm_id` | `rm_planning_notes_rm_id_fkey` | RM and its November 2026 note with text `a` |
| `raw_materials.id = 'rm-note-restrict-rev'` | `rm_planning_note_revisions.rm_id` | `rm_planning_note_revisions_rm_id_fkey` | RM and its November 2026 revision from null to `a` |

A and B identify the fixture warehouses `gudang-a` and `gudang-b`. With reciprocal links, either FK can reject a given warehouse delete. The single-link checks proved each role independently. All four databases returned the six validated constraints above with `pg_constraint.confdeltype = 'r'`. Each definition referenced the indicated parent’s `id`.

On 16.15 and 17.11, each error reported `23503` (`foreign_key_violation`). Each detail read `Key (id)=(<parent key>) is still referenced from table "<child table>".` The table above identifies each key and child. On 18.6, each error reported `23001` (`restrict_violation`). Its message explicitly named the RESTRICT setting and the same FK. For all eight attempts, PostgreSQL identified the expected table and constraint, and the parent and links remained intact. PostgreSQL documents the diagnostic change in version 18. [PostgreSQL 18 compatibility notes](https://www.postgresql.org/docs/18/release-18.html#RELEASE-18-MIGRATION)

### Corrections proposed during the investigation

Use the existing purchase approval test pattern. For restricted DELETEs, check the FK name, its catalog delete rule, and either documented SQLSTATE (`23503` or `23001`). This keeps a wrong constraint or a different delete action detectable on PostgreSQL 16. [Existing migration test](../../apps/api/src/test/migration/purchase-approval-policy.test.ts#L67)

| Test | Proposed correction |
|---|---|
| Forecast discontinue | Pair each parent DELETE with its expected FK. Replace the fixed SQLSTATE and its comment. Check both named FKs have delete rule `r`. |
| Warehouse supply | Keep the catalog checks at lines 170–178. Check each named FK against a single (B, A) link using the two supported codes. Keep the reciprocal-pair coverage. |
| RM planning notes | Make the two DELETE calls accept the restricted-delete codes. Preserve exact constraints and exact unique/check codes. Verify the two FK delete rules and update the helper comment. |

QA recommended a separate baseline test patch. The stored rows and catalog evidence supported the existing schema. The owner approved the patch, then its local integration.

Raw local evidence is under `.design-board/qa/forecast-model-switch-margin/restrict/` in `sevengill`. See `pg16-suite.log`, the four `*-focused.log` files and the four `*-probe.jsonl` files. The JSON lines contain the catalog definitions, SQLSTATE, server message, detail, constraint and retained rows. The accompanying `probe.ts` reproduces the eight attempts.

### Integration and verification on the feature branch

On 2026-11-30, `sevengill` advanced from `180ae2a3c` to `0b552732e35d93f6964e8e3dfbb3b3c1c26b628f` by fast-forward. Its diff exactly matched baseline patch `788d96b9c`. Only the three migration test files changed.

The tests check the delete action and the expected FK name for each relationship. Each restricted DELETE accepts `23503` or `23001`. The warehouse case isolates each role before adding the reciprocal link. Unique and check violations retain their original assertions.

| Measurement | Result |
|---|---|
| Database target | A fresh, private instance matched the CI role `purchase_test`, database `purchase_hardening_test` and loopback port 55439. The migration guard passed. |
| SQL server identity | PostgreSQL 16.15 (Debian 16.15-1.pgdg13+2), version number 160015. The database had zero public tables before Prisma deployed the migrations. |
| Focused rerun on the feature branch | All 27 tests in the three corrected files passed. |
| Full rerun on the feature branch | From `sevengill/apps/api`, `bun run test:migration` exited 0 at `0b552732e`. Of 446 tests across 51 files, 443 passed, zero failed and three were skipped. |
| Existing skips | `purchase-index-plans.test.ts` lines 300, 323 and 357 cover selective open-lines scans, search semantics and the open-by-RM receipt lookup. |
| Prior comparison | Before integration, the signed-off feature returned 440 pass, three failures and the same three skips. The detached patched feature had already returned 443 pass, zero failures and three skips. |
| Fresh final checks | The API gate passed conventions, 74 architecture tests and typecheck. Bun pin, parity, security, workflow, plan, golden, Postman and commit checks passed. |
| Reused checks | Production code, dependencies, build inputs and other test suites matched the earlier reviewed revision. The full API, shared and web results above are from their original runs. |

Local evidence in `sevengill/.design-board/qa/forecast-model-switch-margin/integrated/` includes `branch.log`, `server.log`, `focused.log`, `test-migration.log`, and `test-migration.exit`. The complete results above come from the feature checkout after integration.

## Owner check and sign-off

**Accepted by kujangga on 2026-11-30.** The coordinator relayed the owner’s chat response, “Black box OK: ya.” The steps below document the preview supplied for acceptance.

1. From the original `sevengill` checkout, run `zsh .design-board/qa/forecast-model-switch-margin/owner-preview.zsh`. Choose a temporary password at its local prompt.
2. Open `http://127.0.0.1:3311/login`. Sign in as `superadmin@test.local` using that password. The preview uses the dedicated QA database.
3. Open **Forecast Settings**. Confirm FG Forecast is off and **Model → Auto** shows **Margin Ganti Model**. Inspect the settings history for the change from 2 to 3.
4. Open **Forecast RM → Master RM** for November 2026. Find **QA-BIBIT**. Open **Riwayat Model** and inspect November’s retained THETA and the October manual THETA choice.
5. Inspect **QA-BRIDGE** for October. Its manual ETS row has a prior THETA with a dash and no best model. Compare dates, decimal formatting and decision labels.
6. Toggle FG Forecast on in the isolated preview and check the margin field disappears. Restore the original value after checking.
7. Stop the preview with Ctrl+C.

All 34 acceptance rows and 13 rule rows passed. Kujangga approved local QA closure on 2026-11-30. Q1 is closed. Q2–Q5 remain low-priority follow-ups. The feature PRD row is `implemented` under the solo branch-finish rule. The owner chose to stop before push.
