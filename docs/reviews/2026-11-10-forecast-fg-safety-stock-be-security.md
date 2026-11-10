# Backend security evidence — forecast FG safety stock, track be

Skill: backend-security-review
Scope: apps/api and packages/shared (working tree on `feature/forecast-fg-safety-stock`, base `362d4246`): migration `20261110090000_forecast_warehouse_safety_stock_percentage`, `forecast/settings/settings.service.ts`, `forecast/internal/forecast.mapper.utils.ts`, `forecast/internal/forecast.read.shared.ts` (`getForecast`, `getForecastDetail`, `loadShownNeedProduce`), `forecast/recipe/recipe-bom.shared.ts` (`loadBomProjection`, `loadBomSafetyMode`), `forecast/recipe/recipe.service.ts`, `forecast/recipe/materials/materials.service.ts`, `lib/planning/recipe-bom.utils.ts`, `lib/planning/forecast.formula.utils.ts`, `packages/shared/src/forecast/` (settings, forecast, recipe, materials schemas, `forecast-report.ts`).
Tier: Full by scope; built inline by one session without a plan on the user's instruction (2026-11-10, urgent). Reviewer of this gate: the building session (claude:claude-fable-5-2), 2026-11-10. No reviewer of another model family has read the code yet: the whole-branch CODE review is still owed before the merge (`POLICY.md` → Manual merge rule).

Routes reviewed: no route was added or removed. Changed behavior sits behind existing gates: `GET /api/app/forecast`, `GET /api/app/forecast/:fg_slug`, exports and reports (`forecast:read`); `GET` and `PUT /api/app/forecast/settings` (`forecast:read` or `forecast:rm:read`; `forecast:settings`); `forecast/rm` reads (`forecast:rm:read`); `forecast/recipe` and materials reads (`forecast:recipe:read`).

Business rules to tests (L007): BR1, BR4, BR5, BR7 → `forecast.mapper.test.ts` ("Safety Stock Toko and Gudang inside Forecast M1", 5 tests). BR2, BR5, BR6, BR12, BR14 → `forecast.safety-addition.test.ts` (4 tests). BR8a, BR8b, BR9, UD13, UD14 → `recipe/recipe-bom.shared.test.ts` (5 new tests) and `recipe/recipe-bom.utils.test.ts`. BR8 in RM → `rm/rm-planning.read.test.ts` ("Outlet SS goes into Forecast M1 and reaches RM once"), `rm/rm-planning.source.test.ts`, `rm/anchor-group/anchor-group.read.test.ts` (AC4e). BR1, BR17, AB1, AB2 → `settings/settings.routes.test.ts` ("Safety Stock Gudang percentage: …"). Gap: no route test asserts the 400 of the sort bound (50,000 candidates); the bound is one line before the load (`forecast.read.shared.ts`).

Findings:
1. **Low** (S02) — `forecast/settings/settings.controller.ts`. The activity log of a settings update says "Forecast Settings" and does not name the old and the new Safety Stock Gudang percentage. A change of the percentage changes the shown Need Produce of every period, finalized periods included (BR6, AB3). [Certain]
   - Disposition: accepted, no code change. The settings history row written in the same transaction holds the actor, the old value, and the new value (`settings.service.ts`; route test asserts `before` 0 and `after` 30). The history screen shows the row "Safety Stock Gudang".
2. **Low** (API4, D09) — `forecast/internal/forecast.read.shared.ts` → `loadShownNeedProduce`. `sortBy=need_produce` now computes the shown Need Produce of every scoped FG of the period before the page cut: one candidate query, then two batch queries per 1,000 FG. The stored column could be ordered in SQL with a `LIMIT`. [Certain]
   - Disposition: accepted with the bound. More than 50,000 candidates returns 400 before any load. The queries are batched, never per row. Safety Stock Toko comes from the Outlet Sales file, so SQL alone cannot order by the shown value (user decision D9). Follow-up if the eligible FG count grows: cache the shown values per period.
3. **Low** (H06) — the optional fields `safety_stock_outlet` and `total_safety_stock` and their report keys stay on the RM, planning, Recipe BOM, and materials contracts as deprecated values (0 and the same as `safety_stock`). No exposure: they hold no new data. [Certain]
   - Disposition: accepted; recorded in `docs/modules/forecast/fg-safety-stock/README.md` → Implementation record as a follow-up.

Remediation: no high or medium finding. Findings 1–3 accepted as written above; no code change.
Re-review: 2026-11-10, same working tree, after the test updates: the diff of the files in Scope re-read once more. `bun run --cwd apps/api test` 4909 pass, 0 fail (run before the report-column change; the affected report tests ran again after it).

Follow-up on `feature/forecast-fg-safety-followup` (2026-11-10): `e293feb4` rounds the FC Safety of the BOM projection to whole FG units (`recipe-bom.shared.ts`); the recipe conversion already rounded the same input, so no RM number changes. `71e5ad79` adds the test of the 50,000-candidate bound named as a gap above ("sortBy=need_produce refuses more than 50,000 candidates with 400 before it loads them"). No new finding.

Follow-up 2 on `feature/forecast-fg-safety-followup` (2026-11-10), shared Forecast FG horizon. Scope: migration `20261110130000_forecast_fg_horizon_setting`, `forecast/settings/settings.{route,controller,service}.ts`, `packages/shared/src/rbac/` (key, level, dependency), `packages/shared/src/forecast/settings/settings.schema.ts`. Routes reviewed: 1 new, `PUT /api/app/forecast/settings/horizon`: `requirePerm("forecast:horizon-settings")` then `validate("json", RequestForecastHorizonSchema)` (strict: an extra field → 422), thin handler, `logActivity` with the new value, `sendSuccess`. Tests: 401 without a token; 403 for `forecast:read`, and for `forecast:settings` alone; 200 for the key and for a system account; 422 for 0, 13, 2.5, "6", null, an empty body, and an extra field; the DB CHECK rejects 13; the global settings PUT leaves the horizon; the horizon PUT changes no other column. Findings of this follow-up:
4. **Low** (S01, design decision) — the migration grants `forecast:horizon-settings` to every role with `forecast:adjust`. A role with `forecast:read` only loses the horizon select it had (it was a per-viewer URL value before). Disposition: accepted by design (user request: shared horizon with RBAC, "like Recommendation"); recorded as ASSUMPTION in the module README.
5. **Low** (D12) — two holders who save at the same time: the last write wins on one column; no invariant depends on the order. The first write of a missing settings row is an upsert on the primary key. Disposition: accepted; same behavior as the Recommendation horizons.
No high or medium finding. A01: the key is checked on the server; the web select is UX only. A05: no raw SQL. A08: value validated by the shared schema and the CHECK. A09: activity log written. API3: the response is the settings DTO that `forecast:read` already reads. Idempotency: n/a, a plain overwrite. N+1: none, one upsert.

Follow-up 3 (2026-11-10), RM Sales History months: `forecast/rm/internal/rm-forecast.read.shared.ts` returns 13 months on the screen read (list without `report`, detail) and keeps the settings months for reports. Same grouped history query, a longer month list; no new route, key, or input. No new finding.

Follow-up 5 on `bugfix/forecast-report-sales-history-filter` (2026-11-10), reports follow the display filter: optional `sales_history_view` on `QueryForecastSchema`, `QueryForecastRmSchema`, and the two strict report query schemas, validated as an integer 1–12 (`zQueryNumber` on the GET query, `z.number()` in the POST body; no `z.coerce`). It sets only the number of Sales History months that `getForecast` and `getForecastRm` load on the report and export paths (at most 12 grouped months, less than the 13 of the screen read) and the report column periods. No new route or key; the report routes keep `forecast:read` and `forecast:rm:read`. A value outside 1–12 → 422 by the schema. No new finding.

### Coverage (owasp.md)
- Idempotency: n/a: no stock, money, or document POST. The settings PUT is a plain overwrite; a repeat writes no history row when nothing changed.
- Race conditions: not found: the settings update and its history row share one transaction, as before. The reads write nothing (test "never change the stored rows").
- N+1: not found: `loadBomProjection` adds one settings query and one `fg_safety_stocks` query per call (count test "batch query count does not grow with the number of FG" passes). `getForecast` loads the settings and the Outlet map once per request, after the export size guard (count test "CSV caps monthly output" passes). See finding 2 for the sort.
- A01 Access control / API1 / API5 / API7: not found: no new route; the percentage write keeps `forecast:settings` (403 test). No object scope applies to forecast settings (S09).
- A02 Misconfiguration / API8: not found: no config, CORS, header, or env change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found: the new raw SQL is tagged templates only; the id and value arrays of `unnest(...)` are bound parameters; `sourceSql` is built from `Prisma.sql` fragments that existed before.
- A06 Insecure design / API6: found: finding 1 (a settings actor changes finalized Need Produce by design, AB3).
- A07 Authentication / API2: not found: no auth path changed.
- A08 Data integrity: not found: the percentage is validated by the shared schema (0, 10–70; "20" as text, 35, 80, −10, 5 → 422) and by a named CHECK on `forecast_settings` (direct write of 35 rejected, test). Safety Stock Toko and Gudang are never written to `forecasts` or `fg_safety_stocks`.
- A09 Logging and alerting: found: finding 1.
- A10 Exceptional conditions: not found: the BOM magnitude guard (`toWireNumber`) still covers the converted values; a negative stored forecast starts from 0 when the addition applies (test).
- API3 Object properties: not found: new response fields are quantities, a percentage, and a source name; no personal or commercial data.
- API4 Resource consumption: found: finding 2. The screen read returns 13 Sales History months per FG in place of the settings months; one grouped query per batch, as before.
- API9 Inventory: n/a: no route added or removed.
- API10 Third-party APIs: n/a.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /api/app/forecast/settings | ok: value outside the list → 422; DB CHECK | ok: no history row without a change | ok: 403 without `forecast:settings` (test) | n/a (S09) | ok: 0–70 only | by design: finalized periods follow the setting (AB3, finding 1) | n/a |
| GET /api/app/forecast?sortBy=need_produce | ok: sort key and order from the validated query | n/a: read | ok: `forecast:read` | n/a | ok: 50,000 candidate bound → 400 (finding 2) | n/a | CSV values are numbers |

Status: PASS
