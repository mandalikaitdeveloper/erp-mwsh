Skill: backend-security-review
Scope: apps/api (shared Forecast and Prodev BOM arithmetic `apps/api/src/lib/planning/recipe-bom.utils.ts`, forecast BOM projection `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`; Forecast RM list and detail read `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`; tests and the golden set under `apps/api/src/test/`) and packages/shared (comment only: `packages/shared/src/forecast/recipe/recipe.schema.ts:58-61`). Track fork `cc963c0da`, reviewed range `cc963c0da..fe62ac6fc`. Scan base `248b98294`.
Findings: SEC-1 (Low, S22, API4, A10): a recipe line with a large quantity makes every Forecast RM read that holds its RM answer an unattributed 400 (`rm-forecast.read.shared.ts:680`, `:854`). Disposition: accepted as a recorded risk by BR11 (user decision Q15, AB5); no code change in this track. No High or Medium finding.
Remediation: none needed in this track. SEC-1 is a recorded risk. Its optional follow-up is a separate change and needs a user decision.
Re-review: After the merge of `origin/main` `b5484b2d5` and the test fix `a1f72a9a4`, the coordinator ran `bun run check:security -- --base b5484b2d5 --head a1f72a9a4`. Result: `security-quality: PASS (88 changed files, 2 security scope(s))`, exit 0. The conflict fix and `a1f72a9a4` touched only `apps/web/src/test/forecast/rm/components/columns.test.tsx`. Main changes auto-merged into `rm-forecast.read.shared.ts` and `columns.tsx`. Earlier: Integration (Codex) at `e7a6b1fe8`, PASS (73 changed files, 2 scopes).

Historical integration scans used the same base. Both `bf9108088` (records) and `2718e191c` (O7 gate after the Postman correction) passed with 72 changed files and two scopes.

Track re-review: `security-quality: PASS (46 changed files, 1 security scope(s))` (exit 0). Codex scanned the numeric fix (`0ecfacd9c`) and test fixes (`fe62ac6fc`) together, at `fe62ac6fc` and again at `42097aa73`. Integration reproduced both results with `bun run check:security -- --base 248b98294 --head <commit>`. The scan found 0 findings and 0 evidence errors.
Status: PASS

# Security Review — rm-model-safety, backend track (T10 checkpoint)

Plan: `docs/plans/2026-11-30-rm-model-safety.md` (T10, track `be`).
Module docs: `docs/modules/forecast/rm-model-safety/README.md` (BR1–BR11, AB1–AB5, SOP decisions), `api.md`.
Range: track fork `cc963c0da` through the final test fix `fe62ac6fc`. T6 `8f48a95c6`, T7 `ed58f5a77`, T8 `23e092dbf`, T9 `dc29a14f3`. Claude added the numeric fix at `0ecfacd9c`. Codex added test fixes at `fe62ac6fc` and updated evidence at `42097aa73`.
Scan base: `248b98294`. It equals `git merge-base origin/main HEAD` on the local ref. This launch does not fetch.
T10 reviewer: claude:opus-5-5, execution mode 1. Codex verified the corrected guard history and scanned the fix range after CODE round one.

Confidence labels: **[Certain]** for a fact read from code or a command run in this launch. **[Likely]** for an
inference from code. **[Guessing]** for a gap in information.

## Change under review

- `recipe-bom.shared.ts:62-87` (`resolveModelSafety`). S = max(0, Base M1 × (% sistem + % manual) ÷ 100) as a
  precision-40 `Prisma.Decimal`. The safety line rounds half up and passes `bomDecimalToNumber` before any number conversion.
  The M1 read is max(0, Final M1 − S).
- `apps/api/src/lib/planning/recipe-bom.utils.ts:16-35`. Forecast and Prodev use the same precision-40 BOM product before flooring.
  The guard rejects non-finite values and Decimal magnitudes above `Number.MAX_SAFE_INTEGER` before conversion.
- `recipe-bom.shared.ts:139-146`. The existing `fGSafetyStock.findMany` selects two more columns. It stays one
  query for all FG of the call.
- `recipe-bom.shared.ts:163-168`, `:181-185`, `:198-208`. BR1 condition, the M1 read in the gross months, and the
  safety value.
- `rm-forecast.read.shared.ts:677-681` (list) and `:851-855` (detail). The RM safety passes `bomDecimalToNumber`
  (BR11).
- `recipe.schema.ts:58-61`. Comment only. No schema change.
- **[Certain]** No route, request schema, response shape, Prisma model, migration, permission key, job, env
  variable, or dependency changed (`git diff --stat cc963c0da..HEAD`). All changed code is read-only.

## Routes reviewed

All routes below are unchanged. Each reaches the changed code.

| Route | Gate (first middleware) | Reaches | 401 / 403 test |
|---|---|---|---|
| `GET /api/app/forecast/rm` | `requirePerm("forecast:rm:read")` `rm-forecast.route.ts:229` | `getForecastRm`, guard `:680` | `rm-forecast.routes.test.ts:244`, `:253` (endpoint loop, `is_system: false`) |
| `GET /forecast/rm/export` | same key `:230` | `rm-forecast.service.ts:100` → `getForecastRm` | same loop |
| `GET /forecast/rm/planning/report` | same key `:222-224` | `rm-planning.report.shared.ts:44` → `getForecastRm` | same loop |
| `POST /forecast/rm/report/print`, `/report/csv` | same key, `bodyLimit` `:58-59` | `rm-forecast.service.ts:95`, `:535` → `getForecastRm` | same loop |
| `GET /forecast/rm/:rm_slug` | same key `:256-258` | `getForecastRmDetail`, guard `:854` | same loop |
| `GET /forecast/recipe` | `requirePerm("forecast:recipe:read")` `recipe.route.ts:30-31` | `recipe.service.ts:136` | `recipe.routes.test.ts` (17 auth cases, for example `:147`) |
| `POST /forecast/recipe/report/print`, `/report/csv` | same key, `bodyLimit` `recipe.route.ts:22-23` | `recipe.service.ts:278` | `recipe.routes.test.ts` |
| `GET /forecast/recipe/materials/:rm_slug` | `requirePerm("forecast:recipe:read")` `materials.route.ts:13-14` | `materials.service.ts:75` | `materials.routes.test.ts:88-94` |
| `GET /forecast/rm/anchor-groups/:id/preview` | `requireAnyPerm("forecast:read", "forecast:rm:read")` `anchor-group.route.ts:20-22` | `anchor-group.service.ts:181`, `rm-planning.source.shared.ts:123` | `anchor-group.routes.test.ts:488-489` |

Module-wide gate check: **[Certain]** the BSEC scanner of `scripts/check-security-quality.ts`
(`scanChangedFiles`) ran on all 17 route files under `apps/api/src/modules/application/forecast/`. Result:
`route files=17 findings=0`. The sibling routes of the four touched route files all start with `requirePerm` or
`requireAnyPerm` (read by hand: `recipe.route.ts:22-66`, `materials.route.ts:13`, `rm-forecast.route.ts:58-258`,
`anchor-group.route.ts:17-36`).

## Business rules to tests (L007)

**[Certain]** Every BR of the module README names a test. The ones with a security side:

- BR2, BR3, BR4 (S, M1 read, safety line): `recipe-bom.shared.test.ts`, golden `rm-model-safety.json` (15 cases).
- BR11 (BOM bound): `recipe-bom.shared.test.ts:640` (AC18 d), `:648` (AC18 e); `recipe.routes.test.ts:431`;
  `materials.routes.test.ts:204`; `rm-forecast.routes.test.ts:374` (list), `:386` (detail).
- BR8 (anchor members unchanged): `rm-planning.anchor.test.ts`.

## Findings

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### SEC-1 (Low, recorded risk): a large recipe quantity turns Forecast RM reads of its RM into an unattributed 400

**Disposition:** accepted as a recorded risk. BR11 (user decision Q15, abuse case AB5) chose a 400 on an
overflow, as on Recipe, materials, and the anchor RM. No code change in this track. The orchestrator can
override this disposition.

- Path: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:680` (list row) and
  `:854` (detail) call `bomDecimalToNumber(sourceEntry.safety)`. `apps/api/src/lib/planning/recipe-bom.utils.ts:30-35`
  throws `BadRequestError` with one fixed message and no RM or FG identity. The recipe quantity bound is
  `< 1,000,000,000,000` (`packages/shared/src/forecast/recipe/recipe.schema.ts:10-12`).
- Evidence: **[Certain]** by code reading. The guard throws inside the per-row loop of `getForecastRm`
  (`rm-forecast.read.shared.ts:655-694`), so the whole page answers 400. The list, `/export`,
  `/planning/report`, and `POST /report/print` and `/report/csv` all run `getForecastRm`. The tests
  `rm-forecast.routes.test.ts:374` and `:386` show the 400 for the AC18 b input.
- Risk: **[Likely]** a holder of `forecast:recipe:write` saves a recipe line with a quantity near 10^12 on an FG
  with a safety line of about 9,008 FG units or more. Every Forecast RM read whose page or report holds that RM
  then answers 400 for every planner. The message does not name the RM, so the cause is hard to find. The
  recipe write is logged (S02), and a recipe fix ends the effect. No data changes and no data leaks.
- Guard history: **[Certain]** Recipe and materials already had BOM bounds at the fork
  (`recipe.service.ts:63-67`, `materials.service.ts:99-110`). The Model safety line was 0 at the fork.
  T6 makes the AC18 b input reach the existing guards. The existing anchor guard adds the prefix
  "Grup anchor <nama>: " (`rm-planning.source.shared.ts:184-190`). T7 adds the guard for regular RM reads.
- Rules: S22, API4 (resource and availability), A10 (exceptional condition), D07.
- Proposed fix: none in this track. Optional follow-up for a user decision, in a separate change: (a) lower the
  recipe quantity bound in `RecipeItemInputSchema`, or (b) name the RM code in the 400 of a regular RM read.
  Option (b) changes BR11, which says "no prefix" today.

### Checked, no finding

- Model safety in the projection: **[Certain]** the rounded line passes the guard before `Number`
  (`recipe-bom.shared.ts:84`). AC18 d and e prove the 400 without a prefix. All four columns it reads are
  `NOT NULL` (`schema.prisma`: `base_forecast`, `final_forecast` Decimal(18,2); `safety_stock_ratio`
  Decimal(18,2); `additional_ratio` Decimal(7,2) default 0). No null path gives a 500.
- M1 read: **[Certain]** `Decimal.max(0, Final − S)` stays between 0 and max(0, stored Final)
  (`recipe-bom.shared.ts:85`). It cannot overflow more than the existing gross M1 read.
- PERCENTAGE FG path (`recipe-bom.shared.ts:206`, `Math.round(Number(...))`): unguarded before the conversion, as
  before this change. BR8a keeps it. Safety FC is written by the forecast run, not by a request. Not in scope.
- Monthly need of a regular RM (`rm-forecast.read.shared.ts:664`, `toNumber` without the guard): unchanged. The
  README lists it as an open question with the user as owner.

## Coverage (owasp.md)

- Idempotency: n/a. The change adds and changes no mutation. All changed code is read-only. The stored Work Order
  quantities do not change (BR9).
- Race conditions: n/a. No write, no state transition, no check-then-act. The RM reads run in the existing
  read-only snapshot (`withRmPlanningSnapshot`, `rm-forecast.service.ts:84`; `SET TRANSACTION READ ONLY` at `:534`).
- N+1: not found. Checked by hand (T09): one `fGSafetyStock.findMany` per `loadBomProjection` call inside the
  existing `Promise.all` (`recipe-bom.shared.ts:122-145`). The FG loop at `:157-216` has no `await`. The
  `need_produce` sort keeps its batches of 1,000 (`rm-planning.scope.shared.ts:315-320`).
- A01 Access control / API1 / API5 / API7: not found. Checked: every route that reaches the change has
  `requirePerm` or `requireAnyPerm` first (table above). BSEC scan of 17 forecast route files: 0 findings. 401 and
  403 tests exist for each route. No permission key change. No id or slug scope: forecasts and recipes have no
  warehouse, outlet, or client scope (AB4). No outbound URL (API7). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. Checked: no change to `app.ts`, CORS, `secureHeaders`, `bodyLimit`, or the
  60 s timeout. No new route, so no debug or documentation route.
- A03 Supply chain: n/a. No `package.json`, `bun.lock`, or workspace change in `cc963c0da..fe62ac6fc`.
  `check:audit` not needed.
- A04 Cryptography: n/a. The change touches no secret, token, password, key, or env variable.
- A05 Injection: not found. Checked: no raw SQL added. The new columns go through the Prisma `select` of an
  existing `findMany` with bound `in` values. No user text reaches a query, a log message string, a header, a CSV
  cell, or HTML.
- A06 Insecure design / API6: not found. Abuse-case walk below. AB1–AB5 each have a test or an n/a reason. The server
  computes S, the M1 read, and the safety line from stored rows. The client sends no value for them (S10). No new
  business flow to rate limit. SEC-1 (Low) is recorded above.
- A07 Authentication / API2: n/a. No change to `authenticate`, PASETO, refresh, login, or the integration key path.
- A08 Data integrity: n/a. No mutation, so no activity log is due (S02). No posted record or history table is
  touched. Stored forecasts and Work Orders do not change (BR7, BR9). Golden fixture set added under T13 (ADR 0019).
- A09 Logging and alerting: not found. Checked: no new log call. The 400 goes through `errorHandler` with the
  existing `requestLogger` line. No secret in any message. No alerting rule exists in the repo; none is added.
- A10 Exceptional conditions: found, Low: SEC-1. Checked also: the guard throws `BadRequestError` (an `AppError`
  subclass), so only `errorHandler` renders it, with a fixed Indonesian message and no Prisma or stack text
  (`recipe-bom.utils.ts:30-35`). No fire-and-forget work.
- API3 Object properties: not found. Checked: the response shape does not change (README SOP H06).
  `safety_stock_ratio` and `additional_ratio` are read inside the service and never returned (`recipe-bom.shared.ts:210-215`).
  The safety line is the same field as before, gated by the same keys. No credential field (BSEC004).
- API4 Resource consumption: found, Low: SEC-1 (availability). Checked also: no new query, no new list, no new
  loop over the database. The existing caps stay: report `maxRows` (`rm-planning.report.shared.ts:44`,
  `rm-forecast.service.ts:100`, `:535`), the sort preflight count (`rm-planning.scope.shared.ts:305-306`), and
  `bodyLimit` on the report POSTs. No database `statement_timeout` exists today (S22 gap); the change adds no slow query.
- API9 Inventory: n/a. No new or changed route; no integration route; the Postman collection needs no route change.
- API10 Third-party APIs: n/a. The change makes no outbound call and reads no third-party response.

## Abuse-case walk

No mutating endpoint changed. The walk covers the module abuse cases and the read endpoints that changed values.

| Case | Attack | Result | Test |
|---|---|---|---|
| AB1 | `forecast:adjust` sets % manual 999.99 to raise the RM purchase | Accepted within the bound by design. Key, bound, and activity log hold | `forecast.routes.test.ts:53` (401 and 403 loop), `:876` (200 logs UPDATE); `packages/shared/src/forecast/forecast.schema.test.ts:226` (bounds) |
| AB2 | % manual −100 with % sistem 35, to push the M1 read below Final | S = 0, M1 read = max(0, Final), the line is never negative | golden `RMS-AC8-M100`, `RMS-AC8-M50` |
| AB3 | Final M1 set to 0 to drop the buffer | M1 read 0, safety line keeps the full S | golden `RMS-AC4-F0` |
| AB4 | Cross-scope read | n/a: no warehouse, outlet, or client scope (S09) | — |
| AB5 | Extreme % manual and recipe quantity overflow the safe integer | 400 on Recipe, materials, and the Forecast RM list and detail | `recipe.routes.test.ts:431`, `materials.routes.test.ts:204`, `rm-forecast.routes.test.ts:374`, `:386`, `recipe-bom.shared.test.ts:640`, `:648` |

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `GET /forecast/rm`, `/export`, `/planning/report`, `/:rm_slug` | ok: no client value for safety or need (S10) | n/a: read only | ok: 403 (loop test) | n/a (S09) | ok: overflow 400, no state change (BR11); SEC-1 Low | n/a: read only; FINALIZED values live by BR9 | n/a: no new CSV column |
| `POST /forecast/rm/report/print`, `/report/csv` | ok (S10) | n/a: read only | ok: 403 | n/a (S09) | ok: 400 as above | n/a | n/a: existing CSV escaping unchanged |
| `GET /forecast/recipe`, `POST /forecast/recipe/report/*` | ok (S10) | n/a | ok: 403 | n/a (S09) | ok: 400 (BR11) | n/a | n/a: existing CSV escaping unchanged |
| `GET /forecast/recipe/materials/:rm_slug` | ok (S10) | n/a | ok: 403 | n/a (S09) | ok: 400 (BR11) | n/a | n/a |
| `GET /forecast/rm/anchor-groups/:id/preview` | ok (S10) | n/a | ok: 403 | n/a (S09) | ok: 400 from the projection guard | n/a | n/a |

## Original T10 commands through `dc29a14f3`

| Command | Exit | Result |
|---|---|---|
| `bun run team:whoami` | 0 | Mode solo, all positions (origin/main not reachable; last copy) |
| `bun run --cwd apps/api typecheck:heap` | 0 | `tsc --noEmit` clean |
| `bun run --cwd apps/api test` with the 17 changed test files (serial path run; `.env.test` → `flamboyan_rms_be_test`, Redis 6380 index 9) | 0 | 454 pass, 0 fail, 1423 `expect()` calls |
| BSEC scanner (`scanChangedFiles`) on the 17 forecast route files | 0 | `route files=17 findings=0` |
| `git merge-base origin/main HEAD` | 0 | `248b982946a99e6212ee40eee97a46919e408150` |
