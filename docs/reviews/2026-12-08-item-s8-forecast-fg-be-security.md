# Security review: item S8 forecast FG (backend track)

Scope: apps/api (src/modules/application/forecast, src/modules/application/item/{fg,import,shared}, src/modules/integration/forecast-group, src/lib/planning, src/worker.ts, src/config/queue.ts) and the wire contract in packages/shared (forecast, item, integration/forecast-group)
Skill: backend-security-review
Diff: `git diff 0942b7d90..HEAD -- apps/api packages/shared` (205 files; T7–T17). Reviewer: claude:sonnet (the building session). Date: 2026-12-08.
Findings (all fixed, see Fixes): 3 should-fix findings (no must-fix): F1 `POST /api/app/forecast/run` writes no activity log in the controller (S02, pre-existing); F2 the group `members` array has no `.max()` (S22, pre-existing, contract); F3 `findFrozenMonths` has no `item_id` filter and no caller (AB3, dead code).
Remediation: F1 add `logActivity(c, "CREATE", ...)` in `enqueueHandler` (the run worker already logs the end of the run). F2 ARC adds `.max(N)` to `members` in `packages/shared/src/forecast/settings/group.schema.ts` (contract lock). F3 delete `findFrozenMonths` from `forecast.period-lock.shared.ts` (its test callers, if any, move to `findFrozenItemMonths`), or add `AND item_id IS NOT NULL`.
Fixes: F1 fixed in 3d20abaeb (`enqueueHandler` calls `logActivity("CREATE")` with the item id or "semua FG" and the start month; test "202 writes one CREATE activity row", RED before the edit, GREEN after). F2 fixed by ARC in 22b5d452d (`FORECAST_GROUP_MEMBERS_MAX = 500`); 3d20abaeb adds the route test with 501 members (422 on POST and PUT). F3 fixed in 3d20abaeb (`findFrozenMonths` deleted; CodeGraph and grep found no caller, in production or in tests, so no `item_id` filter was needed).
Re-review: run on the delta `22b5d452d..3d20abaeb`. The log text holds an item id, a month, and a year only (no personal data). The route keeps `requirePerm("forecast:run")` before `validate`. No new query, route, or dependency. `bun run check:security` result is recorded in the worker report of this launch (exit 0 after this file).
Section result: F1–F3 fixed and re-checked, no open finding.
Status: PASS

## Routes reviewed

| Group | Routes | Gate |
|---|---|---|
| `forecast.route.ts` | list, export, detail, adjust (3), safety (2), finalize (2), unfinalize (2), delete period, reset, bulk reset (2), reports (4) | `requirePerm` on every route: `forecast:read`, `forecast:adjust`, `forecast:finalize`, `forecast:unfinalize` |
| `run/run.route.ts` | POST run, GET status | `forecast:run` |
| `settings/settings.route.ts` | 17 routes | `forecast:read`, `forecast:settings`, `forecast:horizon-settings`, `forecast:history-clear`, `requireAnyPerm` where it is an existing multi-role route |
| `sales-analytics` | 5 routes | `forecast:read` |
| `item/fg/fg.route.ts`, `item/import/import.route.ts` (FG) | CRUD, bulk, import | `item:fg:read/write/delete`; forecast fields add `forecast:read` + `forecast:settings` in the controller |
| `integration/forecast-group` | GET `/` | integration scope `integration:forecast-group:read` |

## Findings

### 🟡 Should fix

1. **`apps/api/src/modules/application/forecast/run/run.controller.ts:9` — `enqueueHandler` (POST) does not call `logActivity` (S02, A09).**
   Base `0942b7d90` has the same gap (0 calls), so it is pre-existing. The worker writes `logActivityFor` at the end of the job, but a rejected or queued request leaves no trace of who asked.
   Risk: an actor starts a global run (a 1-hour global lock) and a 409 or 404 attempt is invisible in the activity log.
   Fix: after `runService.enqueue` returns, call `logActivity` with action `CREATE` and a text that holds the item id (or "all FG items") and the start month and year. Use ids and numbers only.

2. **`packages/shared/src/forecast/settings/group.schema.ts:55` — `members: z.array(RequestForecastGroupMemberSchema)` has no `.max()` (S22, API4).**
   Unchanged from the base, but S8 raises the member table from FG rows to all FG items, and `settings.service.ts` loads and writes all members in one request.
   Risk: a user with `forecast:settings` sends a very large array and holds a long transaction.
   Fix: ARC adds `.max(500)` (or the largest group size from the data), and the API test sends max + 1 and expects 422. The contract is locked, so this is an ARC task.

3. **`apps/api/src/modules/application/forecast/internal/forecast.period-lock.shared.ts:39` — `findFrozenMonths` has no `item_id IS NOT NULL` filter (AB3, BR5).**
   No production caller uses it any more (`findFrozenItemMonths` replaced it). A later caller would count a FINALIZED old FG row as a frozen item month.
   Risk: an old finalized row freezes a month of an item run (BR5).
   Fix: delete the function. If a test still calls it, move that test to `findFrozenItemMonths`.

### Notes (accepted, no change)

- `forecast.stock.shared.ts` (`loadOpeningFgStock`), `forecast.types.shared.ts` (`FG_SELECT`, `FORECAST_ELIGIBLE_FG_STATUSES`) and the legacy `groupSalesJoin` / `loadForecastGroupRanks` in `forecast.safety-scope.shared.ts` stay for `recipe-bom.shared.ts` and RM planning (plan N3). T17 (`forecast-item-readers.arch.test.ts`) keeps every other S8 reader off them. `forecast.db.shared.ts` still lists `fGStock` and `fGIssuance` in the `ForecastReadDb` type. No reader calls them. Remove them in S3b.
- `upsertOthersForecastRow` runs once per period in a loop (`forecast.mutation.shared.ts:209`). The loop is bounded by the horizon (months), inside one transaction. Accepted.
- `writeGroupHistory` runs per group in `bulk.forecast.shared.ts:89` and `item-forecast.shared.ts:165,202`. A save touches 2 groups at most. An import batch holds 500 rows (`IMPORT_BATCH_SIZE`), so groups per batch ≤ 500. Accepted, because it runs in the worker and is not a request-path list.

## Coverage (owasp.md)

- Idempotency: n/a. No new stock, money, or document posting. The run uses the Redis `SET NX` global lock and a fixed BullMQ job id (AB2). Settings and item writes carry no `idempotency_key` today (pre-existing contract).
- Race conditions: not found. Checked: the global run lock (token compare-and-delete in `releaseGlobalLock`, released in the catch and in the worker `finally` path), the period advisory lock (`lockForecastMonthsExclusive`, `pg_advisory_xact_lock_shared`), `FOR UPDATE` row locks with a fixed `ORDER BY` in finalize, unfinalize, adjust, and safety updates, the group version fence (409 `STALE_VERSION`), and `updateMany ... count !== 1` → 409 on a group move. Held-lock race test exists (L381).
- N+1: not found on request paths. Checked: run (chunks of 500 items, one SQL per chunk, `loadLiveItemStock` one statement), read (one SQL per page, `Promise.all` of two batch reads), settings (`unnest` batch update), integration (one LATERAL read for all groups on the page), sales analytics (grouped aggregates). Loops with `await` are listed in Notes.
- A01 Access control / API1 / API5 / API7: found F1 (log only). Checked: every route has `requirePerm` or `requireAnyPerm` first; `item_id` params on reset, detail, adjust, and run answer 404 for an unknown, non-FG, or trashed item (`type: "FG"`, `deleted_at: null`; a FINALIZED anchor keeps its detail by design, AC11); AB1: `assertForecastAccess` runs before the transaction on create and update (any of `forecast`, `forecast_change`, `z_value`, `lead_time`, `safety_percentage`); the import execute refuses a preview with forecast cells for an actor without both keys (403) and stores the owner with the preview.
- A02 Misconfiguration / API8: not found. No CORS, header, or env change. `RECIPE_IMPORT` removal touched only the FG recipe worker registration.
- A03 Supply chain: n/a. No dependency change in the diff (`bun run check:audit` not needed).
- A04 Cryptography: n/a. No token, key, or hash change.
- A05 Injection: not found. No `$queryRawUnsafe`, `$executeRawUnsafe`, or `Prisma.raw` in the changed files; every raw query is a tagged template or `Prisma.sql`; `ILIKE` input is escaped (`likePattern`); sort and order keys come from enums.
- A06 Insecure design / API6: found F2. The member array is unbounded.
- A07 Authentication / API2: n/a. No auth change. The integration route keeps the integration scope; a PASETO token does not pass it (existing test group).
- A08 Data integrity: found F3. Checked: BR5 `item_id IS NOT NULL` on reset, finalize, unfinalize, period lock, and reads (join on `items`); the three CHECK constraints from the contract; old FG rows are never locked or written by the run; T17 arch test guards imports and table reads.
- A09 Logging and alerting: found F1. Checked: every other mutating handler of forecast, settings, item FG, and import calls `logActivity` (item forecast saves add one `describeItemForecast` row); log text holds ids, SKUs, and numbers only.
- A10 Exceptional conditions: not found. Errors are `AppError` subclasses (`NotFoundError`, `ForbiddenError`, `ConflictError`, `ValidationError`) with fixed Indonesian messages; no Prisma text reaches the response; `releaseGlobalLock` runs on the error path.
- API3 Object properties: not found. The integration `forecast-group` member drops `slug` (BR14, user-approved); members expose `code`, `name`, `role`, `status` only; the item response adds `forecast` for FG items only.
- API4 Resource consumption: found F2. Checked: report bodies keep `bodyLimit` (16 MiB); the integration page keeps `statement_timeout = '5s'`, a member cap per group (500), and a page byte cap; import rows are batched by 500.
- API9 Inventory: n/a. The old `/api/app/forecast/recipe/**` routes are removed (AC22, 404) and the mount is gone from `forecast.route.ts`. No new route outside the list above.
- API10 Third-party APIs: n/a. No outbound call in the diff.

## Abuse-case walk (mutating endpoints)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /forecast/run | ok (server reads items) | ok (global lock 409, fixed job id) | ok (`forecast:run`) | ok (404 non-FG) | n/a | ok (FINALIZED kept) | n/a |
| PATCH adjust / safety | ok (server computes need) | ok (row lock) | ok | ok (404) | ok (range in schema) | ok (FINALIZED refused) | n/a |
| PATCH finalize / unfinalize | ok | ok (exclusive month lock) | ok (own keys) | n/a | n/a | ok | n/a |
| DELETE reset / bulk / period | ok | ok | ok | ok (`item_id` not null, live FG) | n/a | ok (FINALIZED skipped) | n/a |
| POST/PUT /item/fg (forecast fields) | ok (AB1 gate before write) | ok (param upsert by `item_id`) | ok (403 without both forecast keys) | ok (404 id) | ok (z, lead time, % ranges) | n/a | n/a |
| POST /item/fg/import/execute | ok | ok (stored status, same job) | ok (403 with forecast cells) | ok (owner-scoped preview) | n/a | n/a | existing sanitizers |
| PUT/POST/DELETE /forecast/settings groups | ok | ok (version fence 409) | ok (`forecast:settings`) | ok (FG, live, ACTIVE only; RM 422) | ok (0–200) | n/a | n/a |
