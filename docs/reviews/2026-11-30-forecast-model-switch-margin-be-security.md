# Forecast Model Switch Margin Backend Security Review (checkpoint)

Scope: apps/api (forecast engine `src/lib/planning/forecast.engine.ts`, Forecast RM run `forecast/rm/internal/rm-forecast.run.shared.ts`, `GET /forecast/rm/:rm_slug/model-history`, Forecast Settings `settings.service.ts`, migration `20261130084623_forecast_model_decision_mape_width`) and packages/shared (`forecast/settings/settings.schema.ts`, `forecast/rm/rm-model-history.schema.ts`; no change in the reviewed range)
Skill: backend-security-review
Findings: F1 🟡 low settings response spreads the Prisma row (H04, S03, API3); F2 🟡 low targeted-run concurrent skip answers a misleading 404 (O1; E01, D14); F3 🟡 low T09 statement-count helper missing (T09, D09); F4 🟡 low pre-existing unbounded MAPE can overflow `rm_forecasts.mape` (S22, A10). No 🔴 finding.
Remediation: none. No code changed after the review. Dispositions (orchestrator): F1 follow-up, not fixed in this change (pre-existing; surgical change, AGENTS.md coding guideline 6); F2 (O1) accepted risk; F3 accepted gap (T09 helper missing); F4 deferred follow-up (pre-existing column).
Re-review: last track checks on `91ac51170` (code unchanged since `97e938bac`): API gate exit 0 (conventions 0 error 0 warn, arch 74 pass, `tsc --noEmit` clean), parity exit 0. Forecast tests 1827 pass and shared tests 2115 pass, both exit 0 on `97e938bac`. The `check:security` scan is not run in the worker; O7 runs it and records its output.
Status: PASS

Reviewed range: `git diff 63ba60560..HEAD -- apps/api packages/shared` (`HEAD` = `97e938bac`). The contract
files of `packages/shared` changed before `63ba60560` (contract lock `ef6596be3`). This review reads them as the wire
contract of the reviewed endpoints.

## Security Review — forecast model switch margin, track `be`

Routes reviewed: 42. Every registration has `requirePerm` or `requireAnyPerm` as its first middleware.

- `forecast/rm/rm-forecast.route.ts`: 25 routes. New: `GET /:rm_slug/model-history` →
  `requirePerm("forecast:rm:read")`, `validate("param", ParamForecastRmSchema)` (`rm-forecast.route.ts:248-253`).
  It is registered before `GET /:rm_slug`.
- `forecast/rm/run/run.route.ts`: 2 routes (`POST /` and `GET /:jobId`, `forecast:rm:run`). The route did not
  change; the run service behind it changed.
- `forecast/settings/settings.route.ts`: 15 routes. `PUT /` (`forecast:settings`) now saves
  `auto_switch_margin`. `GET /` (`forecast:read` or `forecast:rm:read`) and `PUT /horizon`
  (`forecast:horizon-settings`) return the same `settingResponse`.

### 🔴 Must fix

None.

### 🟡 Should fix

1. **F1 — `apps/api/src/modules/application/forecast/settings/settings.service.ts:98-104` — settings response
   spreads the Prisma row (H04, S03; OWASP API3)**
   `loadSetting` and the `PUT /horizon` upsert read the full `forecast_settings` row (`:155-160`).
   `settingResponse` removes only `model_decisions_since` and spreads the rest. Verified on
   `flamboyan_msm_be_test`: `GET /forecast/settings` returns `id` and `use_size_calc_default`. Neither field is in
   `ResponseForecastSettingSchema`. Both are non-sensitive and pre-existing. The new strip is a denylist, so the
   next column added to `forecast_settings` leaves the API by default, as `model_decisions_since` would have.
   Risk: low. No secret or actor field is in the row today. The response drifts from the contract.
   Proposed fix: build the response from an explicit field list, or return
   `ResponseForecastSettingSchema.parse({...})` (a Zod object drops unknown keys). Add one route test that asserts
   the exact key set of `GET /`, `PUT /`, and `PUT /horizon`. The web does not read `id` or
   `use_size_calc_default` (grep of `apps/web/src`), and its parser already drops them.
   Disposition: follow-up, not fixed in this change (orchestrator). `settingResponse` returned `id` and
   `use_size_calc_default` before this branch. The T9 change already removes the new `model_decisions_since`. The web
   parser strips unknown keys. A fix here changes pre-existing behavior outside the task (surgical change, AGENTS.md
   coding guideline 6). The follow-up keeps the proposed fix and the route test above.

2. **F2 (O1) — `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:571-573` —
   targeted run answers a misleading 404 when the previous model changed (E01, D14)**
   The re-read under the RM row lock (`:563-569`, AB5) adds an RM whose previous model changed to the
   concurrent-skip list. A targeted run then throws `NotFoundError("RM tidak ditemukan / tidak eligible forecast")`.
   The RM exists; a concurrent run changed its previous model. No data leaks and no state changes. The run rolls back
   its chunk. A global run lists the RM in `skipped_rms` (test "AB5: a decision of M−1 committed…").
   Risk: low. The planner sees a wrong reason and runs again.
   Proposed fix (optional): throw `ConflictError` (409) with "Model sebelumnya berubah oleh run lain. Jalankan ulang."
   for an RM that is in `changedRmIds`. Keep the 404 for a deleted RM.
   Disposition: accepted risk (orchestrator, T8 report O1). The plan reuses the existing skip path.

3. **F3 — T09 statement-count helper missing (T09, D09; repo gap)**
   The repo has no statement-count helper, so the N+1 check is a hand review. Compensating checks in this track:
   - `readRmPreviousModels` (`rm-forecast.run.shared.ts:278`): one `$queryRaw` for 1 RM and for 500 RM. A
     counting stub proves it (test "readRmPreviousModels (D09)").
   - `findChangedPreviousModels` (`:464`): one query per chunk of 500 RM, not one per row.
   - `upsertRmModelDecisions` (`:488`): one `INSERT … SELECT FROM unnest(…) ON CONFLICT` statement per chunk.
     No `await` in a loop.
   - `listModelHistory` (`model-history.service.ts`): two queries for any RM (`findFirst`, `findMany` with
     `take: 36`).
   - `EXPLAIN (ANALYZE, BUFFERS)` on the track test database. T8: 500 RM with 11,500 decisions, index scans on
     `rm_forecast_model_decisions_rm_id_year_month_key`. T10: backward index scan with Limit, 36 rows, no Sort,
     0.036 ms.
   Risk: low. A later edit can add a per-row query that no test counts.
   Proposed fix: a repo-wide statement-count helper (T09) in its own change. No change in this branch.
   Disposition: accepted gap (orchestrator): the T09 helper is missing; the compensating checks above apply.

4. **F4 — pre-existing — `apps/api/prisma/schema.prisma:2495` (`rm_forecasts.mape Decimal(12,4)`) and
   `rm-forecast.run.shared.ts:658,684` — an unbounded MAPE can overflow the column (S22; OWASP A10)**
   MAPE has no upper bound. A forecast far above a small actual (for example actual 1, forecast 1e8) gives an APE
   above 99,999,999.9999. Postgres then raises `numeric field overflow`, and the chunk transaction fails. The run
   writes no clamp. The 6-point window of the RM mode divides by at most 6 points instead of at most 13, so the same
   data can give a larger MAPE than before. The new decision columns (`DECIMAL(14,2)`, T8b) are wider than
   `rm_forecasts.mape`, so they add no earlier failure point. [Likely] for the mechanism; [Guessing] for how often
   real usage data reaches it.
   Risk: low. A data-driven run failure (availability), no integrity loss: the chunk rolls back.
   Proposed fix: before both writes, store `null` (or a documented cap) for a MAPE above the column maximum, and add
   a run test with one near-zero actual. Alternative: widen `rm_forecasts.mape`. Needs a design decision and a
   migration.
   Disposition: deferred follow-up (orchestrator). The `rm_forecasts.mape` column is pre-existing and outside this
   change.

### Coverage (owasp.md)
- Idempotency: n/a: no request posts stock, money, or a document. The RM run is a recompute: it upserts
  `rm_forecasts` and `rm_forecast_model_decisions` on the unique `(rm_id, year, month)`, so a repeat leaves one row
  (AC17, AB5). `PUT /forecast/settings` replaces one config row; a repeat leaves the same state and no extra history
  row (the snapshot compare).
- Race conditions: not found: checked. The chunk locks its RM rows `FOR UPDATE ORDER BY id`, reads the previous
  models again under the lock, and skips a changed RM (D14). The decision upsert sits in the same transaction.
  `ON CONFLICT` never sets `previous_model` (BR3 freeze). Tests: two AB5 cases (held lock, and a targeted run in
  parallel with a global run). F2 is the message of the skip, not a race.
- N+1: not found: hand review (gap F3). One query for the previous models of a run, one per chunk under the lock,
  one `unnest` upsert per chunk, two queries for the model history.
- A01 Access control / API1 / API5 / API7: not found: 42 routes gated (list above). The new read uses
  `forecast:rm:read`; tests 401, 403 (AB3), 404 for an unknown or soft-deleted RM (AB4), 422 for an empty or long
  slug. `PUT /forecast/settings` keeps `forecast:settings`; AB1 tests 403 for three tokens and an unchanged margin.
  The actor is the token email through the job payload. No outbound call. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: no CORS, header, body-limit, or route-surface change. No new env var.
- A03 Supply chain: n/a: no dependency change (no `package.json` or `bun.lock` in the range).
- A04 Cryptography: n/a: no secret, token, password, or key handling in the change.
- A05 Injection: not found: both new raw statements are tagged templates. Arrays go through `unnest(${…}::text[])`;
  enum casts apply to engine values, not user text. No `$queryRawUnsafe`, `$executeRawUnsafe`, or `Prisma.raw`. The
  slug goes to a Prisma `findFirst` filter. No log message, header, CSV, or sheet output changed.
- A06 Insecure design / API6: not found: the abuse-case walk is below. The margin comes from Forecast Settings and
  not from the run request (S10). The decision values come from the engine. CHECKs back the invariants: margin 0–100
  on both tables, MAPE not negative, concrete models only, month and year range (D13). AB1–AB5 each have a test.
- A07 Authentication / API2: n/a: no change to login, tokens, or credential types; the new route sits under
  `/api/app/*` with the PASETO `authenticate` (401 test).
- A08 Data integrity: not found: `PUT /forecast/settings` keeps its activity log, and the history snapshot now holds
  the margin (AC26). A FINALIZED month keeps its forecast and decision (AC22). The decision table has no API update
  or delete path; only a rerun of the same period overwrites the values and keeps `previous_model`. The T8b migration
  widens three columns with the same scale (no data loss), keeps the named MAPE CHECK, and keeps the three raw-SQL
  partial indexes that `prisma migrate diff` proposed to drop (L014). No outbox (J02): unchanged.
- A09 Logging and alerting: not found: no new logger call. The settings activity text is fixed. The decision row
  stores `updated_by`; the history response does not return it. Alerting has no rule: unchanged.
- A10 Exceptional conditions: found: F2 (misleading 404 text) and F4 (pre-existing numeric overflow). Otherwise
  `AppError` subclasses only; the history read throws `NotFoundError`; `errorHandler` renders every error.
- API3 Object properties: found: F1 (settings response spreads the row). The request field `auto_switch_margin` is
  `z.number().min(0).max(100)` with at most 2 decimals and no default (AB2 tests −1, 100.01, 2.005, "5", null). The
  model-history response is selected and parsed with `ResponseRmModelHistorySchema`; it returns no `id`, `rm_id`, or
  `updated_by`.
- API4 Resource consumption: not found: the history read has a hard `take: 36` and a fixed order (D10, L203); the
  slug is at most 150 characters. The engine runs the same 8 candidates as before on at most 14 months. The run stays
  in the BullMQ worker with its 120 s chunk transaction, off the request path. Gap: no `statement_timeout` (S22),
  unchanged.
- API9 Inventory: not found: one new app route, no integration route, no debug route. The Postman request is
  task T18.
- API10 Third-party APIs: n/a: the change reads no third-party response.

### ✅ Checked, no issue
- Business rules: BR1–BR13 each name a test. BR2, BR4–BR8, BR12, BR13: `forecast.engine.test.ts` and the golden set
  G1–G14. BR1, BR3, BR9, BR11: `rm-forecast.run.shared.test.ts` (AC1–AC29 cases). BR8 settings:
  `settings.{service,routes}.test.ts`. BR10: `rm-model-history.routes.test.ts`. Abuse cases AB1–AB5 each have a test.
- Authorization: 42 routes gated. The new route has 401, 403, and 404 tests. No self-service route and no global
  lookup read in scope.
- SQL and N+1: tagged templates only; bound arrays; per-chunk statements; see F3.
- Input: the margin is validated in `@erp/shared` and parsed again in the service; the path slug goes through
  `validate("param", …)`.
- Data exposure: the history DTO is selected and parsed. The settings DTO is F1.
- Jobs: the job payload did not change; the worker still parses `job.data` (BSEC005); the global Redis lock is
  unchanged.
- Fraud and integrity: no stock, money, or approval effect. The decision values are server-computed; posted
  (FINALIZED) months stay unchanged.
- Organization scope: no organization or tenant boundary added (S09).

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /forecast/settings (margin) | ok: only the margin is client-set, by design; the decision is server-computed (S10) | ok: same state, no extra history row | ok: 403, margin stays (AB1) | n/a: one global row (S09) | ok: 422 for −1, >100, 3 decimals; DB CHECK 0–100 (AB2) | n/a | n/a |
| POST /forecast/rm/run (RM mode decisions) | ok: the request has no margin, previous model, or MAPE field | ok: one row per RM and period; a changed previous model skips (AB5) | ok: `forecast:rm:run` (route unchanged) | n/a: no owner scope (S09) | n/a: no amount input | ok: FINALIZED month keeps forecast and decision (AC22) | n/a |
| GET /forecast/rm/:rm_slug/model-history (read) | n/a | n/a | ok: 403 (AB3) | ok: 404 unknown or deleted RM (AB4) | ok: 422 empty or long slug | n/a | n/a |

No new abuse case. The module's Abuse cases table needs no row.

### Track checks (this launch, `97e938bac`)

| Command | Exit | Output |
|---|---|---|
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | conventions 0 error 0 warn; arch 74 pass; `tsc --noEmit` clean (`/tmp/forecast-model-switch-margin/t11-gate.log`) |
| `bun run --cwd apps/api test src/test/forecast/` | 0 | 1827 pass, 0 fail, 109 files, serial on `flamboyan_msm_be_test`, `REDIS_DB` 14 (`t11-test-forecast.log`) |
| `bun run --cwd packages/shared test` | 0 | 2115 pass, 0 fail (`t11-shared-test.log`) |
| `bun run check:parity` | 0 | enum-parity 0 error, module-parity 0 warn (`t11-parity.log`) |

### Track checks (continuation, `91ac51170`)

No code changed after the review. This launch records the dispositions only.

| Command | Exit | Output |
|---|---|---|
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | conventions 0 error 0 warn; arch 74 pass; `tsc --noEmit` clean (`/tmp/forecast-model-switch-margin/t11c-gate.log`) |
| `bun run check:parity` | 0 | enum-parity 0 error, module-parity 0 warn (`t11c-parity.log`) |

Outcome: PASS. No 🔴 finding. F1 and F4 are follow-ups; F2 and F3 are accepted. This continuation settles the `be` track.
