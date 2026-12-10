# Security review: item S3b-2 RM engine on items, backend track (security row before T14)

Scope: apps/api (`git diff 48310b0e8..HEAD -- apps/api`, HEAD 380b81acc; tasks T8–T13; 16 production files, 25 test files)
Skill: backend-security-review
Findings: no high or medium finding. Two low findings: F1 (O1, S22/D14 integrity window of a run) and F2 (O3, S22 resource limit of the list read). O2 and O4 are "no finding". Details below.
Remediation: see the "Remediation" section below (commit 0ce262020): F1 fixed, nits fixed, F2 accepted risk by the orchestrator.
Re-review: Read the whole be diff once and re-read the routes, `lockWritableItems`, the settings save, and the worker. The scan before the evidence commit printed "Security evidence file is required" (exit 1), as expected. After the remediation commit, the scan result is in "Re-review scan output" below.
Status: PASS

## Remediation

Commit `0ce262020` (`fix(api): refuse an RM run chunk while FG Forecast is active`).

- **F1 (fixed).** `processRmRunChunk` calls `assertRmRunModeInactive(tx)` as its first statement, inside the chunk transaction and before any lock or write. A settings save waits for the running chunk. A later chunk refuses with 409 `RM_RUN_FG_FORECAST_ACTIVE`, and `runRmForecast` ends the run with the saved count. Cost: one `FOR SHARE` read per chunk, not per row (D09 holds).
  Test (`rm-forecast.run.shared.test.ts`, "FG Forecast turns active after chunk 1 commits"): chunk 1 commits one row, the setting turns active, chunk 2 answers 409 and writes no `rm_forecasts` or `rm_safety_stocks` row, and the chunk 1 row stays. RED first: exit 1 (1 fail, 44 pass); GREEN after the fix. The test runs the two chunks of a run as two chunk transactions, because a real run splits at 500 items (`FORECAST_RUN_CHUNK_SIZE`).
  Two chunk tests that call `processRmRunChunk` directly (`processRmRunChunk` suite, `rm-forecast.run.lookup-count.test.ts`) now set FG Forecast inactive first, because the chunk reads the mode.
- **Nits (fixed).** Spacing in `buildForecastItemKeyWhere = (` and `ITEM_NOT_ACTIVE = "`. `Prisma.raw("item_id")` in `rm-forecast.reset.shared.ts` is now ``Prisma.sql`item_id` `` with no behavior change.
- **F2 (accepted risk).** The orchestrator accepts it; no change. The catalog-size note and the follow-up belong to the PR and the plan.

## Section result (route inventory)

No route, controller, route-level schema, or `@erp/shared` file changed in T8–T13 (`git diff` of `*.route.ts`, `*.controller.ts`, `packages/` is empty). The routes below were read again in full, because the services behind them changed.

| Route | Gate |
|---|---|
| POST `/run` (`run.route.ts:12`) | `requirePerm("forecast:rm:run")` first, then `validate("json", …)` with `item_id` as `z.guid()`, `horizon` 1–12, year 2000–2100, and the period refine. |
| GET `/run/:jobId` | `requirePerm("forecast:rm:run")`, `validate("param")`, `jobId` max 150. The service checks `actorEmail` of the job against the caller and answers 404 otherwise. |
| PATCH `/manual-update` | `requirePerm("forecast:rm:adjust")`, `validate("json")` with the exactly-one refine. |
| PATCH `/safety-ratio`, `/safety-percentage` | `requirePerm("forecast:rm:adjust")` first, `validate("json")` (ranges −100…999.99). |
| PATCH `/bulk-reset` | `requirePerm("forecast:rm:adjust")`, `validate("json")`, `item_ids` `.min(1).max(500)` of `z.guid()`. |
| DELETE `/reset/:item_id` | `requirePerm("forecast:rm:adjust")`, `validate("param")`. |
| GET `/`, `/:item_id`, `/export` | `requirePerm("forecast:rm:read")`, `validate("query"|"param")`; `take` max 500, `search` max 100. |
| Work Order, correction, approve, planning, report routes | Unchanged since S3b-1 (see `2026-12-09-item-s3b1-rm-recommendation-be-security.md`). |

## Open items O1–O4 (orchestrator)

### O1 (T10): mode read `FOR SHARE` in autocommit, a settings save during a long run is not blocked

Result: **low finding F1** (below). No high or medium impact.

Evidence:

- `assertRmRunModeInactive` (`rm-forecast.run.shared.ts:1128`) runs `SELECT … FOR SHARE` on the `$queryRaw` of the pool client. Without a transaction the lock ends when the statement ends. It protects only against a settings save that is open at that moment (it waits and then reads the saved value).
- `run()` (`rm-forecast.service.ts:2543`) calls it, then `runRmForecast`. `runRmForecast` reads the mode again with a plain `findUnique` (`getRunSetting`, line 788) and then writes in chunks of 500 items. Each chunk is its own transaction (`FORECAST_RUN_CHUNK_SIZE`, timeout 120 s). `processRmRunChunk` does not read the mode.
- `updateGlobalSettings` (`settings.service.ts:254`) takes `FOR UPDATE` on the singleton row. Nothing makes it wait for a running run, and nothing makes the run notice it.
- Window: from the first read to the last chunk. A global run with many items can take minutes.

Integrity risk: if a planner turns FG Forecast active during that window, the run still writes item `rm_forecasts`, `rm_safety_stocks`, and `rm_forecast_model_decisions` rows after the mode is FG. The FG-mode reader passes stored item rows to the mapper (`rm-forecast.read.shared.ts:159`), so a stale RM_ENGINE row can show in the FG mode screen. Finalize or manual writes could then act on it. No data of another module changes, no money or stock moves, and `bulk-reset` removes the rows. The same class already exists on purpose for `/manual-update`, `/safety-ratio`, and `/safety-percentage`: `lockWritableItem` takes no mode check for a regular item (see Observation 1), and `api.md` does not gate them by mode. The role needed is `forecast:rm:run` plus a settings-write role, so this is not an attacker path.

Proposed fix (D14, same pattern as `findExcludedOthersItemIds`): call `assertRmRunModeInactive(tx)` as the first statement of `processRmRunChunk` (one `FOR SHARE` read per chunk, inside its transaction). A settings save then waits for the running chunk, and every later chunk refuses with 409 `RM_RUN_FG_FORECAST_ACTIVE`. `runRmForecast` already turns a chunk error into the "gagal pada sebagian item" message with the saved count. Add one test: flip the mode between two chunks (500 + 1 items) and expect the second chunk to write nothing.

Alternative (accepted risk): keep the code, and write in `api.md` and the PR that a mode switch during a run can leave item rows of the old mode, removed by Reset. This is acceptable only if the orchestrator confirms Observation 1 is intended.

### O2 (T11): `propagateOthersBaseForward` awaits `upsertOthersForecastRow` in a loop

Result: **no finding** (D09, S22).

Evidence: the loop is over a constant 11 periods (`Array.from({ length: 11 })`, `rm-forecast.mutation.shared.ts:142`), for one item of one request. The count does not depend on the body. The existing rows are read in one `findMany` before the loop; the blocked periods are skipped. The cost is at most 11 × (1 `updateMany`, 1 `findUnique`, 1 `create`) = 33 statements inside one transaction, with one item row lock held. Nothing in the request can raise it: `item_id` is one guid, and the endpoint has `requirePerm("forecast:rm:adjust")`. This is not a loop over user rows, so D09 does not make it a DoS vector. The loop is pre-existing; the diff only changes the keys. Optional later cleanup (not required): one `createMany` for the missing months.

### O3 (T12): `loadEngineOrderKeys` loads usage for every planned item before filters

Result: **low finding F2** (below).

Evidence:

- `getForecastRm` (`rm-forecast.read.shared.ts:748`) passes `[...needs.keys()]` to `loadEngineOrderKeys` in RM_ENGINE mode when `sortBy` is not `need_produce`. In RM_ENGINE mode `needs` holds every planned item (`loadStoredEngineNeeds`, `rm-planning.source.shared.ts:2424`). So one list request reads the item usage of the whole catalog, before `search`, category, and `take` apply.
- `loadItemUsageMap` runs 1 item read + 1 issuance `groupBy` + 1 recipe-line read + 1 issuance read of the recipe owners + 1 unit-level read (≤5 statements, no per-row await). D09 holds. The statements carry `id IN (<all planned ids>)`, so the size grows with the catalog, not with the caller.
- The FG-mode path (`loadItemBomNeeds`) already reads the whole catalog per request, so the new cost is the same order as today. `take` has a hard max of 500 (D10), and the report paths have `maxRows`.
- Risk: a user with `forecast:rm:read` can call the list in a loop. Each call costs ≈5 statements over the catalog. No row count of the response is amplified. The Hono 60 s timeout stays on. The database has no `statement_timeout` (S22 says to report a slow or unbounded query).

Proposed fix: (a) accept for the current catalog size and note the catalog-size assumption in the PR; or (b) compute the order key in SQL for the page (one statement with `LIMIT`) as `loadBufferedItemNeedProduce` does; or (c) cache the order keys per `(anchor, mode)` for a few seconds. Option (a) is enough for this PR. Add the follow-up to the plan if (a) is chosen.

### O4 (T11): `/bulk-reset` counts unknown ids in `skipped_count` and answers 200

Result: **no finding** (S05, S09, H04).

Evidence:

- Reset data is not scoped per user in this module (S09: no tenant claim). The only authority is `requirePerm("forecast:rm:adjust")`. A 404 for an unknown id would protect nothing, because a planner with this key can list every planned item.
- The response holds three numbers: `forecast`, `safety_stock`, `skipped_count`. It does not say why an id was skipped (unknown, Trash, excluded Others, FINALIZED, or no row). An id of another category is not revealed. No leak.
- The query reads `tx.item.findMany({ where: { id: { in }, deleted_at: null } })`; a Trash item is skipped. Excluded Others items are skipped through `findExcludedOthersItemIds` in the same transaction (BE-SEC-04). The delete runs by exact key `(item_id, month, year)` of rows that were locked `FOR UPDATE` and are not FINALIZED. No old RM row can match (`item_id` filter, AB1).
- The single reset (`/reset/:item_id`) answers 404 through `lockWritableItem`. The difference is by design: a bulk call skips, as on `main`.
- Note (see Observation 2): `bulk-reset` does not require BR1 eligibility (type and `plan_purchase`) for an id; it deletes the rows of any non-Trash item that has them. Only stale rows can match.
- The `api.md` row lists 404 for `/bulk-reset`. The code answers 200 with `skipped_count`. The fix is documentation (T19): remove 404 from the `/bulk-reset` row, keep it for `/reset/:item_id`.

## Other checks requested

- **requirePerm and validate on every new or changed route.** No route was added or changed. All 9 routes above carry both in the right order (`requirePerm` first). BSEC001 and BSEC002 hold; the scan prints no finding.
- **The 409 path enqueues nothing.** `enqueue()` (`run.service.ts:59`) calls `assertRmRunModeInactive(prisma)` first. It runs before the Redis `SET NX` lock, before `getJob`, and before `enqueueForecastRmRun`. The targeted-item 404 also runs before the lock. Test: `rm-forecast.run.route.test.ts` (AC33).
- **Job payload (J04).** The payload is `request` (`item_id`, period, horizon, `model_used`), `actorEmail`, `actAsActorEmail`, `lockToken`. No secret, no file content, no row data. `lockToken` is a server-made UUID. The worker parses `job.data` with `ForecastRmRunJobPayloadSchema` and the `request` again with `RequestForecastRmSchema.pick` before use (BSEC005). The worker frees the global lock on the final attempt and on the 409 refusal, and it throws `UnrecoverableError` so a retry does not repeat the refusal. A targeted run takes no lock.
- **Raw SQL (D04, BSEC003).** Every new `$queryRaw` and `$executeRaw` is a tagged template or `Prisma.sql` with `Prisma.join` for lists. `Prisma.raw("item_id")` (`rm-forecast.reset.shared.ts:830`) takes a literal constant (nit: it can be written as plain SQL text). `bufferedItemNeedProduceSql` binds the buffer percentage as a parameter. `LIVE_WAREHOUSE_ROLES` is a code constant. The diff has no `LIKE`, no `$queryRawUnsafe`. The item search (`fetchItemPlanningScope`) did not change; it uses Prisma `contains`, which binds and escapes the value. Nothing in this diff builds a `LIKE` string, so no `%` or `_` escape is needed.
- **N+1 (D09).** No `await` in a loop over rows in the new code except the constant-bound loop of O2 and the corrupt-value halving `readBatch` of `findEligibleItemsForRun` (error path only, `O(log n)` depth). The read loop over `BATCH_SIZE = 1000` item batches runs ≤3 statements per batch, and the list `take` max of 500 keeps it at one batch.
- **Error messages.** Domain errors carry Indonesian text with a SKU or the code `RM_RUN_FG_FORECAST_ACTIVE`. No Prisma text, path, or stack. The status endpoint returns the constant `RUN_FAILED_ERROR` for a failed job. The aggregated message "gagal pada sebagian item (…): <message>" (`rm-forecast.run.shared.ts:2243`) stays in the job failure and the worker log, not in the status response.
- **Activity log.** `enqueueHandler` logs the enqueue; the worker logs the finished run through `logActivityFor(auditIdentityFromJob(payload))`, which keeps the act-as identity. The reset and manual writes log inside the transaction. The SKU in a description comes from the database, not from the body.
- **Concurrency and lock order (D12, D14).** Run chunk: item rows `FOR UPDATE` in id order, then `rm_forecasts` rows in `(item_id, year, month)` order. Manual update: item row, then the forecast row. Reset and bulk reset: Work Order lock, then forecast rows. No path takes the forecast row and then an item row. FINALIZED rows are protected by `WHERE status <> 'FINALIZED'` in the upsert and by the `status` guard in each update (BR27). Safety-percentage upsert is on the unique `item_id` key.
- **Idempotency (S11).** The run and the writes carry no `idempotency_key`; this matches S3b-1 and `main`. A repeated run upserts the same keys. A repeated manual update sets the same value. A repeated global run is stopped by the Redis lock and the fixed queue job id (AB5). No new money or stock posting.
- **Dependencies.** No dependency or schema change. `check:audit` is not needed.
- **Organization scope (S09).** No tenant boundary added or claimed.

## Findings

### 🟡 F1 (low): a settings save during a run does not stop the run (S22, D14) — O1

File: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:1128` (`assertRmRunModeInactive`) and `:554` (`processRmRunChunk`, no mode check).

Evidence and impact: see O1. Rows keyed to items can be written in RM_ENGINE form after FG Forecast became active. Reversible by Reset. Role needed: `forecast:rm:run`.

Proposed fix: `await assertRmRunModeInactive(tx)` as the first statement of `processRmRunChunk`, plus one chunk-level test (flip between two chunks). Or the accepted-risk statement of O1.

### 🟡 F2 (low): the list read in RM_ENGINE mode reads the usage of every planned item (S22, D10) — O3

File: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:748` (`loadEngineOrderKeys`, `scopeNeeds`).

Evidence and impact: see O3. Cost grows with the catalog, not with the request; no N+1; same order as the FG-mode path today.

Proposed fix: accept with a catalog-size note, or order in SQL for the page, or cache the order keys for a few seconds.

## Observations (no finding)

1. `/manual-update`, `/safety-ratio`, and `/safety-percentage` call `lockWritableItem`, which checks the item but not the FG Forecast mode for a regular item (only Others items read the mode). In FG mode they can write item rows. The docs list 409 for them and give no mode rule. ARC should say whether the writes are intended in FG mode. If they must be refused, one shared guard in `lockWritableItems` closes F1 and this point together.
2. `/bulk-reset` skips instead of refusing an id that BR1 does not plan (an FG item without `plan_purchase`, an excluded SKU). Only stale rows can match, and removing them is harmless. AB2 asks for 404 or 422 "per write"; confirm that a skip is accepted for the bulk call and put it in `api.md` (T19).
3. Style nits for the code review: `export const buildForecastItemKeyWhere =(` (missing space, `rm-forecast.reset.shared.ts`), `ITEM_NOT_ACTIVE ="…"` (`rm-forecast.run.shared.ts`), and `Prisma.raw("item_id")` for a literal.

## Abuse-case walk (mutating endpoints in scope)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/run` | ok: body has ids, period, model; actor from the token (S10) | ok: global Redis lock + job id; upsert is idempotent | ok: 401/403 tests | ok: status 404 for another actor's job (S05) | ok: horizon 1–12, year range | ok: FINALIZED rows kept (BR27) | n/a |
| PATCH `/manual-update` | ok: server computes need and stock | ok: same value, one row | ok | ok: 404 unknown, Trash, unplanned | ok: ratio −100…999.99 | ok: 409 on FINALIZED | n/a |
| PATCH `/safety-ratio`, `/safety-percentage` | ok | ok: upsert on `item_id` | ok | ok: 404 | ok: ranges | ok: 409 on FINALIZED | n/a |
| PATCH `/bulk-reset`, DELETE `/reset/:item_id` | ok | ok: second call deletes 0 rows | ok | ok: unknown id skipped (O4); single 404 | ok: max 500 ids | ok: FINALIZED never deleted; Work Order guard | n/a |
| GET `/`, `/:item_id` | n/a | n/a | ok: `forecast:rm:read` | ok | ok: `take` ≤ 500 | n/a | n/a |

## Coverage (owasp.md)

| Item | Result |
|---|---|
| Idempotency | not found: no new posting; the run and writes upsert on a unique `item_id` key (S11 n/a for non-posting writes, as in S3b-1). |
| Race conditions | found, low: F1 (mode flip during a run). Row locks and lock order hold elsewhere (D12, D14). |
| N+1 | not found: every list is one batched statement; the only loops with `await` are the 11-period loop (O2) and the error-path halving. |
| A01 / API1 BOLA | not found: no per-user data; 404 through `lockWritableItem`; status endpoint checks the job owner. |
| A01 / API5 function level | not found: `requirePerm` first on every route; the keys match read, adjust, and run. |
| A02 Misconfiguration | not found: no CORS, header, or env change. |
| A03 Supply chain | n/a: no dependency change. |
| A04 Cryptographic | n/a: no change. |
| A05 / API3 Injection and property exposure | not found: tagged SQL only; responses are mapped DTOs; no new field with secrets. |
| A06 Insecure design | found, low: F1, F2. |
| A07 / API2 Authentication | not found: no change. |
| A08 Integrity | not found: payload parsed in the worker; FINALIZED rows kept. |
| A09 Logging | not found: enqueue and finish logged with the act-as identity; no secret in a description. |
| A10 Exceptional conditions | not found: 409 and 404 are domain errors; the failed-job message is a constant. |
| API4 Resource consumption | found, low: F2. Bounds hold elsewhere: `take` ≤ 500, `item_ids` ≤ 500, chunk size 500, 60 s timeout. |
| API6 Sensitive flows | not found: the global run is protected by the lock and the job id. |
| API7 SSRF | n/a: no outbound request. |
| API8 Misconfiguration | not found. |
| API9 Inventory | not found: no route added; `api.md` rows get the T19 fix (O4). |
| API10 Unsafe consumption | n/a: no third-party input. |

## Commands run

| Command | Exit | Summary |
|---|---|---|
| `git diff 48310b0e8..HEAD -- apps/api/` (stat and full diff to `/tmp/item-s3b2-rm-engine/`) | 0 | 41 files, 3531 insertions, 2368 deletions; 16 production files |
| `bun run check:security -- --base 48310b0e8 --head HEAD` (before the evidence commit) | 1 | "Security evidence file is required for changed backend/frontend scope"; 0 findings, 1 evidence error. Expected: this file was not yet committed. |

## Re-review scan output

Re-review: `bun run check:security -- --base 48310b0e8 --head HEAD` after the remediation commit `0ce262020`: exit 0, `security-quality: PASS (41 changed files, 1 security scope(s))`.

Output of the first scan after the evidence commit: exit 0, `security-quality: PASS (41 changed files, 1 security scope(s))`.
