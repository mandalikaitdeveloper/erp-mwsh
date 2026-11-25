# Security review: bound list page offset, track be

Date: 2026-11-25 · Branch: `bugfix/bound-list-page-offset-be` · Range: `git diff 83f7e0c60..HEAD` (T7, T8)
Plan: `docs/plans/2026-11-25-bound-list-page-offset.md` · Issue: #443 · Skill: backend-security-review

Scope: `packages/shared/src/**` (78 exported `Query*` schemas wrapped with `withListWindow`, 4 integration schemas that drop their `INT32_MAX` offset check, 3 RBAC response metas that read `Query<Name>FieldsSchema.partial()`, the gate test `lib/list-window.gate.test.ts`); `apps/api` routes `forecast.route.ts`, `rm-forecast.route.ts`, `fg.route.ts`, `supplier.route.ts`, `fragrance.route.ts`, `fragrance.schema.ts`, `lib/integration-openapi.ts`; `docs/integration/openapi.v1.json`; route and schema tests. No new route, no permission key change, no SQL, no migration. Method: read the diff, list every shared schema that holds a `page` field (import and `.shape` probe over all of `packages/shared/src`), grep `apps/api/src` for `req.query("page")` and for local `page` schemas, run the changed tests. `check:security` is not run in the worker; the orchestrator runs it in O7.

Findings: 0 high, 1 medium, 1 low.

- **F1 (medium, S22, API4:2023, D10)** — `ForecastRmWorkOrderQuerySchema` (`packages/shared/src/forecast/rm/rm-forecast.schema.ts:272`) has `page: zQueryNumber.pipe(z.number().int().positive()).optional()` and no list window. The name does not start with `Query`, so T7 and the gate test skip it. `GET /api/app/forecast/rm/workorder` validates with it (`rm-forecast.route.ts:235`). **[Certain]** A probe shows `shape.page.safeParse("99999999")` succeeds, and the schema has no check. Impact: an account with `forecast:rm:read` can send `?page=99999999&take=100` and make Postgres skip that many rows, the abuse case AB1 of #443. The web service calls the same schema (`apps/web/src/features/forecast/rm/rm.service.ts:187`), so it is the only wire list query outside the gate.
  Proposed fix: wrap it in `withListWindow(..., { defaultTake: 25 })` (`take` is `.default(25).optional()`, so a missing `take` stays 25); read the work order service default before the change; add the schema test and one route test for `page=401` → 422 with `details[0].path` `["page"]`.
- **F2 (low, G01, D10)** — The gate test selects schemas by the name prefix `Query`. A list schema with another name (as F1) escapes it. **[Certain]**
  Proposed fix: select every exported object schema whose `shape` has both `page` and `take`, whatever its name, and keep the `FieldsSchema` and response `meta` exceptions explicit in the test. The test then fails for F1 before the fix.

Checked, no finding:
- S01, S05: no route registration changed. Every changed route keeps its `requirePerm`; the `.pick` and `.omit` calls only change the schema object, not the middleware order.
- S02, S22, AB2, AB3: `page=1e9` fails the `zQueryNumber` format; `9007199254740993` and a 400-digit page fail the window or `.finite()`; `page=10001&take=1` fails. All issues have path `["page"]` and the message "Halaman melebihi batas data" (gate test, per schema; integration schema tests).
- BR2: defaults, `take` limits, and messages stay. `QueryRmNoteHistorySchema` uses `defaultTake: 20` because `note.service.ts:85` applies `take ?? 20`, not 25 as the plan note N2 states. A `defaultTake` of 25 would reject pages 401 to 500 that the service can serve. The other two `defaultTake: 25` schemas match their services (`forecast.read.shared.ts:275`, `rm-forecast.read.shared.ts:356`, `rm-forecast.service.ts:373`).
- S20, H05: error leakage. The 422 body holds the Zod issues as before; no stack, SQL, or row data. The new message is a constant.
- Integration API: the four strict schemas keep `.strictObject`, `rejectUnknownKey`, and the `INT32_MAX` type guard on `page`. The old `(page - 1) * take > INT32_MAX` check is replaced by the shared window, so no second bound exists (BR3). Route tests cover 422 above and 200 at the bound.
- `.pick`, `.omit`, `.partial` callers: the five API routes and the three RBAC metas read the unrefined `Query<Name>FieldsSchema`; the API typecheck, the route tests, and the gate test (a fields schema stays unrefined) prove it. The web callers (`QueryPurchaseOrderSchema.omit`, `QueryOutletSafetyStockEchoSchema.pick`) throw in this worktree until the fe track (T11) lands; the plan records it as N3.
- OpenAPI text and JSON (`openapi.v1.json`) state "Nilai page × take maksimal 10000." and the 422 text; the generator test proves the committed file matches.
- No secret, log line, or job payload changed.

Disposition (orchestrator, 2026-11-25): F1 accepted (`rm-forecast.service.ts:373` applies `take ?? 25`), F2 accepted, the `defaultTake: 20` deviation of `QueryRmNoteHistorySchema` accepted.

Remediation: fixed in `9f3ee89c5`.
- F2: the gate selects every exported object schema whose shape has `page` and `take`, whatever its name. Explicit exceptions: `*FieldsSchema` and `Response*` schemas. The new gate failed first and named only `forecast/rm/rm-forecast.schema.ts: ForecastRmWorkOrderQuerySchema`; no other schema needed a wrap.
- F1: `ForecastRmWorkOrderQuerySchema = withListWindow(z.object({...}), { defaultTake: 25 })`. It has no `.pick`, `.omit`, or `.partial` caller (grep over `packages`, `apps/api`, `apps/web`), so no fields schema was added. The web service only calls `.parse` on it.
- Tests: schema case (page 400 passes, page 401 without take fails on `["page"]`, `page=99999999&take=100` fails); route case `GET /api/app/forecast/rm/workorders?page=401`. The route calls `validate("query", ..., 400)`, so the status is 400 with code `VALIDATION_ERROR` and `details[0].path` `["page"]`; the path is `/workorders`, not `/workorder`. RED: with the schema change reverted, the route test and the schema test fail; with it, they pass.
Re-review: `cd packages/shared && bun test src/lib/list-window.gate.test.ts` 6 pass, exit 0; `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.routes.test.ts` 108 pass, exit 0; `bun run --cwd packages/shared gate` 1942 pass, 0 error, exit 0; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` 0 error, arch 33 pass, typecheck clean, exit 0. A probe over all of `packages/shared/src` finds no other non-`Response` schema with `page` that accepts `page=99999999`. `check:security` runs in O7.
Status: PASS
