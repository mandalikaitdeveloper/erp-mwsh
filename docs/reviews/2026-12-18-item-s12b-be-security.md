# Backend security review — item S12b removal (be track)

Section result: scope. Diff `24b23a7ad..HEAD -- apps/api` (T7, T9–T17, the integration, and the dead-code cleanup `6d742d821`). 435 files: 303 non-test, most of them deleted. Non-test source read: routes, mounts, queues, worker, config, seed, the permission migration, the channel move, the receipt, transfer, opname, warehouse and stock-lock changes, the integration stock-document check, and the legacy test helper.

Scope: apps/api (src/modules/application/{item/issuance/channel,master,warehouse,purchase,forecast}, src/modules/integration/stock-document, src/queues, src/worker.ts, src/config, src/lib/stock-lock.ts, prisma/seed.ts, prisma/seed-data, prisma/migrations/20261218120000_remove_legacy_permission_keys, src/test/fixtures/legacy-rows.ts) (diff `24b23a7ad..HEAD`, tasks T7, T9–T17, cleanup)
Skill: backend-security-review

Section result: findings. No high or medium finding. Four low findings with a proposed fix each. This launch fixes nothing (Outcome: checkpoint).

Findings:
1. Low, T02/T11 test gap (S01): `src/test/item/issuance/channel/channel.routes.test.ts` has a 403 test for `POST /` with a read-only key. `PATCH /:id` and `DELETE /:id` have no 403 test with a read-only key. The routes are gated (`requirePerm("inventory:issuance-channel:manage")`, `channel.route.ts:36-47`), so this is a test gap, not an open route. Proposed fix: add two tests, `PATCH /:id` and `DELETE /:id` with `item:fg-issuance:read` only → 403.
2. Low, J04 robustness: `removeLegacyRepeatableJobs` (`src/queues/legacy-repeatable-jobs.cleanup.ts:20-30`) has a `try/finally` per queue but no `catch`. A Redis error on one queue stops the loop. The queues after it keep their stored repeatable jobs until the next worker start. The caller logs the error, so nothing fails silently. Proposed fix: catch per queue, log it with the queue name, continue, and rethrow one summary error at the end. Add a test with one failing queue.
3. Low, hygiene (Redis residue, not exploitable): the removed import queues (`fg-import`, `rm-import`, `fg-issuance-import`, `rm-issuance-import`) are not in `LEGACY_QUEUE_NAMES`. The cleanup removes repeatable jobs only. A waiting or failed job of these queues stays in Redis with its payload (ids and actor email, no secret by J04). No worker reads it. The scope rule "only the named legacy queues" holds. Proposed fix: no code change. Add a Rollout note for the user: one `redis-cli` check of the keys with the prefixes `bull:fg-import:`, `bull:rm-import:`, `bull:fg-issuance-import:`, `bull:rm-issuance-import:` after deploy. Delete them only after the user agrees.
4. Low, D13/S13 integrity [Likely]: `assertStockRoleChangeable` (`warehouse.service.ts:111-125`) no longer reads `rm_stocks`, `fg_stocks`, or `stock_movements`. A Warehouse whose only stock history is in the frozen legacy tables can now change `stock_role`. The legacy tables get no new row, so the effect is history that no longer matches the role. No stock posting is affected. Proposed fix: keep one `stockMovement.findFirst({ where: { location_id } })` through the legacy test helper pattern until S12d, or record the decision in `docs/modules/item/release/flow.md` as accepted. The orchestrator decides which.

Items checked that are NOT findings (the focus list of the task):
- Removed routes. `app.routes.ts` no longer mounts `/inventory` and `master.route.ts` no longer mounts `/fg-category` and `/rm-category`. Every deleted route file went with its mount. The only route file of the diff without its own gate is `master.route.ts`; it only mounts child routes, each with its own gate or the S01 global lookup exception. Test `the old inventory path is gone → 404` covers the old channel path.
- Channel route move (`item/issuance/channel/channel.route.ts`). `GET /` and `GET /:id` use `requireAnyPerm(...)` with the item issuance read, write, and import keys plus the manage key; the two legacy inventory read keys left the list. `POST`, `PATCH`, `DELETE` use `requirePerm("inventory:issuance-channel:manage")`. The key stays in `packages/shared/src/rbac/permissions.ts:70`. The route mounts at `/item/issuance/channels` under `issuanceRoute`. Tests cover 401, 403 (legacy read key only, no key, read-only on POST), 404 of the old path, and 409 `CHANNEL_HAS_ISSUANCES`.
- Q24 refusal (`receipt.service.ts:236-306`). `postReversalTransaction` takes the PO row lock, runs the exact-retry, version, and guard checks, reads one receipt item `FOR UPDATE`, and throws 409 `PURCHASE_RECEIPT_LEGACY_REVERSAL_REFUSED` when `stock_movement_id` is set. No `rm_stocks`, `stock_movements`, `purchase_receipts`, or activity-log write happens before the throw, so the refusal leaves no state. A line without a movement gets 400 `QC_RECEIPT_REQUIRED`. Tests: `receipt.legacy-reversal.test.ts`, `receipt.routes.test.ts`.
- LEGACY document refusals. Opname: start (`count.service`), save counts (`legacyOpnameRefused`), post (`decision.service` `postDifferences`), each 409 `STOCK_OPNAME_STATUS_CONFLICT` before any write. Cancel stays open for every domain, so a LEGACY opname in an active state cannot freeze its Warehouse for good. Transfer: send and every posting step throw 409 `STOCK_TRANSFER_STATE_INVALID` for `stock_domain !== "ITEM"`. The refusals read the locked row, so a race cannot pass them.
- Integration stock-document id check. `assertMovementIdsUnused` (`integration/stock-document/stock-document.service.ts:154-169`) still reads both `stockMovement` and `itemStockMovement`. The service file is not in the diff. The test `AC20` now seeds the old row through `createLegacyStockMovement` and still expects 422.
- Bootstrap that removes repeatable jobs. `legacy-repeatable-jobs.cleanup.ts` names four queues with the `test-` prefix rule of `config/queue.ts`. Each queue is opened, its repeatable jobs removed, and the queue closed in `finally`. `bootstrapSheetFailureCleanup` removes only entries named `fg` or `rm` from the sheet-failure queue and keeps `supplier`. The processor still throws on an unknown job name, so a stale `fg` or `rm` job deletes nothing (ADR 0012 rule 3). `worker.ts` logs a failed removal.
- Seed (`prisma/seed.ts`, `seed-data/forecast-groups.ts`, `validate-fixtures.ts`). Reads items by SKU through the Prisma client. No secret, no raw SQL, no env value written. Seed target guard is unchanged.
- Permission key migration (`20261218120000_remove_legacy_permission_keys`). `array_remove` on exact keys only, inside `UPDATE "roles"`. It adds no key. `inventory:issuance-channel:manage` is not in the removal list. The pre-check only raises a NOTICE. It is safe to run twice. Migration test: `remove-legacy-permission-keys.migration.test.ts`. The legacy keys stay in the static registry until T26; no route checks them, so a grant has no effect.
- Test helpers that write legacy rows. `src/test/fixtures/legacy-rows.ts` lives in `src/test/`. No file outside `src/test/` imports it (grep over `src`, `scripts`, `prisma`). It holds no secret.
- Config and env. `env.ts` and `.env.example` lose FG/RM sheet variables and `STOCK_ATTACHMENT_RETENTION_DAYS`; no variable is added; no secret in the diff.
- Lock order. `lib/stock-lock.ts` keeps the SQL of `lockStockWarehouse`, `lockOutletsForStockWrite`, `assertWarehouseNotFrozen`, and `stockRequestHash` as in the deleted `stock-ledger.ts`. Every SQL statement is a tagged template; no `$queryRawUnsafe`.
- Cleanup commit `6d742d821`. It removes `FG_SELECT`, `SelectedFG`, `BOM_ELIGIBLE_FG_STATUSES`. `FORECAST_ELIGIBLE_FG_STATUSES` stays because the seed reads it. No behavior change.

Remediation: none done in this launch. Findings 1 to 4 go to the orchestrator for a fix dispatch (finding 3 is a Rollout note, no code).

### Coverage (owasp.md)
- Idempotency: not found. No new stock, money, or document POST. The receipt reversal keeps its key and request hash and now only refuses. The integration stock-document keeps its key and advisory lock.
- Race conditions: not found. The LEGACY refusals read the locked row. Lock order is unchanged (`stock-lock.ts`). Warehouse role change keeps the FOR UPDATE and FOR SHARE pair (finding 4 is a history gap, not a race).
- N+1: not found. Removed code only. New code (`removeLegacyRepeatableJobs`) loops over four fixed queue names, not rows.
- A01 Access control / API1 / API5 / API7: not found. Routes removed with their mounts; channel route keeps manage on writes; no orphan route. No outbound URL (API7). Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found. No change to CORS, `secureHeaders`, body limits, or timeout. Env variables only removed.
- A03 Supply chain: n/a. `package.json` changes remove scripts only; no dependency change, so `check:audit` does not apply.
- A04 Cryptography: n/a. No secret, key, or password code changed.
- A05 Injection: not found. All raw SQL in the diff is a tagged template. Count CSV keeps the SKU formula escape (`stripSkuEscape`, `startsWithSpreadsheetFormula`).
- A06 Insecure design / API6: found, low (finding 4). Q23 and Q24 refusals follow the documented rules.
- A07 Authentication / API2: n/a. No auth route or token code in the diff.
- A08 Data integrity: found, low (findings 2 and 3). Activity logs unchanged; frozen tables get no new write path; migration is data-preserving.
- A09 Logging and alerting: not found. The worker logs a failed legacy removal with `error` metadata, not in the message string. No secret in a log.
- A10 Exceptional conditions: found, low (finding 2). Refusals use `ConflictError` with a code; no hand-thrown 500.
- API3 Object properties: not found. No response DTO gained a field; no body field gained an owner, status, or price.
- API4 Resource consumption: not found. No new list or unbounded query.
- API9 Inventory: not found. Removed routes are gone from the router; the channel route is under the item issuance tree. The integration route set is unchanged.
- API10 Third-party APIs: n/a. FG and RM sheet sync were removed; supplier sync is unchanged.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /receipts/:slug/reverse | ok (refuses) | ok (exact retry before refusal) | ok | ok | n/a | ok (409, Q24) | n/a |
| POST/PATCH/DELETE /item/issuance/channels | ok (code immutable) | ok (duplicate code 400) | POST 403 tested; PATCH and DELETE gated, test missing (finding 1) | n/a (global lookup) | n/a | ok (409 with issuances) | n/a |
| Stock opname start, counts, post | ok | ok (status check) | ok (keys unchanged) | ok (scope unchanged) | n/a | ok (409 LEGACY) | ok (SKU escape kept) |
| Transfer send and posting steps | ok | ok | ok | ok | n/a | ok (409 LEGACY) | n/a |
| POST integration stock-documents | ok | ok (document_id and movement_id checks kept) | ok | ok | ok | n/a | n/a |

Re-review: commands run in this launch on head `6d742d821` plus this evidence file: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error 1 warn R007 on a file outside the diff; arch 128 pass 0 fail; tsc clean). `bun run --cwd apps/api test` exit 0: 11970 pass, 0 fail, 763 files, 292.15 s. `bun run --cwd apps/api typecheck:heap` exit 0. `bun run check:security` is not run by the worker; the orchestrator runs it (O7). After the fixes of findings 1, 2, and 4 the owner repeats the suite and updates this line.

Re-review: finding 1 fixed (`9f1097ec3`). `channel.routes.test.ts` has two new tests: `PATCH /:id` and `DELETE /:id` with `item:fg-issuance:read` only → 403, and the row stays. RED shown: with `requirePerm` removed from both routes the two tests fail (Expected 403, Received 200); the route was restored with `git apply -R`.
Re-review: finding 2 fixed (`8a80d0981`, type fix `05a853a91`). `removeLegacyRepeatableJobs` catches each queue, logs `queue` and the error message with winston, and goes on; `finally` still closes the queue. New test with one failing queue: RED before the code (`redis down` escaped), GREEN after (3 other queues cleaned, failing queue logged by name, its job kept). The function does not rethrow a summary: the worker caller still logs any other error.
Re-review: finding 3 accepted as a Rollout note, no code. Task T27 writes the note (one `redis-cli` check of the four removed import queue key prefixes after deploy; delete only after the user agrees).
Re-review: finding 4 fixed (`18fa97961`). `assertStockRoleChangeable` reads `stockMovement.findFirst({ where: { location_id } })` again (one query, no loop, inside the existing `Promise.all`). The path is in the frozen-table arch allowlist with the comment "role-change guard keeps legacy history; S12d decides". New test: a Warehouse with only a legacy movement answers 400 `WAREHOUSE_STOCK_ROLE_LOCKED`; RED before the code (the update resolved), GREEN after.
Re-review: commands run after the fixes on head `05a853a91`: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error 1 warn R007 on a file outside the diff; arch 128 pass 0 fail; tsc clean). `bun run --cwd apps/api test` exit 0: 11974 pass, 0 fail, 763 files, 301.05 s. `bun run check:security` is run by the orchestrator (O7).
Result: 4 low; findings 1, 2, 4 fixed at 9f1097ec3, 8a80d0981, 05a853a91, 18fa97961; finding 3 accepted as a Rollout note (T27).
Status: PASS
