# Security review: issuance mode, BE track

Skill: backend-security-review
Scope: apps/api (diff 093f0e29b..HEAD)
Date: 2026-11-30
Plan: docs/plans/2026-11-30-issuance-forecast-eligibility.md, task T12
Launch: checkpoint. No code or test changed. Fixes are proposed only.

Summary: 0 High, 0 Medium, 5 Low, 1 Info. No High or Medium finding is open.

Findings:

- **BE-SEC-01 (Low, A05, S22).** `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:221-222`
  - Scenario: The Others list search (T10) builds `%${input.search}%` without escaping `%` and `_`. A search for `%` returns every Others RM. The Others default path escaped the term before T10 (removed lines of the diff). The stored-need path still escapes it (`rm-forecast.read.shared.ts:345`). RM Issuance search escapes it (`issuance.service.ts:123-127`). No SQL injection: the value is a bound parameter, and the input is capped at 100 characters (`packages/shared/src/forecast/rm/rm-forecast.schema.ts:37`). The regular RM list already used this unescaped pattern before this branch. The scope search also matches `gi.group_name`, which changes the Others results but is not a security issue.
  - Fix: Move `escapeLike` to `apps/api/src/lib/` (it exists in two files now) and use it in the scope. Add `ESCAPE '\'` as the RM Issuance clause does. Add a test: a search for `%` and `_` matches those characters literally.
  - Confidence: [Certain] on the code. [Likely] on the impact.

- **BE-SEC-02 (Low, D14, S25 lock order).** `apps/api/src/modules/application/rbac/role/role.service.ts:208, 222`; `apps/api/src/modules/application/inventory/issuance/internal/rm-issuance-mode.shared.ts:24-27`; `apps/api/src/modules/application/inventory/issuance/rm/import/bulk/bulk.upsert.ts:8, 36`
  - Scenario: An RM import transaction holds `FOR SHARE` on `forecast_settings` for its whole run, up to 120 s for 5,000 rows. A settings save (an UPDATE) then waits. A role update takes `RBAC_GRANT` (a transaction advisory lock, `lib/rbac/locks.ts:11-13`) and queues behind that waiting settings save. Other role changes wait on `RBAC_GRANT` too. Effect: delay only, with no change in privilege. [Likely]
  - Fix: Set `SET LOCAL lock_timeout` (for example 5 s) in the role update transaction. Return 409 when the timeout fires. Or shorten the import transaction. Confirm the wait with a held-lock test.

- **BE-SEC-03 (Low, D12, D14).** `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts:266, 384, 397-399`
  - Scenario: `lock()` reads the RM with `resolveRmOrFail` before the transaction. Inside the transaction it takes no `FOR SHARE` on the RM row. The save does take it (`:304-308`). A soft delete that commits between the two steps lets `updateMany` set `locked_at` on rows of a deleted RM. Those rows do not appear in lists, so the impact is data state only. This gap predates the branch. This diff adds only the mode lock to `lock()`. [Likely]
  - Fix: In the lock transaction, run the same `SELECT id FROM raw_materials WHERE id = ... AND deleted_at IS NULL FOR SHARE` as the save. Return 404 `RM_NOT_FOUND` when no row comes back.

- **BE-SEC-04 (Low, A06, business rule BR11).** `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:619` (detail 404); write services in `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts` and `rm-planning.mutation.shared.ts`; routes `rm-forecast.route.ts` (PATCH, PUT, DELETE)
  - Scenario: While FG Forecast is active, the detail read returns 404 for an Others RM outside every BOM-eligible recipe. The write routes for the same RM do not check the mode or the recipe. A user with `forecast:rm:adjust` or `forecast:rm:workorder-write` can still write a forecast row for an RM that the list hides. No privilege gain. The data sits outside the active scope. [Likely]. Scope of the check: I read the two mutation files and searched the forecast RM folder for `fg_forecast_active`. No write path reads the flag. I did not trace every write service line by line.
  - Fix: Call `fetchBomEligibleRmIds` in the write services while the mode is active. Or record the gap as an accepted decision in `docs/modules/forecast/issuance-mode/`. Test: active mode, Others RM without recipe, PATCH returns 404.

- **BE-SEC-05 (Low, A08, S02).** `apps/api/src/modules/application/forecast/rm/run/run.controller.ts:9` (`enqueueHandler`); worker row at `apps/api/src/modules/application/forecast/rm/run/queue/run.worker.ts:37`
  - Scenario: `POST /api/app/forecast/rm/run` writes no activity row when it enqueues. The worker writes one row when the run completes. A rejected or failed enqueue leaves no row. The route file is unchanged, but this branch changes what the run computes. This gap predates the branch. [Certain] on the code.
  - Fix: Call `logActivity` in `enqueueHandler` after a successful enqueue. Or accept the worker row as the audit record and state that in the rule text.

- **BE-SEC-06 (Info, plan consistency).** `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts:303, 397`; plan task N1 in `docs/plans/2026-11-30-issuance-forecast-eligibility.md`
  - Finding: Plan N1 names `Serializable` for the save transaction. The code uses the default isolation level (Read Committed). The result stays correct. After a concurrent soft delete commits, the `FOR SHARE` read re-checks `deleted_at IS NULL` and returns no row. The request gets 404 `RM_NOT_FOUND`. The 40001 branch that N1 describes is not reached on this path. [Likely]
  - Fix: Correct the plan text, or set the isolation level if the team wants it. No security change is needed.

Remediation: Proposed only. This checkpoint launch applied no fix. Each finding above lists its proposed fix. The orchestrator decides which fixes the continuation launch applies.

Re-review: pending

Status: PASS

## Routes reviewed

Every route registration in the touched route files was checked.

- `inventory/issuance/rm/issuance.route.ts`: 10 registrations. Each has `requirePerm`. Each JSON route has `validate`.
- `inventory/issuance/rm/import/import.route.ts`: 4 registrations. Each has `requirePerm`. `POST /preview` has no `validate` because it reads a multipart file. This is unchanged code. The handler uses `GetUploadedFile` and a body limit of 10 MB plus 1 MB.
- `forecast/rm/rm-forecast.route.ts`: 24 registrations, each with `requirePerm`. The sub-route files (run 2, settings 2, notes 2, sign-off 5, anchor groups 7, buffers 5) each have `requirePerm` on every registration.
- `rbac/role/role.route.ts`: 5 registrations. `PUT /:id/permissions` has `requirePerm("system:role:manage")`, `validate("param")`, and `validate("json")`.
- `auth/auth.route.ts:23`: `GET /me` has `authenticate` only. It is authenticated-only, as AB4 requires.

## Checked, no finding

- **AB4, `GET /api/auth/me`.** `auth.service.ts:344-375` reads only `fg_forecast_active` (`select: { fg_forecast_active: true }`). The response adds `features.rm_issuance_enabled` (`:374`). A missing row gives `false`, which matches the write gate (`rm-issuance-mode.shared.ts:9-12`). The output is parsed by `ResponseAuthMeSchema`.
- **Mode gate in writes.** `assertRmIssuanceEnabled(tx)` is the first statement in the save (`issuance.service.ts:304`), the lock (`:398`), and the import transaction (`bulk.upsert.ts:36`). It takes `FOR SHARE` on `forecast_settings` (`rm-issuance-mode.shared.ts:24-27`). A settings save waits for the write, as AB2 requires.
- **Lock order.** The role path takes `RBAC_GRANT` (`role.service.ts:208`), then the role row `FOR UPDATE` (`:210`), then `forecast_settings FOR SHARE` (`:222`), then warehouse rows (`:179`). RM paths take settings, then `raw_materials`, then `rm_issuances`. The settings save takes only its own row (`settings.service.ts:200`). No path takes these locks in reverse. [Likely]
- **Role update (BR4).** `keepStoredRmIssuanceKeys` (`role.service.ts:190-193`) uses the mode read under the role lock (`:222-225`). While off, submitted RM keys are dropped and stored RM keys stay. The delegation check (`:229`) runs on added keys only. A kept key was already on the role, and no path adds an RM key while off. The plan says the check runs on "the final set". The code checks the added set, as it did before for unchanged keys. No escalation found. [Likely]. Tests: `role.service.test.ts:342-360`.
- **Worker and execute lock.** The mode gate runs first in the worker (`issuance-import.worker.ts:28`), before the cache read. `ConflictError` with `RM_ISSUANCE_DISABLED` becomes `UnrecoverableError` (`:86-89`). The `failed` handler (`:122-123`) releases the NX lock on that reason or on the last attempt. `getStatus` maps the reason (`import.service.ts:173`). The lock TTL is 1800 s (`import.service.ts:116`). Test: `import.queue.test.ts:53-80`. [Likely]
- **Owner checks.** `ImportCacheService.get` checks the owner with `payload.actorEmail`. `getStatus` returns 404 when the actor differs (`import.service.ts:153-155`). Both are unchanged.
- **SQL.** Every new raw query uses a tagged template or `Prisma.sql` with bound values (`rm-issuance-mode.shared.ts:25`, `issuance.service.ts:305-308`, `bulk.upsert.ts:76`, `rm-planning.scope.shared.ts` `rmDemandSql`). Sort columns come from code maps (`LIST_ORDER_EXPR`, `REKAP_ORDER_EXPR`) and from the `sortOrder` enum. Year and month values are bound numbers.
- **RM Issuance search.** `rmSearchClause` escapes `\`, `%`, and `_` (`issuance.service.ts:123-127`) for list and rekap.
- **N+1.** The import loop runs per chunk: at most 10 chunks of 500 rows (`bulk.upsert.ts:43-77`). No `await` runs per row. `resolveRmUsageMap` makes two batched fetches per call (`rm-usage.shared.ts:24-27`). `fetchBomEligibleRmIds` is one query (`rm-usage.shared.ts`).
- **Resource limits.** Preview caps rows at 5,000 (`import.service.ts:21, 38-39`). The import transaction uses `maxWait` 10 s and `timeout` 120 s (`bulk.upsert.ts:6, 8, 99`). The worker does not check the row count again. The cache comes only from preview, and it has an owner and a TTL. BullMQ `lockDuration` is 60 s (`issuance-import.worker.ts:103`). BullMQ renews the job lock while the job runs. [Likely]. No database `statement_timeout` exists. That is the S22 gap from before this branch.
- **Activity log.** Each mutation this diff changes writes a row: RM save (`issuance.controller.ts:29`), lock (`:37`), import preview (`import.controller.ts:18`), import execute (`:32`), role permissions (`role.controller.ts:31`). The run enqueue is the exception (BE-SEC-05).
- **Sensitive data and errors.** `/me` returns only the flag. New log metadata holds a fixed `failedReason` string and no user text. The 409 messages are fixed strings. `UnrecoverableError` carries only the code.
- **Dependencies and config.** The diff touches no package file, no `.env` file, and no config.

## Coverage (owasp.md)

- Idempotency: not found. Checked set semantics on RM save (`PUT /`), lock, and role permissions: each sets a value and does not add to it. Import execute uses an NX lock on `import_id` (`import.service.ts:116`). Forecast run enqueue is not idempotent (not changed by this diff).
- Race conditions: found, Low: BE-SEC-02 and BE-SEC-03. Checked the `FOR SHARE` gate, the lock order, and the held-lock tests in `import.worker.test.ts:147`.
- N+1: not found. Loops are per chunk. Each batch query takes an array of ids.
- A01 Access control / API1 / API5 / API7: not found for the routes listed above. API7: n/a, no outbound URL. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. `secureHeaders`, CORS, and body limits are unchanged. Gap from before: `apps/web` has no CSP (FS08), not in this scope.
- A03 Supply chain: n/a. No dependency change in the diff.
- A04 Cryptography: n/a. No secret, key, or hash change.
- A05 Injection: found, Low: BE-SEC-01 (wildcards, not SQL injection). All other SQL is parameterized.
- A06 Insecure design / API6: found, Low: BE-SEC-04 (write path ignores the Others scope while active). Abuse-case walk done (below). API6: no new flow needs a rate limit.
- A07 Authentication / API2: not found. `GET /me` stays authenticated-only. Login and refresh are unchanged.
- A08 Data integrity: found, Low: BE-SEC-05 (run enqueue not logged) and BE-SEC-03 (lock path, no RM row lock).
- A09 Logging and alerting: not found. New logs hold no secret and no user text. No alerting rule exists in the repo.
- A10 Exceptional conditions: not found. Mode rejection maps to a typed 409. The worker maps it to `UnrecoverableError`. Lock release on the final failure is checked.
- API3 Object properties: not found. `/me` returns one flag. The role update strips RM keys on the server.
- API4 Resource consumption: found, Low: BE-SEC-02 (lock wait). Import is bounded at 5,000 rows and 120 s. BE-SEC-01 is bounded by the 100-character input cap. The `statement_timeout` gap predates this branch.
- API9 Inventory: n/a. No route was added. No integration route changed.
- API10 Third-party APIs: n/a. No BI, Google Sheets, or other third-party response is read in the diff.

## Abuse-case walk

Each row answers the seven questions for one mutating endpoint in scope. `ok` means checked in code. `n/a` means the question does not apply. `not re-read` means the code was not read in this run.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /api/app/inventory/issuance/rm/ | ok: actor from token, RM from slug, mode gate first | ok: set semantics, `FOR UPDATE` on rows | ok: `inventory:rm-issuance:write` (403 test in `issuance.rbac.test.ts`) | n/a: RM is global | ok: quantity bound by shared schema (bound not re-read) | ok: locked rows give 409 `ISSUANCE_LOCKED` | n/a: JSON |
| POST /api/app/inventory/issuance/rm/lock | ok: actor from token | ok: `updateMany` sets a value | ok: `inventory:rm-issuance:lock` | n/a | n/a | BE-SEC-03 (deleted RM, Low) | n/a |
| POST /api/app/inventory/issuance/rm/import/preview | ok: owner set from token | n/a | ok: `inventory:rm-issuance:import` | ok: cache owner | ok: 5,000-row cap | n/a | ok: body limit, `ParseCSV`, row cap |
| POST /api/app/inventory/issuance/rm/import/execute | ok: actor from token | ok: NX lock on `import_id` | ok: `inventory:rm-issuance:import` | ok: owner check in cache | n/a | ok: mode gate in the worker transaction | n/a |
| PUT /api/app/rbac/roles/:id/permissions | ok: server computes final keys, RM keys dropped while off | ok: set semantics | ok: `system:role:manage` | n/a: role is global | n/a | n/a | n/a |
| POST /api/app/forecast/rm/run | ok: fields picked by schema | not re-read: enqueue creates a new job | ok: `forecast:rm:run` | n/a | n/a | not re-read: FINALIZED rows skipped (plan cites `rm-forecast.run.shared.ts:492`) | n/a |
| PATCH / PUT / DELETE forecast RM write routes (unchanged) | not re-read | not re-read | ok: `forecast:rm:adjust`, `:finalize`, `:workorder-write` | n/a | not re-read | not re-read | n/a |

The last row is for the existing write routes. This branch did not change their code. BE-SEC-04 applies to them.

## Commands run

- `bun run team:whoami`: Mode solo.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: `tsc --noEmit`, no errors shown.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api test src/test/inventory/issuance src/test/forecast/rm src/test/reports/forecast-reports.service.test.ts src/test/auth/auth.route.test.ts src/test/auth/auth.service.test.ts src/test/rbac/role.service.test.ts src/test/rbac/role.route.test.ts`: 1158 pass, 0 fail, 65 files.
- Without `NODE_OPTIONS`, `typecheck` ran out of heap (exit 134). The project gate sets the heap limit.
