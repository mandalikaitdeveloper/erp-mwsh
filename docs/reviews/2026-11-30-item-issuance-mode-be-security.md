# Security review — item issuance mode, backend track (T11)

Skill: backend-security-review
Scope: apps/api (modules/application/item/issuance: issuance.service, issuance-report.shared, internal/rm-issuance-mode.shared, import/import.service, import/bulk/bulk.upsert, import/queue/issuance-import.worker; modules/application/rbac/role/role.service; test/item/issuance, test/rbac/role.service.test.ts); contract read in the same pass: packages/shared/src/item/issuance/import (lock 224d234e6)
Findings: no high and no medium finding. Two low findings: L1 (Redis status write inside the 600 s RM import transaction) and L2 (a held RM import lock makes a settings save fail after 5 s). Disposition: L1 accepted and fixed in 2f1b40ab4; L2 accepted risk, no code change.
Remediation: L1 fixed in 2f1b40ab4 (`fix(api): RM import writes its progress every 10 batches`). L2 needs no code change. The first pass (T11) applied no fix: it owned the evidence file only.
Re-review: head 2f1b40ab4 (after c5b7acd87 and the T11 evidence commit b052a270a; this evidence update is the only commit after it, docs only). First pass: head c5b7acd87, read-only walk of `git diff 62606960f..HEAD -- apps/api packages/shared`. After the L1 fix these commands ran, all exit 0: `bun run --cwd apps/api test src/test/item/issuance/import/import.worker.test.ts` (19 pass; the new L1 case failed first with 21 writes against a limit of 3), `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (conventions, arch, typecheck), `bun run --cwd apps/api test src/test/item/` (633 pass), `bun run --cwd apps/api test src/test/rbac/role.service.test.ts src/test/rbac/role.route.test.ts` (62 pass), `bun run --cwd packages/shared test` (2334 pass), `bun run check:parity` (0 error, 0 warn). `check:security` was not run in the worker, by instruction.

## Commits and method

Commits under review (fork and contract lock 224d234e6):

- 224d234e6 (contract): `failed_code` in the import status.
- 6b3bca851: RM item issuance ignores `is_others` (one eligibility rule).
- 8d9520665: RM writes answer 409 in active mode (save, lock, unlock, preview, execute) and the mode gate module.
- 367a42ec5: RM import worker runs in one transaction; the final failure writes `failed_code`.
- c5b7acd87: the role update keeps the stored `item:rm-issuance:*` keys in active mode.

Production files changed: 7 under `apps/api/src/modules` (one new: `internal/rm-issuance-mode.shared.ts`) and 1 under `packages/shared/src` (`import.schema.ts`). Test files changed: 11 under `apps/api/src/test` (three new: `issuance-mode.routes.test.ts`, `issuance-mode.service.test.ts`, `import.worker.test.ts`) and 1 under `packages/shared/src`.

Read before the walk:

- `.agents/skills/backend-security-review/SKILL.md` (full).
- `.agents/skills/backend-dev-flow/references/rules/owasp.md` (full; the report block is filled below).
- `docs/modules/item/issuance-mode/` README (BR1–BR6, AC1–AC17, AB1–AB3), `api.md`, `flow.md` (Eligibility, RM item issuance write gate, RM import worker, Role editor).
- `docs/ai-development-flow.md` §7 (evidence format) and `docs/reviews/2026-11-30-item-ui-revisions-be-security.md` (format reference).

Method: read each changed production file and each new test file. List the routes of the touched route files. Walk the checklist sections 0 to 9. Check each api.md row and each flow.md gate row against the code. No code or test file changed.

## Findings

### L1 — The RM import writes a Redis status inside the open database transaction (Low)

Result: fixed in 2f1b40ab4.

Disposition: accepted; the fix writes the progress status after the first batch and then every 10th batch inside the RM transaction. The last batch writes nothing inside it; the final counts go to Redis after the commit. FG jobs keep their per-batch write. A 100-batch job writes at most 10 times, down from 100.

Verification of the fix: `import.worker.test.ts` → "RM job: progress writes inside the transaction (L1, D14)". A 10,001-entry RM job (21 batches) wrote 21 `running` statuses before the fix (RED: expected at most 3) and writes at most `ceil(21 / 10)` after it. No write shows `processed` equal to `total`, and the job ends with `written` 10,001 after the commit. An FG job of 1,501 entries writes at 500, 1,000, 1,500, and 1,501. Rules checked against the fix: J01–J05 (lock, retries, and final failure unchanged), C04 (fewer external calls inside the transaction), D03 (one transaction, all or nothing), D14 (counts in the status after the commit).

Rule: C04, D03, S22. Confidence: [Likely] for the code path; [Likely] that the impact is small.

Evidence:

- `apps/api/src/modules/application/item/issuance/import/queue/issuance-import.worker.ts:127` calls `writeIssuanceImportStatus` (Redis) inside `prisma.$transaction` of `runInOneTransaction` (`:117-132`), once per batch (at most 100 times).
- The transaction holds `FOR SHARE` on the `forecast_settings` row from its first statement (`:120`) until the commit. The transaction timeout is 600 s (`:47`).

Scenario: Redis stalls during an RM job. The transaction waits on Redis, and the shared lock stays up to 600 s. A settings save waits for that lock and fails after 5 s (see L2). No data is lost, and the job still ends all or nothing.

Proposed fix: write the progress to Redis only every 10 batches, or keep the call and record the accepted risk, because the status write is a local Redis call with the ioredis command timeout. The flow.md design (RM import worker, step 3) already names the status write during the run. A fix changes that text.

### L2 — A long RM import makes a settings save fail (Low)

Result: accepted risk, no code change.

Disposition: accepted risk — documented in flow.md → RM item issuance write gate; measured 1.77 s for 50,000 entries (T9); the fix would change the forecast settings module, out of scope.

Rule: D12, D14, S22. Confidence: [Certain] for the lock behavior; [Likely] that the impact is small.

Evidence:

- `apps/api/src/modules/application/forecast/settings/settings.service.ts:198` (`updateGlobalSettings`) runs its `UPDATE` in a Prisma transaction with the default 5 s timeout. The `UPDATE` waits for the shared lock of an open RM write.
- flow.md → RM item issuance write gate documents this behavior and the retry by the admin.
- T9 measured the worst case: one RM job of 50,000 entries ran in 1.77 s (write path) and 0.99 s (unchanged path), far below the 5 s settings timeout and the 300 s limit (`/tmp/item-issuance-mode/measure.log`, T9 report).

Scenario: a job that is much slower than the measured one (for example a database under heavy load) holds the lock for more than 5 s. The admin gets an error on the settings save and saves again after the job ends. An actor with `item:rm-issuance:import` cannot make a job larger than 50,000 entries (`ITEM_ISSUANCE_IMPORT_MAX_ENTRIES`) and cannot start a job faster than the execute route allows. The effect is a short, retryable delay of a settings change, and the mode check stays correct.

Proposed fix: accept the risk (documented in flow.md, measured). Optional: replace the "Guessing" label in flow.md with the measured 1.77 s.

## Checked, no issue

### Route table of api.md against the code

Every row of api.md → "Changed behavior per route" has its gate. Route lines are in `item/issuance/issuance.route.ts` (RM routes `:49-58`) and `item/issuance/import/import.route.ts` (RM routes `:31-35`).

| api.md row | Route line | Permission key (first middleware) | Mode gate in code | Test |
|---|---|---|---|---|
| GET `/rm` | `issuance.route.ts:57` | `item.rmIssuanceRead` | none, a read; `eligibleClause` removed from the `WHERE` at `issuance.service.ts:141-142` | AC2, AC3 `issuance.service.test.ts:217`, `:240` |
| GET `/rm/rekap` | `:53` | `item.rmIssuanceRead` | none; clause removed from the `WHERE` at `:219-220` | AC8 `issuance-mode.routes.test.ts:143` |
| POST `/rm/report/{csv,print}`, `/rm/rekap/report/{csv,print}` | `:49-52` | `rmIssuanceExport` (csv), `rmIssuanceRead` (print) | none; clause removed from the `WHERE` at `issuance-report.shared.ts:201-202`, `:286-287` | AC8 `issuance-mode.routes.test.ts:143` |
| GET `/rm/items` | `:55` | `item.rmIssuanceWrite` | none; no `is_others` filter at `issuance.service.ts:317-330`; `take` max 50 in the shared query schema (D10) | AC1 `issuance.service.test.ts:504` |
| GET `/rm/entry` | `:54` | `item.rmIssuanceWrite` | none; `assertEligible` and `ITEM_NOT_ELIGIBLE` removed (`issuance.service.ts:311-315`) | `issuance.service.test.ts` (AC1) |
| GET `/rm/import/template` | `import.route.ts:31` | `item.rmIssuanceImport` | none; `where` has no `is_others` (`import.service.ts:315`) | `import.template.test.ts` |
| GET `/rm/import/preview/:import_id` | `:33` | `item.rmIssuanceImport` | none, a read of the owner's cache (`import.service.ts:250`, owner check in `readPreview`) | unchanged |
| PUT `/rm` | `issuance.route.ts:58` | `item.rmIssuanceWrite` | plain pre-check `issuance.service.ts:346`, then `assertRmIssuanceEnabled(tx)` as the first statement of the transaction `:356` | AC4 `issuance.routes.test.ts:184`, AC7 `issuance-mode.routes.test.ts:89`, AB1 `:105`, AB2 `issuance-mode.service.test.ts:174`, `:193` |
| POST `/rm/lock` (lock and unlock) | `:56` | `item.rmIssuanceLock` | plain pre-check `issuance.service.ts:414`, then the gate as the first statement of the new transaction `:425` | AC7 `issuance-mode.routes.test.ts:89`, AB2 `issuance-mode.service.test.ts:207`, `:226`, `:240`, `:260` |
| POST `/rm/import/preview` | `import.route.ts:32` | `item.rmIssuanceImport` | plain pre-check first, before the size check, `import.service.ts:109` (no row is written) | AC7 `issuance-mode.routes.test.ts:116` |
| POST `/rm/import/execute` | `:34` | `item.rmIssuanceImport` | plain pre-check first, before the status read, the cache read, and the queue, `import.service.ts:261`; the worker decides again | AC7 `issuance-mode.routes.test.ts:128`, AC9 `import.worker.test.ts:120`, `:143` |
| GET `/{type}/import/status/:import_id` | `:29`, `:35` | `fgIssuanceImport`, `rmIssuanceImport` | none; owner-scoped read `import.service.ts:303-307` (404 for another owner or type) | `import.worker.test.ts:344` (status without field reads null) |
| PUT `/api/app/rbac/roles/:id/permissions` | `role.route.ts:21` | RBAC key of the role route (unchanged) | `keepStoredRmIssuanceKeys` with both prefixes `role.service.ts:189-192`, applied at `:226` under `FOR SHARE` on the settings row `:223` | AC17 `role.service.test.ts:433`, AB3 `:442`; 401 and 403 `role.route.test.ts:66` |

The error table of api.md matches the code: 409 `RM_ISSUANCE_DISABLED` comes from `ConflictError` (`rm-issuance-mode.shared.ts:86`); `ITEM_NOT_ELIGIBLE` has no producer left (grep of `apps/api/src` finds no use outside tests that assert the removal).

### Gate rows of flow.md against the code

| flow.md row | Code | Result |
|---|---|---|
| Eligibility: one clause, live item of the path type | `eligibleClause` and `assertEligible` deleted; every RM path filters `type` and `deleted_at IS NULL` only (`issuance.service.ts:141-142`, `:219-220`, `:317-330`, `issuance-report.shared.ts:201-202`, `:286-287`, `import.service.ts:176-179`, `:315`, `bulk.upsert.ts:50-57`); `FOR SHARE` on the item rows stays | matches |
| Gate function: `FOR SHARE` read of `forecast_settings` id 1; a missing row counts as active | `rm-issuance-mode.shared.ts:84-104`; `assertRmIssuanceEnabledRow` throws unless the value is exactly `false` | matches; fails closed |
| Save: pre-check, then the first statement of the transaction | `issuance.service.ts:346`, `:356` | matches |
| Lock and unlock: pre-check, then the first statement of a new transaction around `updateMany` | `issuance.service.ts:414`, `:425` | matches |
| Import preview and execute: pre-check only | `import.service.ts:109`, `:261` | matches |
| Import worker RM: pre-check, then one transaction with the gate first | `issuance-import.worker.ts:138` (pre-check), `:117-132` (`runInOneTransaction`, gate `:120`, timeout 600 s `:47`) | matches |
| Worker step 3: status shows `processed` only until the commit; a batch error rolls back all | `:127-130` writes `emptyStatus` with `processed`; the batch error is not caught in `runInOneTransaction`; `recordItemIssuanceImportFailure` zeroes the counts of an RM job (`:197-210`) | matches |
| Worker step 4: a mode rejection is an `UnrecoverableError`, final at the first attempt, with `failed_code` | `toFinalFailure` `:170`, `processItemIssuanceImportJob` `:173-179`, `isModeRejection` `:183`, final write `:189-210`, `worker.on("failed")` `:226` | matches |
| Lock order: settings row, item rows, `item_issuances` rows | save: gate, then `FOR SHARE` items, then writes (`issuance.service.ts:356-362`); worker: gate, then `applyIssuanceImportBatch` locks items in id order (`bulk.upsert.ts:50-57`); the settings save locks only its row | matches; no cycle |
| Role editor: both prefixes; stored keys kept; settings read under `FOR SHARE` | `role.service.ts:189-192`, `:223-226` | matches |

### Checklist sections

- Authorization (S01, S05): the diff adds no route. The 10 RM and FG import routes and the 20 issuance routes keep `requirePerm` as the first middleware (grep of both route files: every `.get(`, `.post(`, `.put(` line starts with `requirePerm(`). Each RM write has its own key (`write`, `lock`, `import`). Reads need their read or write key, as before. The actor comes from `c.get("user")` (`issuance.controller.ts:51`, `:59`; `import.controller.ts:21`). Import cache and status are owner-scoped (`readPreview`, `getStatus`): another owner gets 404. Tests: 401 on all RM and FG routes (`issuance.routes.test.ts:87`, `import.routes.test.ts:140`), 403 for another type key and for a missing key (`issuance.routes.test.ts:108-135`, `:163`; `import.routes.test.ts:151`). Role route: 401 and 403 in `role.route.test.ts:66`.
- Mode before everything else (S01, S10): in active mode a client with a valid token learns nothing from the order of the checks. The plain pre-check comes before the period, item, channel, and size checks (AB1, `issuance-mode.routes.test.ts:105`; `issuance-mode.service.test.ts:85`). A 409 writes no activity log row (`issuance-mode.routes.test.ts:89`): `logActivity` runs after the service returns.
- SQL (D04, D05, D09): the diff adds no `$queryRawUnsafe` and no `Prisma.raw`. The gate read and the item lock are tagged templates (`rm-issuance-mode.shared.ts:100`, `issuance.service.ts:357`, `bulk.upsert.ts:52`). Removing `eligibleClause` removes a fragment, not a bind. Sort columns still come from the `LIST_ORDER_EXPR` and `REKAP_ORDER_EXPR` maps. The RM job runs a fixed number of statements per batch of 500 (at most 100 batches); no `await` per row. `take` stays bounded: picker max 50, list max 100, report cap 50,000.
- Input (H02, H03, S06): the diff adds no body, query, or param. The contract change adds one response field. `failed_code` is `z.enum(["RM_ISSUANCE_DISABLED"]).nullable().default(null)` inside a `.strict()` object (`import.schema.ts:17`, `:172`); the shared test refuses other strings, wrong case, and non-strings. The job payload goes through `ItemIssuanceImportJobPayloadSchema.parse` before use (`issuance-import.worker.ts:136`, `:193`; BSEC005).
- Data exposure (H04, E04, S03): the status carries a fixed `failed_reason` ("Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif." or the generic text) and a code from a one-value enum. The raw error never reaches the status (test `import.worker.test.ts:306`). The 409 text states the mode only; a user with the key already reads the mode from `/me`. The wider RM item list (Others off now shows) uses the same keys and the same fields (SKU, name, quantities).
- Logs (S03, S26): `logger.error` calls carry user values as metadata (`import_id`, `start`, a fixed-message error). No user text enters a log message string. Activity log texts are unchanged.
- Jobs (J04, J06, C04): payload = `import_id`, `type`, `actorEmail`. The `SET NX` lock is released in `finally` (`issuance-import.worker.ts:163-165`). The queue keeps `jobId = import_id` and 3 attempts; a mode rejection is `UnrecoverableError` (J05). See L1 for the Redis write inside the transaction.
- Configuration (S04, S07, S08): no `package.json`, lock file, env file, or CORS file changed. `check:audit` is not needed.
- Organization scope (S09): no organization boundary added or claimed.
- Idempotency (S11, L222): the RM save sets absolute quantities per (item, channel, period) under the unique key `(item_id, channel_id, year, month)` (`schema.prisma:2489`); a repeat writes the same state and reports `unchanged`. Lock and unlock set or clear a flag. The import is guarded by `SET NX` on the status and `jobId = import_id` (item issuance AB5, unchanged). Item issuance feeds no stock, money, or document status (item issuance BR18), so no `idempotency_key` is required. This design is older than the diff and is unchanged by it.
- Races (D12, D14, T07): the mode switch races are tested with a held lock for save, lock, unlock, and import (`issuance-mode.service.test.ts:174-275`, `import.worker.test.ts:248`, `:274`). The settings `UPDATE` waits for the shared lock, or the write sees the new value and answers 409.
- All or nothing (L356): a failed second batch leaves no row of the first batch (`import.worker.test.ts:180`); a retry starts from zero (`:190`); FG keeps per-batch commits (`:203`).
- Role keys (S14, L357, L168): `updateRolePermissions` runs under `RBAC_GRANT`, the role row `FOR UPDATE`, and the settings row `FOR SHARE`. A missing settings row counts as active. In active mode the saved set is the submitted keys without the two prefixes plus the stored keys of the two prefixes, so a client cannot add or remove an `item:rm-issuance:*` key. A role is created with `permissions: []` (`role.service.ts:161`) and `updateRolePermissions` is the only write path of `permissions` (grep of `rbac`), so no path grants the keys around the rule. The delegation check (`assertPermissionsDelegable`) sees only new keys, and the kept keys are not new.
- Contract (H06): the status gains an optional nullable field; the response parser reads an old stored status as `null`. The DTO uses `z.input`, so a writer may omit the field. The change is additive.

## Coverage (owasp.md)

- Idempotency: not found. Checked: no stock, money, or document POST in the diff; RM save and lock are absolute sets under a unique key; the import keeps `SET NX` and `jobId = import_id`; the mode gate adds no replay path (a repeated execute in active mode answers 409 by BR3).
- Race conditions: not found. Checked: the gate is a `FOR SHARE` read in the first statement of each write transaction, and the settings save locks only its row; held-lock tests exist for save, lock, unlock, and the import. See L2 for the 5 s settings timeout against a long job.
- N+1: not found (hand review; ERP has no statement-count helper, T09). Checked: the RM job runs a fixed number of statements per batch of 500; the gate adds one statement per write; the list, rekap, and report queries lose a fragment only.
- A01 Access control / API1 / API5 / API7: not found. Checked: no new route; every route keeps `requirePerm` first; one key per action and per type; owner-scoped import cache and status; 401 and 403 tests; no outbound URL in the diff. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. Checked: no CORS, header, env, body-limit, or debug change.
- A03 Supply chain: not found. Checked: no dependency or lock file change.
- A04 Cryptography: n/a. The diff holds no secret, token, password, or cookie code.
- A05 Injection: not found. Checked: tagged-template SQL only; the sort columns are code maps; no user text in a log message or header; no CSV cell code changed.
- A06 Insecure design / API6: not found. Checked: the abuse-case walk below has no "no" answer; the server decides the mode, the item scope, and the actor. L1 and L2 are low and have no abuse path with a gain.
- A07 Authentication / API2: n/a. The diff changes no login, refresh, token, or credential code. The role change is an authorization rule (S14).
- A08 Data integrity: not found. Checked: an RM import writes all or nothing; posted-record rules are not touched; the activity log runs on every mutation after the success. Gap: no outbox (J02), as before.
- A09 Logging and alerting: not found. Checked: no secret in a log; user values in metadata; a 409 gate rejection writes no activity row, by design (AC7). No alerting rule exists for 5xx or auth failures; reported as is.
- A10 Exceptional conditions: not found. Checked: the gate throws `ConflictError` with a fixed message; the worker maps it to `UnrecoverableError`; the status never stores the raw error; the final-failure write is wrapped in try and logs on failure.
- API3 Object properties: not found. Checked: the strict status schema with a one-value enum; no new request field; no client-set mode, owner, or status.
- API4 Resource consumption: found L1 and L2 (low). Otherwise not found: the RM job is capped at 50,000 entries, 600 s, and one job per `import_id`; the measured time is 1.77 s; picker, list, and report keep their `take` caps; the 60 s request timeout is unchanged. Gap in S22 (no `statement_timeout`) is pre-existing.
- API9 Inventory: not found. Checked: no route added or removed; api.md lists the changed behavior of each route; no integration route, so the OpenAPI document needs no change. The Postman collection is a QA track item.
- API10 Third-party APIs: n/a. The diff holds no outbound call (Redis and Postgres are internal).

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT `/item/issuance/rm` | ok (the mode comes from the database; actor from the token; no mode field in the body) | ok (absolute set under the unique key; parallel saves serialize on the row locks) | ok (403 without `rm-issuance:write`, AC22) | n/a (global master data, S09) | ok (unchanged qty schema; 400 or 422, no state change) | ok (closed-period rule kept; locked record refused) | n/a |
| POST `/item/issuance/rm/lock` | ok (same) | ok (set or clear a flag) | ok (403 without `rm-issuance:lock`, AC23) | n/a | n/a | ok (the lock flag is the control) | n/a |
| POST `/item/issuance/rm/import/preview` | ok (type from the route; mode from the database) | ok (a new `import_id` per upload; the cache is owner-scoped) | ok (403 without `rm-issuance:import`) | ok (owner-scoped cache) | ok (row and byte caps unchanged) | n/a (no write) | ok (unchanged parser; 413 over the body limit) |
| POST `/item/issuance/rm/import/execute` | ok (payload holds ids and actor email only) | ok (`SET NX` status plus `jobId`; a repeat in active mode answers 409) | ok (403) | ok (owner-scoped status and cache; another owner gets 404) | ok (50,000 entries cap) | ok (locked records are skipped with a warning) | n/a |
| PUT `/rbac/roles/:id/permissions` | ok (the submitted `item:rm-issuance:*` keys are dropped in active mode, AB3) | ok (role row `FOR UPDATE` under `RBAC_GRANT`) | ok (403 without the role key; delegation check on new keys) | n/a | n/a | n/a | n/a |

Test labels: AC1–AC10 and AC17 map to the tests named in the route table. AB1 → `issuance-mode.routes.test.ts:105`; AB2 → `issuance-mode.service.test.ts:174-275` and `import.worker.test.ts:248`, `:274`; AB3 → `role.service.test.ts:442`. BR4 and BR5 are web only (FE track). BR6 web half is the FE track.

Section result: PASS — the abuse walk has no "no" answer. L1 is fixed in 2f1b40ab4. L2 is an accepted risk.

Status: PASS
