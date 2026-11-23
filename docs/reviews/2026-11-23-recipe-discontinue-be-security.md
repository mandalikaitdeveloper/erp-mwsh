# Security review: recipe discontinue, track be

Date: 2026-11-23 · Branch: `bugfix/recipe-show-discontinue-be` · Range: `git diff 0cb8f0ee9..HEAD` (HEAD `0e459c638`)
Plan: `docs/plans/2026-11-23-recipe-discontinue.md` (task T9) · Module docs: `docs/modules/forecast/recipe-discontinue/`

Scope: apps/api (modules/application/forecast/recipe: `recipe-read.shared.ts`, `recipe.service.ts`; test/forecast/recipe)
Skill: backend-security-review
Findings: 0 high, 0 medium, 2 low (F1 H05 spec mismatch: validation status is 422, docs say 400; F2 H03 `GET /lookup/materials` accepts an ignored `fg_status`), 1 note (N1 inherited report loop). No 🔴 finding. Each has a proposed fix in "Findings and proposed fixes"
Remediation: none applied in this launch (checkpoint: findings are not fixed here). Proposed: F1 the ARC records fix the wording of AC13 and AB1 to 422 (no route change); F2 no change needed, optional note in `api.md`; N1 no action
Re-review: not run (no fix applied). Method: read the diff (5 files: 2 source, 3 test), all 14 route registrations of `recipe.route.ts`, the controller, and the shared query schemas. Checks seen in this session: `bun run --cwd apps/api gate` exit 0 (413 files, 3629 tests), `bun run --cwd apps/api test src/test/forecast/recipe/` 190 pass 0 fail, `bun run check:parity` 0 error 0 warn. No `check:security` scan (the orchestrator runs it), no `bun audit` (no dependency changed)
Re-review: check:security on the integrated branch at 3568e2b9b: security-quality: PASS (42 changed files, 2 security scope(s)).
Re-review: check:security after integrating main at 8475d7e7f: security-quality: PASS (46 changed files, 2 security scope(s)).
Status: PASS

Outcome: checkpoint

## What the diff changes

- `recipeWhereSql`: `fg.status NOT IN ('DISCONTINUE','NEW_LAUNCHING')` becomes `fg.status <> 'NEW_LAUNCHING'`. `fg.deleted_at IS NULL` stays. An optional `fg.status = ${fg_status}::"FGStatus"` is added as a bound parameter.
- `detail`: guard `status: { not: "NEW_LAUNCHING" }`.
- `mapRecipeResponse`: `fg_status: fg.status`.
- No route, controller, permission key, Prisma, or `BOM_ELIGIBLE_FG_STATUSES` change.

## Business rules without a test (L007)

None. BR1 (list, count, export, report): `recipe.service.test.ts`, `recipe.export.test.ts`, `recipe.routes.test.ts`. BR2: service detail tests and route tests (200 for Discontinue, 404 for New Launching). BR3: no code change; AC8 route test saves a recipe on a Discontinue FG. BR4: `recipe-bom.shared.test.ts`, `materials.service.test.ts` (unchanged, 38 pass) and the AC9 service test. BR5: AC11 service and route tests. BR6: AC12 service, export, and route tests; AC13 route tests. BR7: AC8 route test through `GET /api/app/forecast/discontinue/fg`. Abuse cases: AB1 route tests (list, export csv, export print, report csv); AB2 401 and 403 route tests (detail, export, report); AB3 the existing export cap test (`recipe.export.test.ts`, "checks the item row cap").

## 🔴 Must fix

None.

## Findings and proposed fixes

### 🟡 F1. Validation status is 422, the module docs say 400 (H05)

- Where: `docs/modules/forecast/recipe-discontinue/README.md` (AC13, AB1) and the plan rows T8; route `recipe.route.ts` uses `validate("query", ...)` and `validate("json", ...)` with the default status 422.
- Fact: `fg_status=NEW_LAUNCHING` and an unknown value return 422 `VALIDATION_ERROR` on `GET /`, `GET /export/csv`, `GET /export/print`, and `POST /report/csv`. The rejection holds and no `NEW_LAUNCHING` row leaves the API. The route tests assert 422 and the code `VALIDATION_ERROR`, and assert that the FG code is absent from the body.
- Risk: no data exposure. A QA black-box case that expects 400 fails against the real API.
- Proposed fix: the ARC records commit (T15) corrects AC13 and AB1 to 422. Do not pass 400 to `validate(...)`: it changes the status of every validation error on these routes, and the existing tests and the web `handleApiFormError` expect 422.

### 🟡 F2. `GET /lookup/materials` accepts `fg_status` and ignores it (H03)

- Where: `recipe.route.ts` validates `GET /lookup/materials` with `QueryFGRecipeSchema`, which now has `fg_status`; `materialOptions` reads only `search`, `page`, `take`.
- Risk: none. The value is validated by the same enum, never reaches SQL, and the route needs `forecast:recipe:write`.
- Proposed fix: none needed. Optional: a one-line note in `api.md` that the field has no effect there.

### Note N1. Inherited chunk loop in `reportRows`

`recipe.service.ts` `reportRows` awaits one `findMany` per 1000 ids. This is not in the diff and is bounded: the 50,000 emitted-row check runs first, so the loop runs at most 50 times. The wider row set (Discontinue FG) does not change the cap (AB3).

## Coverage (owasp.md)

- Idempotency: n/a: the diff adds no stock, money, or document POST. `PUT /:fg_slug` replaces the recipe and is unchanged.
- Race conditions: not found: no new write. `upsertWithOutcome` and `destroy` still lock the FG row with `FOR UPDATE`; the new status read in `detail` and `list` is read-only.
- N+1: not found: `list`, `export`, and `report` still run fixed query counts per call (count, ids, one `findMany`, one BOM projection). The new condition is part of the same SQL.
- A01 Access control / API1 / API5 / API7: not found: all 14 registrations in `recipe.route.ts` keep `requirePerm` (`forecast:recipe:read` or `write`); no new key. Detail of a `DISCONTINUE` FG is open to `forecast:recipe:read` holders by design (BR2). `NEW_LAUNCHING` and deleted FG return 404. 401 and 403 route tests exist (AB2). No outbound URL (API7 n/a). Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found: no CORS, header, or body-limit change; report routes keep `bodyLimit`.
- A03 Supply chain: n/a: no dependency changed.
- A04 Cryptography: n/a: no secret, token, or password code touched.
- A05 Injection: not found: the new condition is a tagged `Prisma.sql` template with the value bound and cast to `"FGStatus"`. The value comes from `RecipeFgStatusSchema` (enum without `NEW_LAUNCHING`) on both the query and the report body. No `$queryRawUnsafe`.
- A06 Insecure design / API6: not found: the abuse-case walk is below. Export and report keep the 50,000-row cap and the activity log (`reportCsvHandler`, `reportPrintHandler`).
- A07 Authentication / API2: n/a: no auth code touched.
- A08 Data integrity: not found: no write path changed. Recipe writes on a `DISCONTINUE` FG follow the rules of any FG (BR3).
- A09 Logging and alerting: not found: activity logs of PUT, DELETE, and report calls are unchanged. The new field holds no secret.
- A10 Exceptional conditions: not found: the 404 text "FG tidak ditemukan" stays; validation errors come from `ValidationError` through `errorHandler`.
- API3 Object properties: not found: `fg_status` is a status label of the FG, mapped in `mapRecipeResponse`. No client field sets status. The request schemas do not accept `fg_status` on a write.
- API4 Resource consumption: not found: `take` max 500 stays; export cap 50,000 stays; no new array or string without a cap.
- API9 Inventory: not found: no new route.
- API10 Third-party APIs: n/a: no outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /:fg_slug (unchanged) | ok: body has no status or actor (S10) | ok: replace is idempotent in effect, lock held | ok: 403 without `forecast:recipe:write` | n/a: no owner scope | ok: quantity bounds in the shared schema | n/a | n/a |
| DELETE /:fg_slug (unchanged) | ok | ok: second delete 404 | ok: 403 | n/a | n/a | n/a | n/a |
| POST /report/csv, /report/print (read) | ok: `fg_status=NEW_LAUNCHING` is 422 (F1) | n/a | ok: 403 without read key | n/a | ok: 50,000-row cap | n/a | ok: `encodeRecipeCsvText` escapes formulas |
| GET /export/csv, /export/print (read) | ok: `fg_status=NEW_LAUNCHING` is 422 | n/a | ok: 403 | n/a | ok: cap | n/a | ok: same escape |
