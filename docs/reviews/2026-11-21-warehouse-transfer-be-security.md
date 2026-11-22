# Security review: warehouse transfer, track be

Date: 2026-11-21 · Branch: `feature/warehouse-transfer-be` · Range: `git diff cf0fa53d3..HEAD` (HEAD `44eee34f7`)
Plan: `docs/plans/2026-11-21-warehouse-transfer.md` (task T15) · Module docs: `docs/modules/warehouse/transfer/`

Scope: apps/api (modules/application/warehouse incl. transfer/, modules/integration/warehouse, config/queue.ts, worker.ts, test/warehouse, test/integration, test/fixtures, test/setup*.ts, test/middleware/forbid-act-as.routes.test.ts), packages/shared (integration/warehouse)
Skill: backend-security-review
Findings: 1 high (F1, S14, S20), 8 medium or low (F2–F9); each with its disposition in "Dispositions" below
Remediation: F1, F2, F3, F4, F6, F8 fixed test-first in the continuation launches (commits `3534050d2`, `71479ae56`, `189ee15e4`, `e1d3833cb`, `43a31e423`, `704347db7`); F5 and F7 risks accepted; F9 recorded
Re-review: `backend-security-review` rerun on `git diff da214a52b..704347db7` (see "Re-review of the fix diff" and "Re-review of F2"). Checks of the last launch: API gate 0, `src/test/warehouse/` 296 pass, `src/test/integration/` 337 pass, `src/test/middleware/` 209 pass, shared tests 1649 pass, API build 0, `check:parity` 0, `test:migration` 275 pass. `check:security` and the full suite run in O7
Status: PASS

Routes reviewed: 24 transfer endpoints (`transfer.route.ts` 22 registrations + `policy.route.ts` 2), the Warehouse routes
(`warehouse.route.ts`, 7 + the mount), and the integration Warehouse reads (2). Method: read the diff, the route lists, and the
tests; no `check:security` scan, no `bun audit` (no dependency changed).

## Business rules without a test (L007)

Every BR1–BR27 of the module README has a test in this track except the web-only rules BR26 (list screens) and the web part of
BR22 (print layout). BR24 is covered through the reader `loadOperationalRmStock` only (see F6). AB1–AB9 each have a test:
AB1 and AB2 in `transfer.posting.service.test.ts` (double send, oversend race); AB3 (parallel receipts and outcomes);
AB4 in `transfer.routes.test.ts`; AB5, AB6, AB8, AB9 in the posting suite; AB7 in the draft, posting, and route suites.

## 🔴 Must fix

### F1. Act-as sessions bypass the separation-of-duties rules (S14, S20; `docs/modules/act-as/`)

- Where: `apps/api/src/modules/application/warehouse/transfer/transfer.route.ts` (every write route); only
  `PUT /settings/approval-policy` in `policy/policy.route.ts` carries `forbidActAs`.
- Risk: in an act-as session `c.get("user")` is the target account (`act` holds the real actor). The actor rules BR6, BR13, and BR17
  read `actor.id` from that target. A real actor `P` who prepared a transfer can start an act-as session as a target `T` who holds
  `warehouse:transfer:approve-send` and approve `P`'s own preparation: `T` is not a preparer, so the rule passes. The same path
  lets a receipt checker approve their own check (BR13) or a loss recorder approve their own loss (BR17). The history also names
  `T`, so the audit trail hides `P`. The automated commit review raised the same point.
- Fix (needs a design decision, because the plan names `forbidActAs` for the policy change only): add `forbidActAs` right after
  `requirePerm` on every transfer write route that records or decides a step: `prepare`, `request-send`, `approve`, `reject`,
  `send`, `receipts`, `receipts/:receipt/approve`, `receipts/:receipt/reject`, `resolutions`, `resolutions/:id/confirm`,
  `resolutions/:id/approve`, `resolutions/:id/reject`, `resolutions/:id/cancel`. Keep `create`, `edit`, `submit`, `cancel`
  open or guard them too; the QC handover guards its create (`BR7_ROUTES`). Add the routes to the exact list in
  `apps/api/src/test/middleware/forbid-act-as.routes.test.ts` and extend the transfer route test with a 403 `ACT_AS_BLOCKED` case per route.
  Add the abuse case "act-as self-approval" to `README.md` → Abuse cases (docs owner) so T11 gets a test.

## 🟡 Should fix

### F2. A replay returns the current document, not the first result (S11, api.md)

- Where: `transfer.service.ts` (`withTransfer`, `create`); `stock_transfer_events` has no result column.
- Risk: after later steps a replayed request returns the newer document with `replayed: true`. The client sees a state that its
  request did not create. No double effect; this is a contract nuance.
- Fix: accept and document it in `api.md` ("a replay returns the document as it is now"), or store the first response JSON on the
  event row (a migration, so a contract change after the lock).

### F3. The held-lock race tests are not proven by removing the guard (L036, T07)

- Where: `transfer.draft.service.test.ts` (archive races), `transfer.posting.service.test.ts` (send against cancel, policy lock
  against request-send and receipt), `transfer.carry.service.test.ts` (held parent lock).
- Risk: a race test that passes without the guard proves nothing.
- Fix: in the continuation, remove each guard once (the Warehouse `FOR SHARE` lock, the policy shared lock, the parent lock) and
  confirm that the matching test fails; record the three runs in the ledger.

### F4. The T08 matrix misses the reject, cancel, and loss paths (T08)

- Where: `transfer.posting.service.test.ts`. Replay, conflict, and parallel cases exist for prepare, request-send (both shapes),
  approve, reject-send, send, receipt save, receipt approve, outcome record, return confirm, and loss approve.
  Missing: receipt reject, loss reject, outcome cancel, and the draft `cancel` replay on a sent state.
- Fix: add the three missing replay cases (same pattern as the existing ones).

### F5. Free-text search of the item options has no index (S22)

- Where: `transfer.service.ts` `itemOptions`: `ILIKE` on item name, barcode, and code.
- Risk: bounded by the location and month filter and by `LIMIT 100`, so a slow scan is unlikely. `raw_materials.name` has a trigram
  index; barcode and the FG columns have none.
- Fix: accept for release 1 (record the reason), or add trigram indexes in a later migration.

### F6. AC32 is proven through one reader, not the full RM Recommendation query (BR24)

- Where: `transfer.cross-module.test.ts` calls `loadOperationalRmStock` and `loadOpeningFgStock`.
- Risk: `fetchRmPlanningScope` has its own stock SQL; a change there could drop the stock in transit without failing this test.
- Fix: add one read-only test through `fetchRmPlanningScope` (no `forecast` file changes).

### F7. The month carry lock outlives a long run (J03)

- Where: `carry/queue/carry.queue.ts`: lock TTL 900 s. A run longer than that lets a second run start.
- Risk: none for data (`ON CONFLICT DO NOTHING`, parent row locks); only duplicate work.
- Fix: accept, or renew the lock per chunk.

### F8. An error message echoes a user-supplied item slug (S26)

- Where: `transfer.service.ts` `resolveLines`: "Item <slug> tidak ditemukan sebagai RM".
- Risk: JSON body only; no header or log message. Low.
- Fix: accept, or drop the slug from the message.

### F9. The forbid-act-as list test was edited outside the plan's ownership (process)

- Where: `apps/api/src/test/middleware/forbid-act-as.routes.test.ts`, one entry in `SETTINGS_ROUTES` for the new policy route.
- Approval: the orchestrator approved this one entry (message of 2026-11-22, recorded for the ledger, L148). F1 will add more entries.

## Coverage (owasp.md)

- Idempotency: found and covered. Every write has `idempotency_key`; scope `<action>:<actor id>`, key, and `request_hash` on the event row (unique, same transaction). Replay, other payload 409, parallel identical, and per-actor tests exist (F2, F4 for the gaps).
- Race conditions: found and covered. Transfer row `FOR UPDATE`, Warehouses `FOR SHARE` in sorted id order, item parent locks through the ledger, policy advisory lock, and the DB CHECKs. Tests: oversend (AB2), over-receive (AB3), double send (AB1), archive against create, policy against request-send and receipt (F3 for the guard-removal proof).
- N+1: not found. Query counts, measured with a scratch script on the test database (3 rows): list 6–7 statements, detail 10, item-options 2. No `await` in a loop over rows; counters, prepared quantities, and receipts use one statement per step (D09).
- A01 Access control / API1 / API5 / API7: found F1. Every route has `requirePerm` or `requireAnyPerm` first, 401 and 403 tests per endpoint, the actor rules use the account id from the token and the event history, and no row scope applies (BR20, S09).
- A02 Misconfiguration / API8: not found. No new env variable, CORS and headers unchanged.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a. No secret, token, or credential handling added.
- A05 Injection: not found. Raw SQL uses tagged templates and `Prisma.sql`; identifiers come from constants (`PASSES`, `TABLES`); the `ILIKE` pattern escapes `\`, `%`, `_`. No `$queryRawUnsafe`.
- A06 Insecure design / API6: found F1 (identity under act-as), F2. BR rules map to tests; AB1–AB9 each have a test.
- A07 Authentication / API2: not found. The routes sit under `/api/app/*` (PASETO); the integration reads keep their key scope and hide the system Warehouse.
- A08 Data integrity: not found. Named CHECKs back every counter, actor, and status rule; transitions are conditional writes with a version guard; the history tables have no update or delete path (S17).
- A09 Logging and alerting: not found. Every write handler logs one activity row after the commit and none on a replay; descriptions carry the document number only; the policy reason stays in the history.
- A10 Exceptional conditions: not found. Business errors are `AppError` subclasses; no hand-thrown 500; a failed posting rolls the whole step back.
- API3 Object properties: not found. Request schemas are strict objects; status, counters, actors, and the sent quantity come from the server (AB7 tests at service and route level). Responses are mapped DTOs.
- API4 Resource consumption: found F5 (low). Lists take at most 500, lines at most 100, strings have `.max()`; the carry job works in chunks of 500.
- API9 Inventory: not found. The integration Warehouse reads keep their published enum (no `IN_TRANSIT`); the OpenAPI document is unchanged and a test pins it.
- API10 Third-party APIs: n/a. No outbound call.

## ✅ Checked, no issue

- Authorization: 24 transfer endpoints gated with 401 and 403 tests; the 403 token has `is_system: false`; an action key reads the detail and the Warehouse options but not the list (AB4). No self-service route and no global lookup route added.
- SQL and N+1: tagged templates only; sort keys come from `z.enum`; `take` is capped; list and detail query counts are constant in the row count.
- Fraud and integrity: server-computed number, status, version, counters, and actors; HOLD refused by schema and CHECK; stock moves only through `postStockEntries` in the transaction of its status write; a posted step has no edit path.
- Jobs: the worker parses `job.data` with a strict empty object before any work; the Redis `SET NX` lock is released in `finally`; the queue name is in `QUEUES`; the schedule has a fixed `jobId` and `tz: "Asia/Jakarta"`.
- System Warehouse: hidden from the application and integration reads, refused on every write, never created through the API.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /transfer | ok (S10, strict body) | ok (S11) | ok | n/a (BR20) | ok (S12) | n/a | n/a |
| PUT /:slug, submit, cancel | ok | ok | ok | n/a | ok | ok (409 after send) | n/a |
| POST /:slug/prepare, request-send | ok (AB7) | ok | 🔴 F1 (act-as) | n/a | ok (BR9, AC14) | ok (409) | n/a |
| POST /:slug/approve, reject | ok | ok | 🔴 F1 (act-as); ok for the preparer rule | n/a | n/a | ok | n/a |
| POST /:slug/send | ok | ok (AB1) | ok | n/a | ok (AB2) | ok (409) | n/a |
| POST /:slug/receipts (+ approve, reject) | ok | ok | 🔴 F1 (act-as); ok for the checker rule | n/a | ok (AB3) | ok | n/a |
| POST /:slug/resolutions (+ confirm, approve, reject, cancel) | ok | ok | 🔴 F1 (act-as); ok for the loss rule | n/a | ok (AC36) | ok | n/a |
| PUT /settings/approval-policy | ok | ok | ok (`forbidActAs`, 403 without key) | n/a | n/a | n/a | n/a |
| Month carry job | n/a | ok (idempotent) | n/a | n/a | n/a | n/a | n/a |

## Dispositions

Orchestrator dispositions of 2026-11-22; fixes by the be worker.

| Finding | Disposition | Status | Evidence |
|---|---|---|---|
| F1 act-as bypass | accepted, fixed | CLOSED | `forbidActAs` after the permission check on all 17 write routes of `transfer.route.ts` (create, edit, submit, cancel, prepare, request-send, approve, reject, send, receipts, receipt approve and reject, resolutions, confirm, approve, reject, cancel), like `qc/handover/handover.route.ts`. RED: `forbid-act-as.routes.test.ts` with the 17 routes added, 123 pass / 18 fail; `transfer.routes.test.ts` per-route guard test, 84 pass / 17 fail. GREEN: 141 pass and 101 pass. Not a new decision: `docs/modules/act-as/README.md` BR7 already covers approvals, approval-flow starts, and print signature slots |
| F2 replay returns the current document | accepted, fixed | CLOSED | Migration `20261122020000_stock_transfer_event_response` (two `ADD COLUMN "response" JSONB`, nothing else), reviewed, applied to the development and test databases, `test:migration` 275 pass (`43a31e423`). Code: each write reads its response DTO in its own transaction and stores it on its event row (`stock_transfer_events.response`, and `stock_transfer_approval_policy_changes.response` for the policy); an identical replay returns that stored DTO with `replayed: true`. A row without a stored response falls back to the current document. RED: draft 32 pass / 1 fail, posting 1 pass / 4 fail, policy 0 pass / 1 fail. GREEN: 33, 67, and 12 pass (`704347db7`). One test per kind of write proves a replay after a later step returns the first state: create, edit, and submit (draft), prepare, send approval, send, receipt save, outcome record, and the policy change |
| F3 race tests without guard-removal proof | accepted, done | CLOSED | Three probes, each restored with `git apply -R`: (1) Warehouse `FOR SHARE` lock removed: `transfer.draft.service.test.ts` race tests 2 fail / 1 pass (the create and edit archive test timed out at 30 s). (2) Policy shared lock removed: policy lock tests 2 fail / 1 pass (both timed out at 30 s). (3) Carry parent lock removed: the first version of the test PASSED, because the foreign key insert alone waits for the lock. The test was too weak; it now changes the February balance inside the held lock and expects the carry to read the new balance: with the guard 1 pass, without it 1 fail (carried 35 instead of 25) |
| F4 T08 gaps | accepted, done | CLOSED | Replay, conflict, and parallel cases for receipt reject, loss reject, outcome cancel, and draft cancel in `transfer.posting.service.test.ts` (62 pass). They passed on the first run: the code already held; they close the test gap |
| F5 index for item search | risk accepted; closed 2026-11-22 | CLOSED | Bounded by the location, the month, and `LIMIT 100`. No index is needed: all four search columns already have a trigram index (`raw_materials_name_trgm_idx`, `raw_materials_barcode_trgm_idx`, `finish_goods_name_trgm_idx`, `finish_goods_code_trgm_idx`). A presence test in `warehouse-transfer-scope-supply.migration.test.ts` guards them (plan `2026-11-22-warehouse-transfer-scope-supply`, N9, commit `9c195b666`) |
| F6 AC32 through the RM Recommendation SQL | accepted, done with a narrower target | CLOSED | `bufferedNeedProduceSql` (the stock SQL of `rm-planning.scope.shared.ts`) runs read-only in `transfer.cross-module.test.ts`: the buffered need is 1000 before and after a send of 35. `fetchRmPlanningScope` itself returns ids and a total only and needs a full forecast fixture, so the stock SQL it embeds is the target. No `forecast` file changed. 9 pass |
| F7 carry lock TTL | risk accepted; fixed 2026-11-22 | CLOSED | `runMonthCarry` takes an `afterChunk` callback; the worker renews the TTL of its own lock token after each chunk (Lua compare and extend) and stops the run when the renewal fails. RED: carry service 1 fail, carry worker 2 fail; GREEN: 19 pass (plan `2026-11-22-warehouse-transfer-scope-supply`, T10, commit `0f7598341`) |
| F8 slug in the message | accepted, fixed | CLOSED | `resolveLines` message is "Item tidak ditemukan sebagai RM/FG". RED: 31 pass / 1 fail; GREEN: 32 pass |
| F9 forbid-act-as test edit | approved earlier | RECORDED | Orchestrator approval of 2026-11-22 (L148): one entry first, then the 17 transfer routes of F1 |

## Re-review of the fix diff (`da214a52b..e1d3833cb`)

- Authorization (S01, S14): the 17 write routes now carry `requirePerm` or `requireAnyPerm` first, then `forbidActAs`, then `validate`. The act-as exact-list test pins them, and an unauthorized call still answers 403 `FORBIDDEN` before `ACT_AS_BLOCKED` (order of the middleware). The two read routes with `requireAnyPerm` and the other reads are unchanged.
- Fraud and integrity: no service logic changed except the message text of F8. Locks and the lock order are unchanged; the probes restored the code byte for byte (`git status` clean, no `F3 PROBE` marker left).
- Data exposure (S26): the not-found message no longer echoes user input.
- Tests: the new tests use fixtures with the `trf-t-` prefix and clean up; they use no mock of Prisma.
- New abuse case: act-as self-approval. It is covered by the act-as exact-list test (403 per route). Add it to `README.md` → Abuse cases (docs owner, outside this track).

## Re-review of F2 (`43a31e423..704347db7`)

- Authorization (S01, S05): no route changed. A replay still passes `requirePerm`, `forbidActAs`, and `validate` first, so a stored response is never served to a caller who lacks the key.
- Data exposure (H04, S03): the stored response is the same mapped DTO that the endpoint returns (no raw row, no secret); the policy response holds the actor id and email that the policy screen already shows. The column is read only by the replay path. The routes return the DTO and nothing else.
- Integrity (S11, S17, D13): the response is written by an update of the event row inside the transaction that created it, so the effect, the history row, and the stored response commit or roll back together. The event row's other columns are not changed, and no update or delete path was added (the update sets `response` only, in the creating transaction). The idempotency key, scope, and hash checks run before the stored response is read, so another payload is still 409.
- Replays: the stored DTO is parsed with the shared response schema (`ResponseStockTransferSchema`, `ResponseStockTransferPolicySchema`) before it is returned; a stored value that no longer parses falls back to the current document instead of failing the replay. Dates come back as dates.
- Cost (S22): one extra update per write and a JSON column of at most one document (at most 100 lines plus the history); no query inside a loop.
- Migration (D01): two nullable columns, no default, no lock beyond a metadata change; the old rows keep `NULL`.

Result: no finding. Every finding is CLOSED, ACCEPTED, or RECORDED, so the status is PASS.
