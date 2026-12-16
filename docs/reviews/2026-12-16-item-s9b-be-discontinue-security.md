# Backend security review — item S9b Discontinue (be-discontinue track)

Scope: apps/api/src/modules/application/forecast/discontinue/, apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts, apps/api/src/test/forecast/discontinue/ (diff `fb1918047..16cdcd793`, tasks T6–T8)
Skill: backend-security-review
Findings: 2, both 🟡 and both pre-existing (the changed lines did not add them). (1) `material.service.ts:57-66` (`loadMaterialRows`): the anchor `findMany` and the Work Order `findMany` have no `take` (S22, D10, L203). The bound is one anchor per FG item and month (unique `item_id_month_year`), so it is an argued bound. The old code had the same two reads. (2) `material.service.ts:407` (`reportCsv`): the read-only transaction `timeout` is 120 s and the Hono request timeout is 60 s (S22). The old code had the same value; `forecast.service.ts:126` and `:290` use it too.
Remediation: proposed, not applied (this launch fixes nothing). (1) Add `take: REPORT_MAX_ROWS + 1` to both reads and throw a 400 above the cap, or cap with `count()` before the read as `countMaterialCandidates` does. (2) Lower the report transaction `timeout` to 55 000 ms, below the request timeout. Disposition left to the orchestrator: reject as pre-existing and out of the T6–T8 diff, or accept and fix in the continuation launch. No finding of 🔴 class.
Re-review: added-line grep over `fb1918047..HEAD` for `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw(`, `c.req.json(`, `z.coerce`, `as any`, `console.` in the scope paths: no hit (hand-read of every file in scope; `bun run check:security` runs in the orchestrator, O7). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` exit 2, 300 `error TS`, none in the scope paths (the expected S9a N3 caller errors). `bun run --cwd apps/api test src/test/forecast/discontinue` 92 pass, 3 fail: the 3 route test files `discontinue.routes.test.ts`, `material.routes.test.ts`, `sign-off/sign-off.routes.test.ts` cannot load (`SyntaxError: export 'ParamProdevReferenceBomSchema' not found in '@erp/shared/prodev/options.schema'`, app.js links S9a); DEFERRED to the orchestrator rerun after the S9a merge.
Re-review: continuation (security T9), both findings accepted and fixed on this branch. Y1 (finding 1): `loadMaterialRows` now takes `maxRows` (default `REPORT_MAX_ROWS`) and reads both the anchor and the Work Order rows with `take: maxRows + 1` and a fixed order; a month above the cap is the 400 "Data terlalu besar" error, never a silent cut (S22, D10, L203). Test `Y1, S22` in `material-report.service.test.ts` uses a lowered cap of 1 and 2 (no 50,000 rows) and asserts both `take` values of the default call. Y2 (finding 2): `reportCsv` now uses `MATERIAL_REPORT_TX_OPTIONS` with the shared `REPORT_TX_MAX_WAIT_MS` (10 s) and `REPORT_TX_TIMEOUT_MS` (45 s): 55 s in total, below the 60 s request timeout. The `timeout` alone is 45 s, not 55,000 ms, so that wait plus run stays at 55 s. Test `Y2, S22` names both values and the 55,000 ms total. Both tests ran RED before the code edit. Track checks: `bun run --cwd apps/api test src/test/forecast/discontinue` 94 pass, 3 fail (the 3 route files stay deferred: `ParamProdevReferenceBomSchema` S9a link); typecheck 300 `error TS`, none in the scope paths; `check:conventions` 0 error; `check:arch` 125 pass; `check:parity` 0 error.
Re-review: continuation (CODE review round 1, accepted findings bd1, bd2, bd4, bd3), all fixed on this branch. bd1 (S05): `resetAnchor` now reads the item with `DISCONTINUE_FG_WHERE` under the month lock and answers 404 before the delete, as `saveAnchor` does; the test sends an RM item id, an ACTIVE FG item id, a Trash FG item id, and an unknown id, and the anchor rows of the other items stay (a CHECK constraint keeps an RM-item anchor row out of the table). bd2 (S26, L139): `discontinue.controller.ts` strips control characters from the FG SKU, the anchor SKU, and the reset id with `withoutControlChars`; `material.controller.ts` logs only numbers and enums; test file `discontinue.log.routes.test.ts` mounts the real auth chain on a small app, so it loads without S9a. bd4 (S18, S22): `buildMaterialReportCsv` takes `maxRows` (default `REPORT_MAX_ROWS`); a new `countMaterialReadRows` counts the raw anchor and Work Order rows that the reads bound, in one query, and both counts run before any row read (ALL and SELECTED); the test uses a lowered cap of 1 with a candidate count of 1 and 2 anchors, and asserts that only 2 Prisma calls run. bd3 (T09): the Work Order save sends an equal statement count for 1 and 25 material rows (spy on `pg.Client.prototype.query`). RED before the code edit: bd2, bd4; bd1 RED proven by removing the guard (2 tests failed); bd3 written after its code and proven by a per-row query added and removed (the test failed). Track checks: `bun run --cwd apps/api test src/test/forecast/discontinue` 99 pass, 0 failing test, 3 route files cannot load (`ParamProdevReferenceBomSchema` S9a link; DEFERRED: `discontinue.routes.test.ts`, `material.routes.test.ts`, `sign-off/sign-off.routes.test.ts`); typecheck 300 `error TS`, none in the scope paths; `check:conventions` 0 error; `check:arch` 125 pass; `check:parity` 0 error.
Re-review: continuation (CODE review round 2, findings bd1 F1, bd2 F1, bd1 F2, bd2 F2, bd3 F1). bd1 F1 and bd2 F1 (S18, S22): `countMaterialReadRows` now returns the SUM of the anchor count and the Work Order count, not the larger one, so a month whose two reads together hold more rows than the cap is refused before any read. The anchor count keeps the BR1 filter, which is already the filter of the anchor read (`DISCONTINUE_FG_WHERE`: FG, DISCONTINUE, not in Trash, one counted recipe line); the read stays unchanged, so the material result stays unchanged. A count over raw anchors that fail BR1 would refuse a month whose read holds fewer rows than the cap, so test (a) proves the opposite: two anchors of FG items without a recipe do not count, and a cap of 1 exports. Test (b), `anchors and Work Orders each under the cap, but their sum over it`, ran RED (resolved instead of 400) before the edit; it asserts only 2 Prisma calls. bd1 F2 and bd2 F2 (T09): the `pg.Client.prototype.query` spy of `material-work-order.service.test.ts` is restored in a `finally` block. bd3 F1: not reproducible. `buildMaterialReportCsv` filters the rows to the selected ids before the CSV build, and the selected count is within the cap, so the render never holds more rows than the cap; test `bd3 F1 (code review r2)` keeps this as evidence (cap 2, 2 selected ids, a month with 3 rows and a merged Work Order item: exactly 2 data lines). Track checks: `bun run --cwd apps/api test src/test/forecast/discontinue` 102 pass, 3 route files cannot load (`ParamProdevReferenceBomSchema` S9a link; DEFERRED: `discontinue.routes.test.ts`, `material.routes.test.ts`, `sign-off/sign-off.routes.test.ts`); typecheck 300 `error TS`, none in the scope paths; `check:conventions` 0 error; `check:arch` 125 pass; `check:parity` 0 error.
Status: PASS

## Routes reviewed: 12

| Route | Key | Other middleware |
|---|---|---|
| GET `/fg` | `forecast:rm:read` | `validate("query")` |
| GET `/fg/:fg_item_id/loss` | `forecast:rm:read` | `validate("param")`, `validate("query")` |
| PUT `/anchors` | `forecast:rm:adjust` | strict body, `logActivity` |
| DELETE `/anchors/:fg_item_id` | `forecast:rm:adjust` | param and query, `logActivity` |
| GET `/materials` | `forecast:rm:read` | query, `take` ≤ 500 |
| POST `/materials/work-orders` | `forecast:rm:workorder-write` | strict body with `idempotency_key`, `logActivity` only when not replayed |
| POST `/materials/report/csv` | `forecast:rm:read` | rate limit 30/min, `bodyLimit` 16 MiB, `logActivity` |
| GET `/sign-off` | `forecast:rm:read` | unchanged in this track |
| POST `/sign-off`, `/sign-off/revoke` | `forecast:rm:finalize` | `forbidActAs`; unchanged in this track |
| POST `/sign-off/approver`, `/approver/revoke` | any candidate-approve key | `forbidActAs`; unchanged in this track |

## Checklist

| Area | Result |
|---|---|
| Business rules (§0) | BR1–BR9, BR14 and AC1–AC11, AC16, AC17 have tests in `src/test/forecast/discontinue/`; the 3 route files are deferred (above) |
| Authorization (S01, S05) | Every route registers its key first (BSEC001). Actor from `c.get("user")` (S10). Route tests cover 401, 403 per key, 400, 404, 409, 413 (deferred, not yet run) |
| SQL (D04, D05, D09) | Raw SQL is tagged `Prisma.sql` only; `Prisma.join` for ids; sort from the `z.enum` whitelist; search bound; reads batched (6 reads per material view, N5). Finding 1 for the missing `take` |
| Input (H02, H03, S06) | Bodies strict; ids `z.guid`; `quantity` > 0, ≤ 999 999 999, 6 decimals; `search` ≤ 100; `take` ≤ 500 with `withListWindow`; report `selected_ids` ≤ `REPORT_MAX_ROWS` |
| Data exposure (H04, E04) | Mapped DTOs; `recommendationExact` is stripped by `toResponse`; no credential field |
| Integrity (S10–S14, D12–D14) | The save recomputes the rows on the server; the client sends the period and the key only. Idempotency: scope `operation:actor` + key + `request_hash` on `discontinue_work_order_batches`, stored in the same transaction, replay returns the first result, other payload 409, P2002 resolves to the winner. Lock order: unit SHARED, month advisory lock, items `FOR UPDATE`, item periods `FOR SHARE`, Work Orders `FOR UPDATE`. Updates are guarded by `version`, `status = DRAFT`, `source`; delete is guarded; stale → 409 `STALE_VERSION`. APPROVED, allocated, and finalized rows are skipped, never changed (S13). Anchor save and reset run under the month lock; the anchor write has no period guard by design (README Non-goals, old BR4) |
| Exports (S18) | Cap before the read (`countMaterialCandidates`, `assertReportSize`); formula guard `^[=+\-@\t\r]`; BOM and CRLF; rate limit; activity log |
| Third party (S23) | No outbound call; exchange-rate snapshot read from the database (`VALID_SNAPSHOT_WHERE`) |
| Logs (S26) | Activity descriptions carry the month, the year, counts, and database SKUs; the path id is a validated GUID |
| Organization scope (S09) | No new boundary |
| Dependencies | No new package; `check:audit` n/a |

## Coverage (owasp.md)

- Idempotency: found, ok. The Work Order save has `idempotency_key` with scope, key, and `request_hash` stored in its transaction; replay, conflict, and parallel tests exist (`material-work-order.service.test.ts`, `material-work-order.lock.test.ts`). Anchor upsert and reset need no key: the upsert is idempotent on the unique key, and a second reset is 404.
- Race conditions: not found. Checked the month lock, the item and Work Order row locks, and the guarded writes; held-lock tests exist.
- N+1: not found. Checked `listFg`, `getLoss`, `loadMaterialRows`, `applySave`: batched reads, one `createManyAndReturn`, one set-based UPDATE, one `deleteMany`.
- A01 Access control / API1 / API5 / API7: not found. 12 routes gated; no scoped row (global forecast data); no outbound URL. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found. `bodyLimit` on the report; CORS and headers unchanged.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no secret or credential handling in the diff.
- A05 Injection: not found. Tagged SQL; sort whitelist; CSV formula guard.
- A06 Insecure design / API6: not found. Abuse-case walk below; the report is rate limited.
- A07 Authentication / API2: n/a, the diff changes no auth code; sign-off routes keep `forbidActAs`.
- A08 Data integrity: not found. Activity log on each mutation; the replay writes none; posted Work Orders are never changed.
- A09 Logging and alerting: not found. No secret in a log; alerting has no rule.
- A10 Exceptional conditions: not found. `AppError` subclasses only (`NotFoundError`, `BadRequestError`, `ConflictError`, `PayloadTooLargeError`).
- API3 Object properties: not found. Strict bodies; the server computes the equivalent FG, needs, status, and actor.
- API4 Resource consumption: found, 🟡 findings 1 and 2 (pre-existing). `take` ≤ 500, report cap, 16 MiB body, and rate limit hold.
- API9 Inventory: not found. No new public route; no integration route.
- API10 Third-party APIs: n/a, no third-party call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /anchors | ok (anchor item must be a recipe component; AB1) | ok (upsert) | ok (403) | n/a | ok (>0, ≤ max, 6 decimals) | n/a | n/a |
| DELETE /anchors/:fg_item_id | ok | ok (second call 404) | ok (403) | n/a | n/a | n/a | n/a |
| POST /materials/work-orders | ok (body is period and key only) | ok (S11, AB2) | ok (403) | n/a | ok (server computes) | ok (APPROVED, allocated, finalized skipped) | n/a |
| POST /materials/report/csv | ok | n/a | ok (403) | n/a | n/a | n/a | ok (formula guard, cap, AB4) |
| GET routes | n/a | n/a | ok (403) | n/a | n/a | n/a | n/a |
