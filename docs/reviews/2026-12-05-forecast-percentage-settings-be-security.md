# Backend security review: forecast percentage settings (track be)

Scope: apps/api/src/modules/application/forecast, apps/api/src/lib/planning, apps/api (track diff `git diff 8bf6b5621..HEAD -- apps/api`)
Skill: backend-security-review
Diff: `8bf6b5621..f1e34eda7` (tasks T7–T11: `2ef85bee5`, `e8f2aafe0`, `971fd7432`, `ecf4cec1b`, `f1e34eda7`), branch `feature/forecast-percentage-settings-be`
Findings: one 🟡 (F1, API3/H04, fixed in `cbcf7254e`). No 🔴.
Remediation: F1 accepted and fixed in `cbcf7254e` (`fix(forecast): map the settings response to the contract keys`). `settingResponse` now builds the response from an explicit field list, with no spread of the row. The route test `GET, PUT, and PUT /horizon answer exactly the keys of the contract` pins the key set of the three responses to `ResponseForecastSettingSchema`. Failing run before the fix: 8 extra keys (`id`, `use_size_calc_default`, six flat `warehouse_safety_*` columns). Run after the fix: pass.
Re-review: BE continuation launch after `cbcf7254e`. Re-read `settingResponse` (`settings.service.ts:117-153`): the fields are `forecast_method`, `use_lead_time`, `sales_history_months`, `safety_window_months`, `fg_forecast_active`, `outlet_service_level`, `warehouse_safety_stock_percentage`, `warehouse_safety`, `fg_horizon_months`, `auto_selection_metric`, `auto_mape_threshold`, `auto_switch_margin`, `updated_by`, `updated_at`. This list equals the keys of `ResponseForecastSettingSchema` and no row spread remains. Callers: `getGlobalSettings`, `updateForecastHorizon`, `updateGlobalSettings` (the three routes `GET /`, `PUT /horizon`, `PUT /`). Track checks after the fix: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (74 arch tests pass, `tsc --noEmit`); `bun run --cwd apps/api test src/test/forecast src/test/reports src/test/outlet src/test/golden src/test/migration/forecast-warehouse-safety-scopes.test.ts` exit 0, 2379 pass, 0 fail, 141 files (one more than the first run: the new key-set test); `bun run check:parity` exit 0, 0 error, 0 warn. Scan: `bun run check:security -- --base 1e34df32b1fffd5933beb50d48bacf203de9702b --head HEAD` exit 0, `security-quality: PASS (48 changed files, 1 security scope(s))` (base from the local `origin/main` ref, not fetched in this launch). No other finding changed.
Status: PASS

Review basis: production source of the diff and the routes of the touched module. Test files were read for the T02, T07, and T11 checks. `bun run check:security` was not run in the first launch: under the `orchestrator` the O7 step runs it and reads the evidence file.

Routes reviewed: 16 (all routes in `settings/settings.route.ts`). The diff changes the behavior of `GET /`, `PUT /`, `PUT /horizon`, and `GET /history`. The diff also changes the shared read path of the Forecast FG list, detail, export, report, Recipe BOM, and Forecast RM routes. No route file changed.

- `GET /` — `requireAnyPerm("forecast:read", "forecast:rm:read")`
- `PUT /` — `requirePerm("forecast:settings")`, then `validate("json", RequestForecastSettingSchema)`
- `PUT /horizon` — `requirePerm("forecast:horizon-settings")`, then `validate("json", …)`
- `GET /groups`, `GET /groups/:id`, `GET /fg-options`, `GET /percentages`, `GET /history`, `POST /groups/bootstrap-preview` — `forecast:read`
- `POST /groups`, `PUT /groups/:id`, `DELETE /groups/:id`, `POST /groups/bootstrap-confirm`, `PUT /percentages` — `forecast:settings` (`PUT /groups/:id` also accepts the acuan and edar keys, existing)
- `POST /history/clear` — `forecast:history-clear`

## 🔴 Must fix

None.

## 🟡 Should fix

1. **FIXED in `cbcf7254e`. `apps/api/src/modules/application/forecast/settings/settings.service.ts:139-142` — `settingResponse` spreads the whole database row into the response (H04, API3, sec:BSEC004 not fired).**
   `const { model_decisions_since: _internal, ...visible } = row` removes one column only. `...visible` then copies every other column of the Prisma row. The TypeScript type of the parameter does not limit the runtime object, because `after` and `loadSetting` pass the full row.
   Evidence [Pasti]: a probe of `getGlobalSettings()` against the test database returned these keys: `id`, `use_size_calc_default`, and the six flat columns `warehouse_safety_top6_percentage`, `…_sales_window_months`, `…_application_months`, `warehouse_safety_others_percentage`, `…_sales_window_months`, `…_application_months`. None of them is in `ResponseForecastSettingSchema`.
   The six flat columns are new in this track. They duplicate the `warehouse_safety` object, so the same value has two wire names, and the FE can bind to the undeclared one. `id` and `use_size_calc_default` already leaked before this track.
   Risk: the values are not secret. The risk is a future column (for example a token or an internal flag) that leaks by default with no review. A reader (`forecast:read` or `forecast:rm:read`) also sees fields the contract does not own.
   Fix: build the response from an explicit field list instead of `...visible`. List `forecast_method`, `use_lead_time`, `sales_history_months`, `safety_window_months`, `fg_forecast_active`, `outlet_service_level`, `fg_horizon_months`, `auto_selection_metric`, `auto_mape_threshold`, `auto_switch_margin`, `updated_by`, `updated_at`, plus the computed `warehouse_safety` and `warehouse_safety_stock_percentage`. Add a route test that asserts the exact key set of `GET /` and `PUT /` (extend the existing `model_decisions_since` test at `settings.routes.test.ts:727`). If `use_size_calc_default` is part of the contract, add it to `ResponseForecastSettingSchema` first. Keep this out of scope if ARC rules that the contract keeps `id`; then record the rejection with evidence.

## Notes (🟢, no action required before merge)

- AB3 (old client body) is not testable yet. Phase 2 of the contract keeps `warehouse_safety_stock_percentage` accepted and ignored, and `warehouse_safety` optional (`settings.schema.ts:53-55`). A stale client therefore gets 200 and the scopes stay unchanged. The 422 `warehouse_safety` required behavior of AB3 arrives with T19/T21. T21 must add the AB3 test. The abuse table of the module README still says "planned" for AB1, AB2, AB4; their tests exist (see the walk). Update the Status column in the SA/ARC pass.
- The Need Produce sort now reads up to the longest scope window (max 12 months) of issuance per batch instead of 1 month (`forecast.read.shared.ts:323`). The candidate count is capped at 50,000 (`:318`), the batches hold 1,000 FG, and the read is one query per batch, not per row. That is bounded work with a 12× larger issuance row count per batch at the cap. A hard `statement_timeout` does not exist (S22, known gap).
- `GET /` is a read route that upserts the singleton row when it is missing (`loadSetting`, pre-existing). It writes defaults only, so it is not an escalation.

## Checked

- Authorization (S01, S05): both settings PUT routes are gated as the first middleware: `PUT /` by `forecast:settings` (`settings.route.ts:42`), `PUT /horizon` by `forecast:horizon-settings` (`:49`) [Pasti]. The diff adds no route and no key. Route tests cover 401, 403 for a reader, for `forecast:settings` alone on the horizon route, and for an RM reader (`settings.routes.test.ts:216-237`, `405-408`, `531-536`) [Pasti]. A system position passes the checks as designed.
- Actor (S10): `updated_by` and the history `actor_email` come from `c.get("user")` through `getActorEmail`. The request schema carries no actor, timestamp, id, or version field [Pasti].
- Input (H02, H03): `PUT /` goes through `validate("json", RequestForecastSettingSchema)` (`settings.route.ts:43`); the controller reads `getValidated`; no `c.req.json()`, no `z.coerce` [Pasti]. Each scope field is checked in `@erp/shared`: percentage in the list 0, 10 … 70; sales window and application months are integers 1–12 (`settings.schema.ts:13-33`). Out-of-range values return 422 (AB1, `settings.routes.test.ts:510-524`) [Pasti]. Unknown keys are stripped, not stored. A direct database write is also refused by the six `fs_wsafety_*` CHECK constraints (migration `20261205063321`, test `settings.routes.test.ts:543`, `forecast-warehouse-safety-scopes.test.ts`) [Pasti].
- SQL (D04, D05, BSEC003): the diff adds three raw statements and all are tagged templates with no interpolation or only bound values: the singleton `INSERT … ON CONFLICT DO NOTHING` and `SELECT … FOR UPDATE` (`settings.service.ts:251-252`), the rank query `loadForecastGroupRanks` and `groupSalesJoin` (`forecast.safety-scope.shared.ts:42-80`, `year` and `month` bound), and the Need Produce candidate query (`forecast.read.shared.ts:205-216`, `sourceSql` is built from `Prisma.sql` with bound search and status values) [Pasti]. A grep of the added lines finds no `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw`, `any`, or `c.req.json` [Pasti]. The new `LEFT JOIN finish_good_forecast_params` joins on its primary key `fg_id`, so it cannot duplicate candidate rows [Pasti].
- Row lock and race (D12, D14, T07, L168): `updateGlobalSettings` runs in one `prisma.$transaction`. It creates the singleton if missing, locks it with `FOR UPDATE`, then reads the before image, updates, and writes the history row. Two writers serialize on the row, so each history `before` equals the previous `after`, and `listHistory` orders by the history `id` (the insert order) (`settings.service.ts:245-313`, `:1404`) [Pasti]. The old P2002 retry is gone because `ON CONFLICT DO NOTHING` replaces it [Pasti]. Tests: held-lock parallel PUTs (AB4/AC20, `settings.routes.test.ts:606`) and parallel PUTs on an empty table (AC28, `:658`) [Pasti]. Every path that writes `forecast_settings` is `updateGlobalSettings`, `updateForecastHorizon` (a single-row upsert that takes the same row lock and writes no scope column), and the lazy create in `loadSetting`; no path writes the scope columns outside the lock [Pasti]. The settings row is the only lock this transaction takes, and `FOR SHARE` readers elsewhere (`role.service.ts`, `rm-write-eligibility.shared.ts`, `rm-issuance-mode.shared.ts`) take no second lock on it, so no lock-order cycle exists [Kemungkinan Besar].
- Data exposure in history (H04): the history `before` and `after` hold settings values only (no secret, no token). `ForecastConfigSnapshotSchema` marks `warehouse_safety` and the old percentage optional, so rows written before this change still parse and the list does not 500 (`history.schema.ts:21-30`) [Pasti]. Readers need `forecast:read`, as before. The `actor_email` field in history and `updated_by` in settings show an email to every reader. That is existing behavior, not a change of this diff.
- Activity log (S02, S03, S26): `PUT /` and `PUT /horizon` call `logActivity` after the service returns (`settings.controller.ts:42-55`). The messages carry no user text: the first is a fixed string, the second holds the validated integer `fg_horizon_months` [Pasti]. A 403 or 422 writes no log row (`settings.routes.test.ts:531-541`) [Pasti].
- N+1 (D09): the sort, BOM, and RM paths load the safety context once per request: one settings read, one rank query, one Toko load (`lazyForecastSafetyContext`, `loadForecastSafetyContext`). The BOM call, the RM planning batches, and the anchor-group preview share the context object. The per-row code reads `Map` values and `positiveSalesWindow` runs in memory. The only `await` in a loop runs per batch of 1,000 FG, not per row (existing pattern) [Pasti]. Tests pin one settings read per Forecast RM list, sorted list, and detail request (`rm-planning.read.test.ts:550`) and a given context that costs no settings read (`recipe-bom.shared.test.ts:564`) [Pasti]. The rank and Toko load counts have no statement-count test (T09 gap) [Kemungkinan Besar].
- Fraud and integrity (S11–S14): the PUT sets configuration only. It posts no stock, money, or document, so an idempotency key (S11) does not apply. A repeated identical PUT writes the same values and no second history row, because the snapshot compare skips an unchanged state [Pasti]. The numbers that drive stock planning are integer math with one rounding (`warehouseSafetyStock`), with no float step to a stored value [Pasti]. Scope, window, and months are read from the database only; the read routes accept no client-set scope or percentage [Pasti].
- Configuration, jobs, third parties (S04–S08, J04, C04, S21, S23): the diff adds no env variable, no dependency, no queue or job payload, no outbound call. The Outlet Sales read gets its service level as a parameter and keeps its file source [Pasti].
- Organization scope (S09): no tenant or deployment boundary is added or claimed [Pasti].
- Track checks: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, arch 74 tests pass, `tsc --noEmit`). `bun run --cwd apps/api test src/test/forecast src/test/reports src/test/outlet src/test/golden src/test/migration/forecast-warehouse-safety-scopes.test.ts` exit 0, 2378 pass, 0 fail, 141 files. `bun run check:parity` exit 0, 0 error, 0 warn.

## Coverage (owasp.md)

- Idempotency: n/a: the PUT sets configuration and posts no stock, money, or document; a repeat gives the same row and no extra history row.
- Race conditions: not found: checked the singleton create, the `FOR UPDATE` lock, the before and after chain, the other writers of `forecast_settings`, and the AB4 and AC28 tests.
- N+1: not found: hand review of the sort, the BOM projection, the RM planning batches, and the anchor-group preview; one context per request; no `await` per row (ERP has no statement-count helper, T09).
- A01 Access control / API1 / API5 / API7: not found: 2 settings PUT routes and 14 siblings gated; no id or slug in the changed paths; no outbound URL. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: no CORS, header, or body-limit change; no debug route.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no secret, key, or credential in the diff.
- A05 Injection: not found: tagged-template SQL only; sort order and scopes come from code, not from a request field; no user text in a log message or header.
- A06 Insecure design / API6: not found: abuse-case walk below; server-side scope resolution; CHECK constraints back the service checks. No rate-limit-worthy flow is added.
- A07 Authentication / API2: n/a: no auth, token, or session change; the route group keeps its PASETO check.
- A08 Data integrity: not found: the activity log and the history row run on every real change; the history stays append-only here (only the existing `history/clear` deletes, behind its own key).
- A09 Logging and alerting: not found: no secret in logs or history; no user text in the log messages. Alerting on 5xx and auth failures has no rule (gap, not part of this change).
- A10 Exceptional conditions: not found: errors go through `AppError` and `errorHandler`; old history rows still parse; no hand-thrown 500.
- API3 Object properties: found and fixed: F1 (response spread the full row; six new flat columns plus `id` and `use_size_calc_default`; fixed in `cbcf7254e`, key-set route test added). The request side is fine: bodies pass `validate`, with no client-set owner, status, or actor.
- API4 Resource consumption: not found: the new reads are bounded by the 50,000-row sort cap, 1,000-row batches, and the 12-month window maximum; the request schema has fixed-size fields only. Gap: no database `statement_timeout` (S22).
- API9 Inventory: not found: no public or integration route added.
- API10 Third-party APIs: n/a: no third-party call in the diff.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /api/app/forecast/settings | ok: no actor, id, or timestamp in the schema (S10) | ok: whole-row PUT, same result, no extra history row; parallel PUTs serialize (AB4, AC28) | ok: 401 and 403, no change, no log row (AB2) | n/a: one global row, no owner scope | ok: 422 and the DB CHECK refuse out-of-range values (AB1) | n/a: no posted record | n/a |
| PUT /api/app/forecast/settings/horizon | ok: `.strict()` schema refuses extra keys | ok: single-row upsert, idempotent | ok: 401 and 403; `forecast:settings` alone is refused | n/a | ok: 422 for 0, 13, 2.5, "6", null | n/a | n/a |
| PUT with only the old `warehouse_safety_stock_percentage` (AB3) | 🟡 not yet: accepted and ignored in phase 2; the 422 arrives with T21 | n/a | n/a | n/a | n/a | n/a | n/a |

AB1, AB2, and AB4 each have a test. AB3 gets its test in T21. No new abuse case needs a README row.
