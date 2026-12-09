# Security review: item S3b-1 RM Recommendation, backend track (T15)

Scope: apps/api (`git diff 179dacf52..HEAD -- apps/api`, HEAD 7e6fdaa31; 60 production files, 73 test files)
Skill: backend-security-review
Findings: 1 low finding (F1, S22/T10 integrity). No high or medium finding. Details below.
Remediation: F1 is fixed in commit 9210763a7: `skuLabel` falls back to the ids when the SKU read fails. Test: `rm-forecast.work-order.routes.test.ts` → "security F1" (RED 500, GREEN 200).
Re-review: Done after the merge of origin/staging (ae86ce964) and the F1 fix. `check:security --base ae86ce964 --head HEAD`: exit 0, "security-quality: PASS (147 changed files, 1 security scope(s))". Full API test: exit 0, 12125 pass, 0 fail, 787 files. `apps/api gate`: exit 0. F1 closed; no open finding.

## Section result (route inventory)

Routes reviewed in `forecast/rm/rm-forecast.route.ts` after the change:

| Route | Gate |
|---|---|
| POST `/workorder/:item_id/approve` | `requireAnyPerm(3 approve keys)` first, then `forbidActAs`, `validate(param)`, `validate(json)`. The service checks the bucket key after the row lock. |
| PUT `/workorder/:item_id/correction` | `requireAnyPerm(3 correction keys)` first, then `validate(param)`, `validate(json)`. Bucket key check in the service. |
| DELETE `/workorder/:item_id/correction` | Same as PUT. |
| POST `/run` | `requirePerm("forecast:rm:run")`; `enqueue()` refuses with 409 `RM_ENGINE_NOT_ON_ITEMS` before the lock and the queue. |
| All other item routes (`/:item_id`, `/reset/:item_id`, `/planning/*`, `/workorder/*`, `/report/*`) | `requirePerm` first in every registration. No route without a gate. |
| `/anchor-groups/*` | Removed (folder deleted, route unregistered). |

## Checked, no issue

- **Authorization (S01, S05).** Every registration starts with `requirePerm` or `requireAnyPerm`. The `validate(...)` calls come after it. `forbidActAs` is on approve, as on every Purchase candidate approve route. The Purchase correction routes also have no `forbidActAs`, so the new correction routes match them.
- **Bucket key check.** `assertBucketPermission` reads `actor.perms` of the token. It runs in the transaction after `lockUnitsOf...` and `lockWritableItem`. A token that holds the approve key of another bucket gets 403 (`approveItemWorkOrder`, `saveItemCorrection`, `deleteItemCorrection`). `is_system` passes, as in the Purchase flow.
- **IDOR on `item_id`.** The param is `z.guid()`. `lockWritableItem` selects only items with `deleted_at IS NULL`, not an excluded SKU, and `type = 'RM'` or an FG with `plan_purchase`. Any other id gives 404 `ITEM_NOT_WRITABLE`. The data is not scoped per user in this module, so the 404 is the only scope check that applies (S09: no tenant claim).
- **Raw SQL (D04).** All new `$queryRaw` calls are tagged templates or `Prisma.sql`. `Prisma.join` binds every id list. The only `Prisma.raw` is `Prisma.raw(column)` in `assertNoPurchaseAllocations`. The type `OwnerColumn = "rm_id" | "item_id"` limits it to two code constants. `HAS_FORECAST_SQL` and `LIVE_WAREHOUSE_ROLES` are code constants. No `$queryRawUnsafe`.
- **N+1 (D09).** No `await` inside a loop over rows. The one loop with an await (`rm-forecast.read.shared.ts`, item batches of `BATCH_SIZE`) runs one `findMany` per batch, not per row. `skusOf` is one query per request. `fetchPlanningGroupMap` and `loadAnchorTesterRmIds` read the whole page in one query each.
- **Input bounds (S22, D10).** `item_ids` and `rm_slugs`-replacement arrays have `.min(1).max(500)`. Ids are `z.guid()`. The activity description is truncated by `describeFor`, so 500 SKUs in a log line do not break the write.
- **RM run 409.** `enqueue()` calls `refuseRmEngineRun()` first. No Redis lock is taken and nothing is queued. The worker `processForecastRmRunJob` parses the payload, frees `lockToken`, and throws `UnrecoverableError`. It writes nothing. A job that was queued before the deploy cannot run the old engine.
- **Item permanent delete guard.** `HAS_FORECAST_SQL` covers every `onDelete: Restrict` table that holds `item_id` in the RM planning domain: `rm_work_orders`, `rm_work_order_changes`, `rm_recommendation_corrections`, `rm_planning_notes`, `rm_planning_note_revisions`, `rm_forecasts`, `rm_safety_stocks`, `rm_forecast_model_decisions`, plus `forecasts` and `fg_safety_stocks`. The Cascade tables (`raw_material_forecast_params`, `rm_need_overrides`, `rm_planning_visibility`) are configuration, as `data.md` says. The guard runs in the same SQL as the trash lock, in `readTrashReasons` and `cleanItemTrashIn`.
- **Idempotency and races (S11, D12, D14).** The new approve and correction endpoints call `approveWorkOrderWithClient`, `saveCorrectionWithClient`, `deleteCorrectionWithClient` of the Purchase candidate service. Those carry the existing version and state checks. The lock order is unit lock, then item row lock, then bucket check. This matches the documented order.
- **Data exposure.** Responses are parsed through `ResponsePurchaseRmCandidateWorkOrderSchema`. Error text carries the permission key name only (same as Purchase).
- **Identity.** The actor comes from `c.get("user")`. The body has no actor, owner, status, or amount field the server trusts (S10).
- **Organization scope (S09).** The change adds no tenant boundary.
- **Dependencies.** No dependency changed. `check:audit` not needed.

## Findings

### 🟡 F1 (low): read after commit can turn a committed write into a 500 (S22, T10)

File: `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts` (`skuLabel`, used by `saveWorkOrderHandler`, `approveWorkOrderHandler`, `saveCorrectionHandler`, `deleteCorrectionHandler`, and the planning and reset handlers).

Risk: `skuLabel` calls `rmForecastService.skusOf` after the service transaction commits and before `logActivity`. If that read fails (pool exhaustion or a DB timeout), the client gets a 500 for a write that is already saved. A client that retries an approve or correction then hits the state check. An approve gets 409, not a double effect. The risk is a wrong error message and a missing activity log, not data corruption.

Proposed fix: wrap the lookup in `skuLabel` in `try/catch` and fall back to the ids, or load the SKU inside the service transaction and return it in the result. Add one controller test with a failing `skusOf` that expects the 200 response.

## Observations (no security finding)

- `RunForecastRmRequest` in `rm-forecast.run.shared.ts` and the manual-update path still use `rm_slug` (S3b-2, BR22). The controller passes the `item_id` as `rm_slug`, so those writers return 404 for every id until S3b-2. No row changes. This is a functional gap that the plan covers in S3b-2.
- `run.service.ts`: the code after `refuseRmEngineRun()` in `enqueue()` is unreachable until S3b-2. This is a note for the code review, not a risk.

## Coverage (owasp.md)

| Item | Result |
|---|---|
| Idempotency | found: none new. The new endpoints reuse the Purchase candidate functions and their version and state checks (S11). |
| Race conditions | not found. Unit lock then item row lock `FOR UPDATE`, in one transaction. Race tests exist in `rm-write-eligibility.race.test.ts`. |
| N+1 | not found. Checked every loop of the diff (see above). |
| A01 / API1 BOLA | not found. 404 through `lockWritableItem`; param is a guid. |
| API3 property level | not found. Responses are parsed DTOs; request carries ids and quantities only. |
| API5 function level | not found. Bucket key check in the service, plus route `requireAnyPerm`. |
| A03 / injection | not found. Tagged templates only; one `Prisma.raw` of a typed constant. |
| A04 / API6 business flow | not found. RM run is refused with 409 before any lock. |
| API4 resource use | not found. `.max(500)` on id arrays; batch reads. F1 is the only point. |
| A05 / A02 misconfiguration | n/a. No config, CORS, or env change. |
| A06 components | n/a. No dependency change. |
| A07 / API2 authentication | n/a. No auth change; `forbidActAs` kept on approve. |
| A08 integrity / jobs | not found. Worker parses the payload and refuses. |
| A09 logging | found: F1 (low). Descriptions use SKU or id; no secret. |
| A10 / API7 SSRF | n/a. No outbound call added. |
| API8, API9, API10 | n/a. No new public route, no third-party call, no new inventory of old API versions. |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /workorder/:item_id/approve | ok (S10) | ok (state check, 409) | ok (bucket key 403) | ok (404) | n/a | ok (approved WO refused) | n/a |
| PUT /workorder/:item_id/correction | ok | ok (`expected_version`) | ok (bucket key 403) | ok (404) | ok (schema range) | n/a | n/a |
| DELETE /workorder/:item_id/correction | ok | ok | ok (bucket key 403) | ok (404) | n/a | n/a | n/a |
| POST /run | ok | ok (409 always) | ok (`forecast:rm:run`) | n/a | n/a | n/a | n/a |

## Commands (this launch)

- `bun run --cwd apps/api typecheck`: exit 134 (V8 out of memory, SIGABRT) without `NODE_OPTIONS`. With `NODE_OPTIONS=--max-old-space-size=8192`: exit 0 (L067).
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (conventions 0 error, arch 91 pass, tsc ok).
- `bun run check:parity`: exit 0.
- `git fetch origin main staging`: exit 0. `check:security` before this file existed: exit 1, only "Security evidence file is required".
- `bun run --cwd apps/api test` (parallel): exit 0, 12006 pass, 0 fail, 772 files.
- L521 base checks at 25de6dc41 (detached worktree, database `flamboyan_s3b_base_test`, Redis 6382 DB 4): `prodev.item-params` 5 pass; `purchase/po` 1078 pass, twice; `candidates.service.test.ts` 26 pass. All pass on base.
- Same tests on HEAD: `prodev.item-params` 5 pass; `purchase/po` run 1: 1 fail (`audit review F1: 500 fully allocated Work Orders...`, 60 s timeout, with a follow-on "Unhandled error between tests"); run 2: 1083 pass; `candidates.service.test.ts` alone: 26 pass. Treat the single failure as a flaky timeout: it did not repeat in two other runs and in the full suite.

Status: PASS
