# Plan: forecast model switch margin

Date: 2026-11-30 · Branch: `feature/forecast-model-switch-margin` (flow §2.0) · Tier: Full
Modules: [forecast / model-switch-margin](../modules/forecast/model-switch-margin/README.md)

## Change brief

With FG Forecast inactive, the Forecast RM run with model Auto changes the model of a bibit
almost every month, because it always takes the lowest backtest MAPE. This change makes Auto in
that mode keep the previous model unless the previous MAPE is above the threshold (BR5) or the
best MAPE is more than the margin lower (BR6). MAPE uses the last 6 one-step points (BR2), as
the user's workbook does, compared at 2 decimals (BR13). Every run in that mode stores one
decision per RM and run period, Auto or manual (BR9). The decisions are the previous-model
source, frozen at the first run of a period (BR3), and show in a "Riwayat Model" dialog on
Forecast RM (BR10). Forecast Settings gets the margin (default 2; 0 = current pick, BR8).

- Rules and examples: [README → Business rules, Acceptance criteria](../modules/forecast/model-switch-margin/README.md)
- Screens: [ui.md](../modules/forecast/model-switch-margin/ui.md); API: [api.md](../modules/forecast/model-switch-margin/api.md);
  data: [data.md](../modules/forecast/model-switch-margin/data.md); flow: [flow.md](../modules/forecast/model-switch-margin/flow.md)
- Non-goals: tiers A/B/C and a threshold per tier (Fitur 3), WMAPE, event log, Lebaran calendar,
  data cleanup, the sheet's candidate models; the FG run, the Prodev run, and the RM run with FG
  Forecast active keep their pick (BR11).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo
mode: one developer holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | kujangga | T1–T3 | Ready stop passed (2026-11-30); SA self-review copied as the `self-review SA` row | ARC (kujangga) |
| ARC | kujangga | T4a, T4b, T5, T6, T18, T19 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared` gate green. Records: module docs `implemented`, PRD row, Postman | BE (kujangga), FE (kujangga); after T18: QA (kujangga) |
| BE | kujangga | T7–T12 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC (kujangga) for records |
| FE | kujangga | T13–T17 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC (kujangga) for records |
| QA | kujangga | T20–T23 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/model-switch-margin/README.md`, `ui.md` (Screen flow, Elements) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-30 (commit `cc53a2c39`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting rule has a negative or boundary AC, every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off: DESIGN review `APPROVED` r4 at `69eb3eb44`, next ARC (kujangga). Solo: same session continues | T2 |
| T4a | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_forecast_model_switch_margin/migration.sql`, `apps/api/src/test/migration/forecast-model-switch-margin.migration.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/forecast/settings/settings.schema.ts`, `settings.schema.test.ts`, `packages/shared/src/forecast/settings/history.schema.ts`, `packages/shared/src/forecast/rm/rm-model-history.schema.ts`, `rm-model-history.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D06, D11, D13, H01, H06, H07 | Two phases (`orchestrator` O4; see N1). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` with the new migration test first red, then green: `auto_switch_margin` default 2 on the existing singleton, `model_decisions_since` set, the unique key, the cascade from `raw_materials`, and a rejection for each named CHECK (margin −1 and 100.01, month 13, `AUTO` as a model, negative MAPE). Then `bun run --cwd packages/shared test src/forecast/settings src/forecast/rm/rm-model-history.schema.test.ts` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity` green; parity proof by a mutation check: remove `MANUAL` from `FORECAST_MODEL_DECISION_REASON`, `bun run check:parity` exits 1 with a `ForecastModelDecisionReason` mismatch, then restore it (the script prints mismatches only, `scripts/check-parity.ts:25-42`) | T5 |
| T4b | contract | ARC | contract compat (be) | `apps/api/src/modules/application/forecast/settings/settings.service.ts` (`settingResponse` only), `apps/api/src/test/forecast/settings/settings.service.contract.test.ts` | `backend-endpoint`, `backend-testing` | H04, H06, L212 | See N6. `bun run --cwd apps/api test src/test/forecast/settings/settings.service.contract.test.ts` (a GET response body parsed with `ResponseForecastSettingSchema` fails first on the Decimal string, then passes with `auto_switch_margin` 2 as a number); `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247). The contract SHA is recorded after T4a and T4b | T4a |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer, every BR and AC maps to a Verification | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA (after T4a and T4b) recorded in `Execution Context`; next BE and FE (kujangga) | T4b, T5 |
| T7 | be | BE | engine | `apps/api/src/lib/planning/forecast.engine.ts`, `apps/api/src/test/forecast/forecast.engine.test.ts`, `apps/api/src/test/golden/model-switch-margin.json`, `apps/api/src/test/golden/model-switch-margin.golden.test.ts` | `backend-dev-flow`, `backend-testing` | A08, C01, T01, T13 | AC1–AC8, AC11, AC12, AC14, AC24, AC27 as engine cases, plus the manual 6-point score (see N2): golden set G1–G14 exactly as `## Golden cases` (see N7): `bun run --cwd apps/api test src/test/forecast/forecast.engine.test.ts src/test/golden/model-switch-margin.golden.test.ts` (new cases fail first); `bun run check:golden`; existing engine cases stay green; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`, `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts` | `backend-database`, `backend-jobs`, `backend-testing` | D09, D13, D14, T07, J01 | AC1, AC2, AC6, AC9, AC10, AC13, AC17–AC23, AC28, AC29, AB5 (held-lock race: a decision of M−1 committed between read and lock skips the RM) against the test database (see N3, N4): `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.run.shared.test.ts` (new cases fail first); `bun run --cwd apps/api typecheck`; T09 review (no `await` in a loop; the previous-model read is one query for 1 and for 500 RM) and `EXPLAIN ANALYZE` of that read on the track test database, recorded in the ledger (gap: T09 helper missing) | T7 |
| T9 | be | BE | service, endpoint | `apps/api/src/modules/application/forecast/settings/settings.service.ts`, `apps/api/src/test/forecast/settings/settings.service.test.ts`, `apps/api/src/test/forecast/settings/settings.routes.test.ts` | `backend-endpoint`, `backend-testing` | S01, S02, H06, E01 | AC15, AC25 (absent keeps the stored margin), AB1, AB2; margin returned and in the history snapshot: `bun run --cwd apps/api test src/test/forecast/settings/settings.service.test.ts src/test/forecast/settings/settings.routes.test.ts` (new cases fail first); `bun run --cwd apps/api typecheck` | T6 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/forecast/rm/model-history/model-history.{schema,service,controller}.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`, `apps/api/src/test/forecast/rm/rm-model-history.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S09, D10, E01 | AC16, AC23 data, AB3, AB4, 401, 422 on an empty slug, newest first, at most 36: `bun run --cwd apps/api test src/test/forecast/rm/rm-model-history.routes.test.ts` (401/403/404 fail first); `bun run --cwd apps/api typecheck`; `EXPLAIN ANALYZE` of the history read on the track test database, recorded in the ledger (gap: T09 helper missing) | T8 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-30-forecast-model-switch-margin-be-security.md`; ledger row `self-review BE` | T9, T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/forecast-model-switch-margin-be` settled; CODE track review loop; merged; next ARC (kujangga) | T11 |
| T13 | fe | FE | api-client | `apps/web/src/features/forecast/rm/rm.service.ts`, `rm.queries.ts`, `use.rm.ts`, `apps/web/src/test/forecast/rm/rm.service.test.ts`, `rm.queries.test.ts`, `use.rm.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FQ01, FT02 | Exact `apiFetch` call for `GET /forecast/rm/:rm_slug/model-history`, query key under `forecastRmKeys.all` (see N5): `bun run --cwd apps/web test:logic src/test/forecast/rm/rm.service.test.ts src/test/forecast/rm/rm.queries.test.ts src/test/forecast/rm/use.rm.test.tsx` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T14 | fe | FE | form, ui | `apps/web/src/features/forecast/settings/components/engine-settings-section.tsx`, `global-settings-panel.tsx`, `history-snapshot-diff.tsx`, `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx`, `history-snapshot-diff.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF03, FU08, DS-W01 | AC15, AC25, AC26 on screen: margin input shown only with FG Forecast inactive, starts from the stored value and is always sent, 422 mapped to the field, new help texts; snapshot diff shows "Margin Ganti Model" and "–" for an old snapshot: `bun run --cwd apps/web test:ui src/test/forecast/settings/components/global-settings-panel.test.tsx src/test/forecast/settings/components/history-snapshot-diff.test.tsx` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T15 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/model-history-dialog.tsx`, `column-cells.tsx`, `columns.tsx`, `index.tsx`, `apps/web/src/test/forecast/rm/components/model-history-dialog.test.tsx`, `columns.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU01, FU04, DS-G04, DS-M01, DS-W01 | AC16, AC23, AC24, AC29 on screen (rows newest first, all seven reason labels, 2-decimal MAPE, "–" for null), empty, error, and 404 states, button only with FG Forecast inactive in Master RM and for a reader without `forecast:rm:adjust`: `bun run --cwd apps/web test:ui src/test/forecast/rm/components/model-history-dialog.test.tsx src/test/forecast/rm/components/columns.test.tsx` (fails first); each `ui.md` Elements row and permission matrix line checked against the component (L230); `bun run check:parity`; `bun run --cwd apps/web typecheck` | T13 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-11-30-forecast-model-switch-margin-fe-security.md`; ledger row `self-review FE` | T14, T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/forecast-model-switch-margin-fe` settled; CODE track review loop; merged; next ARC (kujangga) | T16 |
| T18 | docs | ARC | docs | `docs/modules/forecast/model-switch-margin/`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; status `implemented`; PRD row `qa` with `Next: QA`; Postman has the model-history request and the settings body field: `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T12, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (kujangga) | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-11-30-forecast-model-switch-margin.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one case per AC1–AC29 and AB1–AB5, with the boundaries AC3, AC5, AC24; every row PASS | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-11-30-forecast-model-switch-margin.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one row per BR1–BR13 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a black box case, every BR a white box row, every finding a status; QA final review round `APPROVED` | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-11-30-forecast-model-switch-margin.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T22 |

Notes (only decisions a skill template cannot show):

- N1 (T4a): Prisma: `ForecastSetting.auto_switch_margin` Decimal(5,2) default 2 and
  `ForecastSetting.model_decisions_since` timestamp, not null, default the migration time; model
  `RmForecastModelDecision` (`rm_forecast_model_decisions`) and enum
  `ForecastModelDecisionReason` (seven values) as `data.md`; relation on `RawMaterial` with
  `onDelete: Cascade`. The migration SQL adds the CHECK constraints that `data.md` names
  (`schema.prisma` cannot express them). `@erp/shared`: export
  `FORECAST_AUTO_SWITCH_MARGIN_DEFAULT = 2` (migration default, form display); the request
  field is optional without a default (absent keeps the stored value, BR8); the response field
  is optional in the lock (L212) and T9 fills it; the history snapshot field is optional. `ResponseForecastSettingSchema` is not `.strict()`
  (`packages/shared/src/forecast/settings/settings.schema.ts:54`). Web fixtures typed as the
  response DTO (`apps/web/src/test/forecast/rm/components/index.test.tsx:52`,
  `prodev-reservation.test.tsx:34`, `apps/web/src/test/inventory/fg/use.fg-ungrouped-label.test.tsx:32`,
  `apps/web/src/test/forecast/settings/use.settings.test.tsx:96`) still compile with an optional field.
- N2 (T7): Present: `runForecastEngine` (`apps/api/src/lib/planning/forecast.engine.ts:344-371`)
  scores every candidate with `rollingMetrics` over the whole history (`:271-292`) and takes the
  lowest score of `pool`. Change: two optional options, a scoring window in points and an
  incumbent (previous model or none, margin, threshold). With the window, every scored model
  keeps only its last N one-step points (also a manual model). With the incumbent, the Auto pick
  follows `flow.md` → Auto pick, including margin 0 and `NO_MAPE`; MAPE values are rounded to
  2 decimals before each comparison (BR13); the result carries the decision (previous model and
  MAPE, best model and MAPE, reason). Without the options, behavior is unchanged (AC14 and every
  existing case).
- N3 (T8): Present: `prepareRmRunCandidates` (`rm-forecast.run.shared.ts:107-200`) calls the
  engine with `selectionMetric` and `mapeThreshold` only. Change: in the RM mode
  (`fg_forecast_active = false`) pass the 6-point window; with model `AUTO` also pass the
  incumbent. The previous model of every RM comes from one read before scoring, in the order of
  `flow.md` → Previous model: the RM's decision of period M (frozen `previous_model`), else its
  latest decision before M (`chosen_model`), else `rm_forecasts.model_used` at M−1 when concrete
  and its `updated_at` is before `forecast_settings.model_decisions_since` (D-2, AC28). A
  manual decision stores no previous MAPE (AC29). `resetDatabase` recreates the settings row
  (`apps/api/src/test/setup.ts:121-122`), so `model_decisions_since` is the reset time in tests;
  the AC20 and AC28 cases set it explicitly. Deleting `rawMaterial` in the reset (`:129`)
  cascades to the decisions. `getRunSetting` (`:557`) also reads `auto_switch_margin`.
- N4 (T8): Present: `processRmRunChunk` locks the chunk's RM rows `FOR UPDATE`
  (`rm-forecast.run.shared.ts:360-398`), upserts `rm_forecasts` with `RETURNING`
  (`:470-498`), and skips concurrently changed RM. Change: after the lock, read the chunk's
  previous models again with the same order; an RM whose value differs from the prepared one
  joins the concurrent-skip list (AB5). After the forecast upsert, upsert the decisions of the RM
  whose month-M row was returned (D-4), with one statement (`INSERT … ON CONFLICT
  (rm_id, year, month) DO UPDATE`, rows passed with `unnest`; no `await` per row, D09). The
  update never sets `previous_model` (BR3 freeze).
- N6 (T4b): Present: `settingResponse` spreads the Prisma row (`settings.service.ts:95-98`), so a new
  Decimal column leaves the API as a string, and the web parses every settings response with
  `ResponseForecastSettingSchema` (`apps/web/src/features/forecast/settings/settings.service.ts:100-115`).
  Change: map `auto_switch_margin` to a number in `settingResponse`, before the contract SHA, so the
  `fe` fork never sees a response its parser rejects. The request, persistence, and snapshot
  stay in T9.
- N7 (T7): golden set `model-switch-margin` per `docs/conventions/testing-policy.md` → Golden
  fixtures, in the shape of `apps/api/src/test/golden/model-safety-stock.json`. T7 copies the
  cases of `## Golden cases` below exactly; it computes no expected value from the code. Their
  subjects are two pure engine helpers that T7 adds: the window MAPE of one model (one-step
  points in, MAPE rounded to 2 decimals out) and the Auto pick (scores, previous model, margin,
  threshold in; chosen model and reason out). `approved_by` and `approved_on` are the person
  and date that approve the table in the start bundle; `change_reason` names the start bundle.
  A value that changes after the approval needs a new approval (T13). The PR needs the label
  `golden-fixture-approved`.
- N5 (T13): the model-history query key sits under `forecastRmKeys.all`
  (`apps/web/src/features/forecast/rm/rm.queries.ts:19`), so the existing run invalidation also
  refreshes an open dialog. The dialog reads the response with the `@erp/shared` DTO; no local
  mirror (FT02).


## Golden cases

The user approves these values in the start bundle (T13, N7). Values are computed by hand from
the rules. MAPE is in percent. Candidate order: SMA, MA3, WMA, SES, HOLT_WINTERS, LR, ETS,
THETA (`forecast.engine.ts:238-247`). A candidate not listed scores 20.00. Margin 2 and no
threshold unless a row says otherwise.

| ID | AC | Tags | Subject | Input | Steps | Expected |
|---|---|---|---|---|---|---|
| G1 | AC1 | normal | Auto pick | previous THETA; THETA 18.50, ETS 16.00 | 18.50 − 16.00 = 2.50 > 2 | ETS, `MARGIN` |
| G2 | AC2 | normal | Auto pick | previous THETA; THETA 17.20, ETS 16.00 | 1.20 ≤ 2 | THETA, `KEPT` |
| G3 | AC3 | boundary | Auto pick | previous THETA; THETA 18.00, ETS 16.00 | 2.00 is not > 2 | THETA, `KEPT` |
| G4 | AC4 | boundary | Auto pick | threshold 15; previous THETA; THETA 15.80, ETS 15.00 | 15.80 > 15, margin not checked | ETS, `THRESHOLD` |
| G5 | AC5 | boundary | Auto pick | threshold 15; previous THETA; THETA 15.00, ETS 14.00 | 15.00 is not > 15; 1.00 ≤ 2 | THETA, `KEPT` |
| G6 | AC6 | normal | Auto pick | no previous model; ETS 16.00 lowest | no previous model | ETS, `NEW` |
| G7 | AC7 | missing_data | Auto pick | no candidate has a MAPE; engine history [0, 0] | current fallback: 0 months with usage → LR | LINEAR_REGRESSION, `NO_MAPE` |
| G8 | AC8 | boundary | Auto pick | margin 0; previous THETA; THETA 10.00, SMA 10.00 | margin off; tie → first in order | SMA, `MARGIN_OFF` |
| G9 | AC24 | rounding | Auto pick | previous THETA; THETA raw 18.004, ETS raw 16.000 | round: 18.00 and 16.00; 2.00 is not > 2 | THETA, `KEPT`; stored 18.00 and 16.00 |
| G10 | – | large_value | Auto pick | threshold 999.99; previous THETA; THETA 1000.50, ETS 980.00, every other candidate 1200.00 | 1000.50 > 999.99; lowest is ETS | ETS, `THRESHOLD` |
| G11 | AC11 | normal | Window MAPE | 9 points (actual, forecast): 3 × (100, 150), then 6 × (100, 110) | keep the last 6 points: APE 10% each; mean 10 | 10.00 (not 23.33) |
| G12 | AC12 | missing_data | Window MAPE | last 6 points: (100, 110), (0, 50), (100, 120), (100, 130), (100, 140), (100, 150) | actual 0 has no APE; mean of 10, 20, 30, 40, 50 | 30.00 |
| G13 | AC27 | boundary | Window MAPE | 3 points (4 months of usage): (100, 90), (100, 120), (100, 130) | fewer than 6 points: mean of 10, 20, 30 | 20.00 |
| G14 | – | large_value | Window MAPE | 6 points, each (1,000,000,000, 1,250,000,000) | APE 25% each | 25.00 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus (main executor) | `feature/forecast-model-switch-margin` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/forecast-model-switch-margin.migration.test.ts`, `packages/shared/src/forecast/settings/`, `packages/shared/src/forecast/rm/rm-model-history.schema*.ts`, `packages/shared/src/enums.ts`; T4b only: `apps/api/src/modules/application/forecast/settings/settings.service.ts` (`settingResponse`) and `apps/api/src/test/forecast/settings/settings.service.contract.test.ts` (no route, flow §6.2) | `apps/web/`, other `apps/api/src/` paths |
| be | claude:opus | `feature/forecast-model-switch-margin-be` | `apps/api/src/lib/planning/forecast.engine.ts`, `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/modules/application/forecast/settings/settings.service.ts`, `apps/api/src/test/forecast/`, `apps/api/src/test/golden/model-switch-margin.*`, and (added 2026-11-30 during T7, L148) the expected folder list in `apps/api/src/test/arch/golden-fixtures.arch.test.ts:261`; after the contract SHA, the contract paths above (solo) | `apps/web/` |
| fe | claude:sonnet | `feature/forecast-model-switch-margin-fe` | `apps/web/src/features/forecast/rm/`, `apps/web/src/features/forecast/settings/components/`, `apps/web/src/test/forecast/rm/`, `apps/web/src/test/forecast/settings/`; added 2026-11-30 after T15: `apps/web/src/features/forecast/model-label.ts` and `apps/web/src/test/forecast/model-label.test.ts` (model name helper for the dialog); added after CODE fe r1 F7: `formatPercent` in `apps/web/src/lib/utils/index.ts` and its test | `apps/api/`, `packages/` |
| docs | orchestrator (claude:opus, this session) | `feature/forecast-model-switch-margin`, after the tracks merge | `docs/modules/forecast/model-switch-margin/`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (kujangga) | `feature/forecast-model-switch-margin`, after the records commit | `docs/qa/2026-11-30-forecast-model-switch-margin.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-30)
- Golden fixture approver: `kujangga`, 2026-11-30 (start bundle approved G1–G14 as written; N7)
- Transport: `orca` (Orca 1.4.283; this session is an Orca terminal)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol`, effort `high`
- Main executor (contract; solo: also runs `be`): `claude:opus`
- Parallel executors: `be = claude:opus; fe = claude:sonnet`
- Code reviewer: `codex:gpt-6.1-sol`, effort `medium`; fallback `antigravity:gemini-4-neon-high`
- Review cap: `5` (Full)
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=kujangga; ARC=kujangga; BE=kujangga; FE=kujangga; QA=kujangga`
- QA report: `docs/qa/2026-11-30-forecast-model-switch-margin.md`
- Contract SHA: `63ba60560` (T4a `ef6596be3` + T4b `63ba60560`)
- Fork SHA (track worktrees start here): `63ba60560`
- Base commit: `23d09a2a4` (approved plan commit)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):
  Postgres `127.0.0.1:55440` (Docker `erp-pos-demo-postgres-1`, user `erp`); Redis test `127.0.0.1:6380` (Docker `erp-test-redis`, no persistence).
  - contract (this worktree `sevengill`): dev `flamboyan_msm_contract` (`REDIS_DB` 11), test `flamboyan_msm_contract_test` (`REDIS_DB` 13); no API or Vite port.
  - be (`msm-be` worktree, after the contract SHA): dev `flamboyan_msm_be` (`REDIS_DB` 12), test `flamboyan_msm_be_test` (`REDIS_DB` 14); no API or Vite port.
  - fe (`msm-fe` worktree): Vitest only; no database and no Redis.
  - O7 full suite: the orchestrator reuses the `be` slot after the track settles; the parallel run uses `REDIS_DB` 1–4 on 6380.

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `cc53a2c39` | `feature-discovery` Definition of Ready | pass | README → Coverage, Ready |
| review-DESIGN | r1 | codex:gpt-6.1-sol (high, orca) | `bb0caecc0` | Orca worker `ctx_a5bfaae9f237`; review worktree clean before and after | REVISE, 1 high, 7 medium open → fixed in `d390e0b16` | `docs/reviews/2026-11-30-forecast-model-switch-margin-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6.1-sol (high, orca) | `091f48f73` | Orca worker `ctx_b70f38d5f487`; clean before and after | REVISE, 2 medium open → fixed in `5ad9ca2db` | `docs/reviews/2026-11-30-forecast-model-switch-margin-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6.1-sol (high, orca) | `5ad9ca2db` | Orca worker `ctx_ba3811ca8953`; clean before and after | REVISE, 1 medium open → fixed in `69eb3eb44` | `docs/reviews/2026-11-30-forecast-model-switch-margin-design-r3.md` |
| review-DESIGN | r4 | codex:gpt-6.1-sol (high, orca) | `69eb3eb44` | Orca worker `ctx_d37b7269dea6`; clean before and after | APPROVED, 0 open | `docs/reviews/2026-11-30-forecast-model-switch-margin-design-r4.md` |
| self-review ARC | – | claude:claude-opus-5-5 | `69eb3eb44` → plan commit | `feature-plan` checklist | pass | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; AC1–AC29 and AB1–AB5 map to T7–T10, T14, T15 Verifications, BR1–BR13 to T7–T10 and T21; no `fe` task before T6; no shared path between tracks; no §6.3 wiring file touched (no new route folder or permission key). Note: AC1–AC10 show on the existing Model label and MAPE cells, which do not change; their screen check is QA black box (T20) |
| review-PLAN | r1 | codex:gpt-6.1-sol (high, orca) | `0bc326627` | Orca worker `ctx_8e7b5092b640`; clean before and after | REVISE, 4 medium open → fixed in `473bd41d2` | `docs/reviews/2026-11-30-forecast-model-switch-margin-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6.1-sol (high, orca) | `473bd41d2` | Orca worker `ctx_5cb417e0d67c`; clean before and after | REVISE, 1 medium open → fixed in `abea4e4fa` | `docs/reviews/2026-11-30-forecast-model-switch-margin-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6.1-sol (high, orca) | `abea4e4fa` | Orca worker `ctx_5ca3680fbd18`; clean before and after | APPROVED, 0 open | `docs/reviews/2026-11-30-forecast-model-switch-margin-plan-r3.md` |
| start-bundle | – | user | `3b8654f27` | start bundle: docs + plan + mode + golden G1–G14 | approved; mode 1; golden approver kujangga | this plan → Execution Context |
| readiness | O3 | claude:opus (orca, Claude Code 2.1.332, Orca 1.4.283) | `23d09a2a4` | worker probe in `msm-probe-opus` (throwaway branch) | pass: file, bun 1.4.5, pg_isready 55440, Redis 6380 PONG, two commits, `worker_done`; worktree removed | Orca `ctx_d77242ec2d11` |
| readiness | O3 | claude:sonnet (orca, Claude Code 2.1.332, Orca 1.4.283) | `23d09a2a4` | worker probe in `msm-probe-sonnet` (throwaway branch) | pass: same steps; worktree removed | Orca `ctx_e4809d197c03` |
| readiness | O3 | antigravity:gemini-4-neon-high (orca, AGY 1.5.20) | `23d09a2a4` | read-only reviewer probe in `msm-review` | pass: `worker_done` with verdict line; `git status` empty before and after | Orca `ctx_cbd10a4f67ff` |
| readiness | O3 | codex:gpt-6.1-sol (orca, Codex 0.172.0) | – | used for DESIGN r1–r4 and PLAN r1–r3 | pass: every round returned a parsable verdict; review worktree clean | review files |
| readiness | O3 | orchestrator | `23d09a2a4` | Docker Redis `erp-test-redis` on 6380 started (user approved); 4 track databases created from `template0` with locale C (the container's `template1` has an unknown collation version); contract env written; `migrate deploy` on both contract databases; `prisma generate`; `apps/api` build; scoped tests 39 pass | pass | this plan → Environment per track |
| task | T4a phase A | claude:opus (orca `ctx_e6d6f5cbf245`) | `a958d85ef` → uncommitted | schema edit; `prisma validate` | checkpoint; schema valid | report in Orca; `prisma format` run on a copy only (L182) |
| migration | T4a | orchestrator | uncommitted | `prisma migrate diff --from-config-datasource --to-schema` (non-interactive, L085) into `20261130080058_forecast_model_switch_margin` | 0; SQL had 3 unintended `DROP INDEX` | `/tmp/forecast-model-switch-margin/` |
| task | T4a | claude:opus (orca `ctx_18026ac63f6c`) | `a958d85ef` → `ef6596be3` | migrate deploy dev and test, migrate status, generate, `test:migration`, shared test and gate, `check:parity` + `MANUAL` mutation, turbo typecheck api and web | pass; `test:migration` exit 1 with the new file 13/13 and 8 failures outside T4a (5 DB-name guards that want `flamboyan_test` or the CI database; 3 expect SQLSTATE 23001 where the Postgres 16.15 container returns 23503), rerun by the orchestrator | RED → GREEN migration 8 → 13 pass, shared 2 files → 89 pass; process slip: one RED run was piped, then rerun unpiped |
| task | T4b | claude:opus (orca `ctx_874878dd6346`) | `ef6596be3` → `63ba60560` | contract test; turbo typecheck api and web | pass; orchestrator reran the contract test (4 pass) and the shared tests (89 pass) | RED: `auto_switch_margin` Decimal string rejected; GREEN: 2 as a number |
| hand-off | T6 | orchestrator | `63ba60560` | contract SHA recorded | contract-locked (solo) | this plan → Execution Context |
| task | T13 | claude:sonnet (orca `ctx_e9ea6c42024c`) | `63ba60560` → `719924a0d` (fe) | test:logic rm.service, rm.queries, use.rm; web typecheck; check:conventions | pass; orchestrator reran the three files (67 pass) and read the tests (exact apiFetch path, shared parse, slug encoding, key under forecastRmKeys.all) | RED 9 fail → GREEN 67 pass |
| task | T14 | claude:sonnet (orca `ctx_837eed661888`) | `719924a0d` → `627c36200` (fe) | web gate; test:ui forecast/settings; typecheck | pass (worker: gate 4112 tests, test:ui 235); orchestrator read the diff against ui.md | RED 9 fail → GREEN. Deviations: the worker did not read every REQUIRED SKILL in full (CODE review checks it); the history diff uses the existing em-dash placeholder "—" (ui.md says "–"; T18 aligns the doc) |
| task | T15 | claude:sonnet (orca `ctx_a1407dbfc91f`) | `627c36200` → `0098dd292` (fe) | test:ui dialog and columns; test:ui forecast/rm; typecheck; check:parity; check:arch; check:conventions | pass (worker: 48 in the two files, 253 in forecast/rm); orchestrator read the diff against ui.md | RED → GREEN. Accepted with one orchestrator finding: the dialog strips "Model · " with a regex because `model-label.ts` was outside the fe ownership (plan gap); ownership extended, fix dispatched with T16 |
| task | T7 | claude:opus (orca `ctx_bd8372b75de9`) | `63ba60560` → `60f00b2a4`, `a9bcd3b96` (be) | engine and golden tests; check:arch; check:golden; check:conventions; API typecheck (8 GB heap, L067) | pass; orchestrator reran engine + golden (77 pass), read the golden JSON (G1–G14, approver kujangga 2026-11-30, all required tags) and `check:golden` ok | RED (missing exports, then 13 fails) → GREEN 77; worker asked for the golden folder arch list (plan gap, L148), ownership extended |
| fix | O-1 | claude:sonnet (orca `ctx_42926bea21ad`) | `0098dd292` → `b1c027b97` (fe) | test:logic model-label | pass | `formatForecastModelName` helper replaces the regex strip |
| self-review FE | T16 | claude:sonnet (orca `ctx_42926bea21ad`) | `b1c027b97` → `ae245614f` (fe) | frontend-security-review over `63ba60560..HEAD`; gate; test:ui forecast; verify-greps; check:parity | checkpoint; 2 low findings (F1 accepted: `fetchQuery` in a test; F2 rejected: pre-existing cache cleanup, follow-up) | `docs/reviews/2026-11-30-forecast-model-switch-margin-fe-security.md` |
| continuation | fe | claude:sonnet (orca `ctx_261c30bf6bdc`) | `ae245614f` → `a1f5a1912`, `3e61bb4b5` (fe) | gate; test:ui forecast; verify-greps --include-ui; check:parity | succeeded; fe track settled; evidence `Status: PASS` | F1 fixed; F2 follow-up (pre-existing cache cleanup in `removePersonalCaches`) |
| review-CODE fe | r1 | codex:gpt-6.1-sol (medium, orca `ctx_4fd3bceb5a63`) | `3e61bb4b5` | diff `63ba60560..3e61bb4b5 -- apps/web/`; review worktree clean | REVISE, 2 medium + 6 low; F1–F7 accepted, F8 rejected | `docs/reviews/2026-11-30-forecast-model-switch-margin-code-fe-r1.md` |
| fix | fe CODE r1 | claude:sonnet (orca `ctx_5009cc568081`) | `3e61bb4b5` → `7e2fcbaa1` (fe) | gate; test:ui forecast; verify-greps; check:parity | succeeded | F1–F7 fixed; RED → GREEN for F1 and F7 |
| review-CODE fe | r2 | codex:gpt-6.1-sol (medium, orca) | `7e2fcbaa1` | delta `3e61bb4b5..7e2fcbaa1`; review worktree clean | APPROVED, 0 open; fe track code review gate closed | `docs/reviews/2026-11-30-forecast-model-switch-margin-code-fe-r2.md` |
| task | T8 | claude:opus (orca `ctx_359a5e5d783c`) | `a9bcd3b96` → `544fd1ea7` (be) | run shared test; API gate; 4 mutation checks; T09 review; `EXPLAIN ANALYZE` 1 and 500 RM | pass; orchestrator reran the file (38 pass) | RED 18 fail → GREEN 38; EXPLAIN 0.101 ms (1 RM), 1.402 ms (500 RM), index scans on the decision unique key and `rm_forecasts_rm_id_month_year_key`; gap: T09 helper missing |
| finding | O2 (orchestrator, from the T8 report) | – | `544fd1ea7` | – | accepted: decision MAPE columns Decimal(9,2) overflow at ≥ 10,000,000% and fail the run chunk; new task T8b widens them to Decimal(14,2) with a new migration (D01: `20261130080058` is applied) | data.md updates in T18 |
| finding | O1 (worker, from the T8 report) | – | `544fd1ea7` | – | accepted as a low risk: a targeted run whose previous model changed between read and lock takes the existing concurrent-skip path and its NotFoundError text; follow-up | – |
| task | T8b | claude:opus (orca `ctx_b7b42b8956a8`, `ctx_3a3b7c0242e6`) + orchestrator (`migrate diff`) | `544fd1ea7` → `9cca54b0f` (be) | phase A schema; `migrate diff` into `20261130084623_forecast_model_decision_mape_width`; phase B: 3 unintended `DROP INDEX` removed, deploy dev and test, migration test extended | pass; migration test RED (22003) → GREEN 15; `test:migration` 8 known failures only | decision MAPE columns Decimal(14,2) |
| task | T9 | claude:opus (orca `ctx_3a3b7c0242e6`) | `9cca54b0f` → `0217a02a3` (be) | settings service and routes tests; API typecheck; conventions | pass; orchestrator reran the three settings files | RED 6 fail → GREEN 90; mutation checks AB1, AB2 failed as expected and were restored (the AB1 mutation touched `settings.route.ts` outside the be ownership, restored byte for byte); `model_decisions_since` no longer in the settings response. Deviations: one python edit instead of Edit; one RED run piped, rerun unpiped |
| task | T10 | claude:opus (orca `ctx_5ce55996d3d8`) | `0217a02a3` → `97e938bac` (be) | route tests; API typecheck; conventions; arch; EXPLAIN | pass; orchestrator reran the file (9 pass) | RED 8 fail → GREEN 9; 401 cannot fail first (app-level `authenticate` on `/api/app/*`), mutation checks on the soft-delete 404 and the cap of 36 instead; EXPLAIN 0.036 ms backward index scan, no sort; gap: T09 helper missing |
| self-review BE | T11 | claude:opus (orca `ctx_1e0d16bd7ea7`) | `97e938bac` → `91ac51170` (be) | backend-security-review over `63ba60560..97e938bac`; API gate; forecast tests (1827 pass); shared tests (2115 pass); check:parity | checkpoint; 4 low: F1 pre-existing response fields (follow-up), F2 = O1 accepted, F3 T09 gap accepted, F4 pre-existing `rm_forecasts.mape` width (follow-up) | `docs/reviews/2026-11-30-forecast-model-switch-margin-be-security.md` |
| continuation | be | claude:opus (orca `ctx_00fa53756f89`) | `91ac51170` → `1c87e9fa5` (be) | API gate; check:parity | succeeded; be track settled; evidence `Status: PASS` | F1 and F4 follow-ups, F2 and F3 accepted |
| review-CODE be | r1 (slices A, B1, B2) | codex:gpt-6.1-sol (medium, orca) | `1c87e9fa5` | three parallel slices of ≤ 8 files; review worktree clean | APPROVED ×3, 0 open; be track code review gate closed | `docs/reviews/2026-11-30-forecast-model-switch-margin-code-be-{A,B1,B2}-r1.md` |
| integration | O7 | orchestrator | `d09556b28` → `0a66039b0` (be), `0ea896ea6` (fe) | `git merge --no-ff` of both tracks | no conflict | – |
| task | T18 | orchestrator (docs track) | `0ea896ea6` → records commit | module docs `implemented`, AC "Covered by" with test files, data.md Decimal(14,2) (T8b), ui.md "—" placeholder (T14), PRD row `qa`, Postman folder "Model switch margin" (3 requests); `bun run --cwd apps/api postman:validate` | pass | Postman diff additions only (re-serialized with ASCII escapes) |
| hand-off | T19 | orchestrator | records commit | next QA (kujangga, solo) | – | – |
| fix | fe evidence | claude:sonnet (orca `ctx_0c83a1ff6d30`) | `3e61bb4b5`… → `3feb59263` (fe), merged `7aa649447` | add the `Remediation:` line that `check:security` reads | succeeded | – |
| baseline | O7 | orchestrator | `7aa649447` | check:bun; API gate; shared gate; full API suite (parallel, 4 workers; `.env.test` on Postgres 5432 `flamboyan_msm_full_test` because the runner requires port 5432); test:migration; check:parity --strict; check:golden; check:security; API build; web gate; web test:ui; web build; verify-greps | pass except: full suite 8517/8518 (1 environment failure: `parallel-redis-isolation` needs a shared Redis on 6379, none on this machine); test:migration 358/366 (8 known environment failures: 5 DB-name guards, 3 SQLSTATE 23001 on Postgres 16.15) | `security-quality: PASS (74 changed files, 2 security scope(s))`; logs in `/tmp/forecast-model-switch-margin/verify/` |
| review-CODE branch | r1 (S1, S2) | codex:gpt-6.1-sol (medium, orca) | `4c9c11273` | whole-branch slices: contract seam, data and records docs | APPROVED ×2; 3 low docs findings fixed by the orchestrator (docs track) | `docs/reviews/2026-11-30-forecast-model-switch-margin-code-branch-{S1,S2}-r1.md` |
| closeout | lessons | QA, Codex | `5d591de2c` | Compare migration results on PostgreSQL 16.15 and 17.12 with the merge base. Check T10 RED and application middleware order. | L358 and L359 recorded. Lessons check passed with existing index-gap warnings. | Earlier lessons L356 and L357 cover discovery and design. |
| task | T20 | QA, Codex | `50427c3ac` | Queue RM and FG runs through HTTP. Check settings, history, thresholds, manual choice, freeze, cutoff, and both race cases. | BB1–BB34 pass. All G1–G14 and 101 focused component tests pass. | [QA report](../qa/2026-11-30-forecast-model-switch-margin.md#black-box). Owner black-box sign-off pending. |
| task | T21 | QA, Codex | `50427c3ac` | Inspect BR1–BR13 in the service, engine, settings, route, and dialog. Read both security records and all final CODE slices. | WB1–WB13 pass. No new high or medium feature finding. | See the QA report for the three baseline migration failures and the existing job-status follow-up. |
| self-review QA | T22 | QA, Codex | `50427c3ac` | Match every AC, AB and BR to evidence. Check the severity and disposition of findings and the solo sign-off state. | Coverage complete. Independent final review requested on the report and this ledger row. | Final verdict and T23 hand-off follow the review. |
| review-QA final | T22 r1 | antigravity:gemini-4-neon (high, Orca `ctx_c4e21e487d29`) | `a0afd0a6e` | Integrated diff from `248b98294`, CODE records, security, report and ledger. | APPROVED. Five low documentation findings accepted. | [QA final r1](../reviews/2026-11-30-forecast-model-switch-margin-qa-final-r1.md). The next round checks the corrected delta. |
| fix | QA r1 F1–F5 | QA and ARC records, solo | `a0afd0a6e` → corrections commit | Check the original-worktree preview, four source lines, save label, diagram punctuation and three HTTP poll observations. | Corrected. The same transient status reproduced on the merge base. HTTPS fetch confirmed the cached main SHA. | No new lesson. L180 already covers diagram punctuation. The remaining corrections align wording and evidence. |
| review-QA final | T22 r2 | antigravity:gemini-4-neon (high, Orca `ctx_cb03a30beaa0`) | `ab75616d3` | Independent CODE delta on the report corrections, module UI and flow, and round-one dispositions. | APPROVED. All five findings closed, zero new findings. | [QA final r2](../reviews/2026-11-30-forecast-model-switch-margin-qa-final-r2.md). Human black-box sign-off pending. |
| verification | local closeout | QA, Codex | `ab75616d3` | API, shared and web gates, web UI and build, existing isolated workers, full migrations. | Parallel API 8,518/8,518. Web logic 4,123/4,123 and UI 3,108/3,108. Full migrations 440 pass, three baseline failures and three existing skips. | The extra serial run lost its Redis connection and passed 8,516/8,518. Both affected files passed 95/95 after restoring the binding. See the local `close-*.log` files. |
| hand-off | T23 pending | QA to kujangga, solo | `ab75616d3` | Owner preview, settings history, manual and automatic RM decisions, and FG visibility. | Awaiting owner black-box sign-off. The PRD stays at `qa`. The three baseline migration failures block the full gate. | Follow [Owner check and sign-off](../qa/2026-11-30-forecast-model-switch-margin.md#owner-check-and-sign-off). Local hand-off only, as requested. |
| sign-off | T23 owner black box | kujangga, solo | `cfcdafdb1` | Owner response, 2026-11-30: “Black box OK: ya.” | Feature acceptance PASS. Release sign-off blocked by Q1. | [Six verified RESTRICT constraints and three baseline test corrections](../qa/2026-11-30-forecast-model-switch-margin.md#restricted-delete-investigation-q1). Full CI-version migration suite: 440 pass, 3 fail, 3 skip. |
| integration | Q1 | QA, Codex | `180ae2a3c` → `0b552732e` | Fast-forward the clean feature checkout to the verified patch. Compare its three-file diff against `788d96b9c`. | Exact match. | Q1 root cause and guard are recorded in L358. |
| verification | Q1 | QA, Codex | `0b552732e` | On the feature branch, run the focused migration files and `bun run test:migration` on PostgreSQL 16.15. | Focused 27/27. Full exit 0, 443 pass, zero failures, three existing purchase index-plan skips. | [Integrated verification](../qa/2026-11-30-forecast-model-switch-margin.md#integration-and-verification-on-the-feature-branch). |
| sign-off | T23 local QA closure | kujangga, solo | `0b552732e` | Owner approved local integration and closure after black-box acceptance. | QA PASS. PRD implemented. Q1 closed. | Q2–Q5 remain low follow-ups. Stop before push. Lessons: L356, L357, L358 and L359. |
| review-QA final | T23 integration delta | antigravity:gemini-4-neon (high, Orca `ctx_8bf15a4f52db`) | `e3cd1d5cb` | Review the migration tests, PRD status, QA sign-off and integrated evidence. | APPROVED. Zero findings. Ready for PR. | [Final integration review](../reviews/2026-12-01-forecast-model-switch-margin-qa-final-r3.md). Local hand-off only. |
| back-merge | staging | orchestrator | `chore/back-merge-model-switch-margin` | Merge `origin/main` (PR #624) into `staging`. | Conflict only in `docs/lessons/README.md`. | Staging already used L356–L366. Lessons L356, L357, L358 and L359 became L367, L368, L369 and L370 on staging. Earlier rows keep the old numbers. |
