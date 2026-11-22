# Security evidence — warehouse stock opname, backend track (feature/stock-opname-gudang-be)

Skill: backend-security-review
Scope: apps/api (lib/stock-ledger.ts, lib/stock-document-number.ts, modules/application/warehouse/stock-opname/{plan,count,decision,tolerance}, warehouse.service.ts slug, warehouse.route.ts mounts, removal of the FG and RM stock import in inventory/{fg,rm}/stock, config/queue.ts, worker.ts), commits 41af51b6b..be16b78d5 on contract SHA a8445ff8f
Findings: no high finding. Three medium (M1–M3) and seven low (L1–L7); all have a disposition: fixed (M1–M3, L1–L6, L7b) or rejected (L7a).
Remediation: M1–M3, L1–L6, and L7(b) are fixed test-first, one commit per finding or small group (SHAs under each finding). L7(a) is rejected by the orchestrator. Dispositions of the orchestrator: 2026-11-22.
Re-review: on head `2140cda60` (the last code fix commit of CODE review r1), run from the repo root. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` → 0 error, 1 existing warn (R007 in forecast settings), arch 33 pass, tsc clean. `bun run --cwd apps/api test src/test/warehouse/ src/test/lib/ src/test/inventory/ src/test/purchase/receipt/ src/test/qc/handover/` → 1775 pass, 0 fail. `bun run check:parity` → 0 error, 0 warn. The r1 fixes: tolerance update under a Warehouse row lock (S2 F1), approver check before the approve replay (S2 F2, S14), count CSV `item_id` identity (S2 F3), in-memory item sort (S2 F4). Not run by the worker: `check:security`, `check-parity --strict`, the full test suite. Integrated scan on feature/stock-opname-gudang `d2ae0b4b8` (after merging origin/main `339a1e2ed`): `bun run check:security -- --base 339a1e2edfdd5e344bf890c84bc8a5fbfb054b9d --head HEAD` → `security-quality: PASS (145 changed files, 2 security scope(s))`; backend-verify 11/11 (API 6936 pass), web check, test:logic 3534 pass, test:ui 2467 pass, build ok. Revision 2026-11-23 on HEAD `9765cd139` (scope in the section "Revision 2026-11-23"): `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → `security-quality: PASS (193 changed files, 2 security scope(s))`. Revision 2026-11-23 (QA Q9) on HEAD `6bea95cec`: shared gate 1847 pass; conventions, arch, typecheck pass; `test src/test/lib/google-sheets.test.ts src/test/inventory/rm src/test/inventory/fg/sheet src/test/suppliers` pass; scan in the next line of the ledger.
Status: PASS

Routes reviewed: 16 new routes under `/api/app/warehouse`: GET `/stock-opname`, GET `/stock-opname/pj-options`, POST `/stock-opname`, PUT `/stock-opname/:slug`, GET `/stock-opname/:slug`, GET `/stock-opname/:slug/items`, POST `/stock-opname/:slug/start`, PUT `/stock-opname/:slug/counts`, GET `/stock-opname/:slug/count-template`, POST `/stock-opname/:slug/counts/preview`, POST `/stock-opname/:slug/finish`, POST `/stock-opname/:slug/post`, POST `/stock-opname/:slug/approve`, POST `/stock-opname/:slug/return`, POST `/stock-opname/:slug/cancel`, PUT `/:slug/opname-tolerance`; plus the changed `GET /:slug` (additive field) and the removed `/api/app/inventory/{fg,rm}/stock/import/*` (10 routes now 404). Every new route has `requirePerm` or `requireAnyPerm` as its first middleware (BSEC001 pattern), `validate` before the handler, and a 401 and a 403 test with an `is_system: false` token.

## Findings

### Medium

**M1 — A direct stock writer bypasses the freeze guard (BR9, AB3, S13, D14).**

Disposition: accepted, fixed in `432c40008`. `assertWarehouseNotFrozen(tx, locationIds, ownOpnameId?)` is exported from `lib/stock-ledger.ts`; `postStockEntries` and the legacy receipt reversal (`receipt.service.ts`, after its Warehouse `FOR UPDATE`) both call it. Test: `receipt.service.test.ts` → a reversal into a frozen Warehouse answers 409 `STOCK_WAREHOUSE_FROZEN` with the opname number, changes no balance, and reverses after the cancel. RED before the fix: the reversal resolved. `receipt-legacy-writer.arch.test.ts` still passes (the service exports only the two receipt functions).
`apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:408-446` (legacy receipt reversal) writes `rm_stocks` with `tx.rMStock.upsert` and a raw `UPDATE` and inserts its own `stock_movements` row. It never calls `postStockEntries`, so `assertNotFrozen` never runs. Risk: while a Warehouse is `COUNTING`, `COUNTED`, or `WAITING_APPROVAL`, a receipt reversal still moves its RM balance. The posting then adds `counted − system_qty` on top of a changed balance, and the posted balance no longer equals the count (BR20, AC29). Fix: extract the guard of `assertNotFrozen` into an exported `assertWarehouseNotFrozen(tx, locationIds, ownOpnameId?)` in `lib/stock-ledger.ts`; call it in the reversal after its Warehouse lock; add a test (reversal into a frozen Warehouse answers 409 `STOCK_WAREHOUSE_FROZEN`). The file belongs to the purchase module, outside the `be` track ownership list: the fix needs an ownership extension. I found no other direct writer of `fg_stocks` or `rm_stocks` (grep of `modules`, `lib`, `queues`); the removed FG and RM import was the other one (BR25).

**M2 — No rate limit on the costly opname endpoints (S15, S22, API4).**

Disposition: accepted, fixed in `1f0eae129`. `rateLimiter` (30 per 60 s) on `count-template` and `counts/preview` (`stock-opname-count`), 120 per 60 s on `items` (`stock-opname-items`), after `requirePerm` and before `validate`. Rate limits skip under `NODE_ENV=test` (L190), so `rate-limit.mount.test.ts` reads the route files with ts-morph and checks the order of the middleware; it failed (3 fail) before the change.
`count-template` renders a CSV of every item, `counts/preview` parses a file up to 1 MB, `items` reads the whole item set per page (see L1). None carries `rateLimiter`, unlike `GET /:slug/stock` (`warehouse/stock/stock.route.ts`). Risk: an actor with the write key can repeat them to load the API and the database. Fix: add `rateLimiter({ namespace: "stock-opname-count", maxRequests: 30, interval: 60, enableBlocking: false })` to `count-template`, `counts/preview`, and `items`; add a 429 route test.

**M3 — `src/test/setup.ts` does not delete opname rows (L144).**

Disposition: accepted, fixed in `a2d7d0f84`. `src/test/setup.ts` deletes decisions, items, and opnames before the warehouses. `reset.test.ts` failed first with the RESTRICT error of `stock_opnames_warehouse_id_fkey`.
`resetDatabase` deletes accounts and warehouses, which `stock_opnames`, `stock_opname_items`, and `stock_opname_decisions` restrict (`onDelete: Restrict`). A test file that crashes between its fixture and its cleanup leaves opname rows, and every later `resetDatabase` and run fails. Each new test file here cleans its own rows (`cleanupOpnames`), so the suite is green now. Fix (outside the `be` ownership list): add `await prisma.stockOpnameDecision.deleteMany(); await prisma.stockOpnameItem.deleteMany(); await prisma.stockOpname.deleteMany();` before the account and warehouse deletes. Same for the migration test cleanup if any.

### Low

**L1 — The item list reads every item per page (S22, D09).** `plan.service.ts` `listItems` loads all items of the opname and all their names, then filters, sorts, and pages in memory. Bounded by the item count of one Warehouse (about 450 today), but it grows with the catalog and each scroll page repeats the read. Fix: page in SQL for `code` and `name` (join `finish_goods` and `raw_materials` by `entity_type` in one query) and keep the in-memory path only for `difference_pct` and `outside_only`; or cache the summary per request. Accepted trade-off is possible while the catalog stays small.

Disposition: accepted, fixed in `3faadecce`. `listItems` pages, sorts by code or name, filters by search and `uncounted_only`, and counts in one SQL statement (join by `entity_type`, `COUNT(*) OVER ()`, sort column from a code-side map, LIKE characters escaped); a page beyond the end reads the count once. Only `difference_pct` sort and `outside_only` (visible result) read the set in memory. This change keeps the behavior, so no test failed first: the existing item tests are the safety net, and two tests were added (page beyond the end with the total, LIKE escape).

**L2 — Approval authority comes from the token, not the database (S14).** `decision.service.ts` `assertApprover` and the cancel check use `actor.perms` of the PASETO token. An Account whose Role lost `warehouse:opname:approve` keeps it until the token expires. The route guards (`requirePerm`) have the same limit across the repo. Separation of the PJ is read from the database (`pj_account_id`). Fix: re-read `role.permissions` and `position.is_system` of the actor inside the transaction for approve, return, and cancel, or accept the repo-wide token limit and record it.

Disposition: accepted, fixed in `87df0e93f`. approve, return, and cancel read `role.permissions`, `position.is_system`, and `status` of the actor from the database in the transaction (`currentAuthority`); an Account that lost the key or is not ACTIVE gets 403. Three tests failed first (approve, return, and active cancel; plan cancel; suspended Account).

**L3 — A plan replay skips the Warehouse scope check (S05).** `plan.service.ts` `findReplay` answers the first plan for the same key and the same actor before it checks the scope. An actor that lost the Warehouse scope between the two calls still reads the plan detail once. The request hash covers the actor, so no other actor can use it. Fix: run the scope lookup (`scopedOpnameWhere`) before the replay answer, or accept.

Disposition: accepted, fixed in `32a2b8e1f`. `findReplay` checks the Warehouse scope after it matches the key and the hash, and answers 404 outside it. Test failed first (the replay answered the plan).

**L4 — The post transaction timeout equals the request timeout (S22).** `decision.service.ts` `postOpname` sets `timeout: 60_000`; `src/app.ts` times a request out at 60 s. Fix: 30 s (`start` already uses 30 s). A posting of 450 items takes well under 1 s in the tests.

Disposition: accepted, fixed in `87df0e93f`. The post and approve transaction timeout is 30,000 ms. A constant: no test.

**L5 — A Warehouse with an active opname can be soft-deleted or change its role (BR9, D14).** `warehouse.service.ts` `softDelete` and `assertStockRoleChangeable` do not look at `stock_opnames`. A Warehouse with no stock history can change to `QC_INCOMING` during a count and then post into a QC Warehouse; a soft-deleted Warehouse keeps its freeze until the opname ends. Both run under the Warehouse row `FOR UPDATE`, so adding the check after that lock is race-free. Fix: refuse both with 409 while an opname is `COUNTING`, `COUNTED`, or `WAITING_APPROVAL`; add two tests.

Disposition: accepted, fixed in `4a007c0ba`. `softDelete` and a `stock_role` change refuse with 409 `WAREHOUSE_STOCK_OPNAME_ACTIVE` while an opname is `COUNTING`, `COUNTED`, or `WAITING_APPROVAL`, checked after the existing Warehouse `FOR UPDATE`. `warehouse.opname-guard.test.ts` (5 tests; 4 failed first). A change that keeps the role is not blocked.

**L6 — Blind result opens after a cancel (BR10, A2).** The result is hidden only for `COUNTING` round 1. A PJ can cancel a started opname and then read `system_qty` and differences of its own count. The system balance is readable on the stock screens anyway, so the leak is small. Fix if BR10 must hold after the cancel: hide the result for a `CANCELLED` opname that has `count_round` 1 and no `finished_at`. Decision for the orchestrator.

Disposition: accepted by the user, BR10 extended (commit `b4e120874`). Fixed in `d55e44933`: the result is hidden for `COUNTING` round 1 and for `CANCELLED` with `finished_at` null. A return no longer clears `finished_at`, so a cancel after a return stays visible. Applies to the detail and the items; the count template holds no system quantity at all. Tests: `plan.service.test.ts` (failed first) and the route test AC40 (failed first when the predicate was reverted).

**L7 — BR27 and a test gap.** (a) BR27 lists "count upload" in the activity log. The preview writes none (dry run, same exemption as `previewHandler` in R002); the save ("Terapkan") writes one row per request. Confirm this reading, or add a log row to the preview. (b) AC12 and AC13 name the QC handover; the tests use the FG adjust (real caller) and `postStockEntries` (every caller). A QC handover test into a frozen Warehouse is not written.

Disposition: (a) rejected by the orchestrator: the preview is a dry run and writes nothing; the save ("Terapkan") writes the log row (R002 dry-run exemption); no change. (b) accepted, test added in `f7afcbf74`: `handover.opname-freeze.test.ts` shows a QC handover receive into a frozen STANDARD Warehouse answers 409 `STOCK_WAREHOUSE_FROZEN` with no state change (AC12) and posts after the opname is posted (AC13). The guard already existed, so this test passed at its first correct run.

### Notes without a fix (design decisions, recorded for QA)

- `pj-options` lists name and email of Accounts that can be PJ to every holder of the write key in the Warehouse scope. This is the picker of BR2; the list is capped at 50.
- One person can hold `write` and `tolerance`, set the tolerance to 100, create a plan, and post it without a second person. BR24 separates the key, not the person. Segregation of duties is a role-design matter for RBAC, not code.
- Any holder of the write key in scope edits or cancels a `PLANNED` plan of another planner (BR5 has no owner rule).
- The freeze message names the opname number to every writer of the Warehouse, also a writer without the opname read key. It carries no other data.

## Coverage (owasp.md)

- Idempotency: found and tested. Plan create, post, and approve store the key and the request hash with a unique constraint in the transaction (`create_idempotency_key`, `post_idempotency_key`); replay answers the first result with `replayed: true` and writes no second log; another payload, another actor, another action, or a key of another opname answers 409 `IDEMPOTENCY_CONFLICT`; a new key on a posted opname answers 409 `STOCK_OPNAME_STATUS_CONFLICT` (`plan.service.test.ts`, `decision.service.test.ts`, `decision.races.test.ts`, route tests). Start, counts, finish, return, and cancel are status-guarded under the opname row lock and need no key (flow.md).
- Race conditions: found and tested. Opname row `FOR UPDATE`, Warehouse `FOR NO KEY UPDATE` at start, `FOR SHARE` plus the ledger locks at posting, partial unique index for one active opname. Tests: parallel start of two plans, held-lock start versus a posting (both orders), 5 parallel identical posts, 4 parallel different keys, post versus cancel, 4 parallel approves, and a held opname lock. Open: M1 (a writer that skips the ledger), L5.
- N+1: not found. Start inserts the snapshot in one statement per item type; counts update in one statement; posting reads items once and posts through batch statements; item names load with one query per type; no `await` in a loop over rows. L1 is a read-volume point, not an N+1.
- A01 Access control / API1 / API5 / API7: found none open. `requirePerm` first on all 16 new routes; the service answers 404 outside the Warehouse scope (S05) for every read and write; PJ checks and the PJ-never-approves rule read `pj_account_id` from the database; the actor comes from `c.get("user")`. L2 (token perms), L3 (replay scope).
- A02 Misconfiguration / API8: not found. No new env variable, no CORS or header change. Two queue names and their workers are removed.
- A03 Supply chain: n/a. No dependency changed (`bun audit` not needed).
- A04 Cryptography: n/a. No secret or token handling; request hashes use SHA-256 through `stockRequestHash`.
- A05 Injection: not found. Raw SQL uses tagged templates and `Prisma.join`/`Prisma.sql` only; sort keys come from `z.enum` and a code-side map; CSV cells are written with a leading apostrophe for a formula prefix and the parser strips one (AB8 tests).
- A06 Insecure design / API6: found M1 (freeze bypass by a direct writer), L5, L6, and the design notes above. Business flows are guarded by status, PJ, approver, and idempotency.
- A07 Authentication / API2: not found. No auth change; `/api/app/*` keeps `authenticate` and `requireActive`.
- A08 Data integrity: found M1 only. Server-computed fields (system quantity, difference, tolerance copy, status, actor, document number) never come from the client; every write body is a strict object (AB1, AB9 tests); posted opnames, items, and decisions have no update or delete path (S13, S17); a posting runs in one transaction with the ledger.
- A09 Logging and alerting: found L7(a). Every write controller calls `logActivity` after the service; a replay writes none (AC37 test); descriptions carry the server-made document number and the Warehouse slug, no reason or note text and no secret.
- A10 Exceptional conditions: not found. A posting that would go negative answers 400 `STOCK_INSUFFICIENT` and rolls back (test); lock and unique-violation errors map to 409; no Prisma text reaches a response.
- API3 Object properties: not found. Responses are mapped DTOs parsed with the shared schemas in the route tests; blind fields are null while the first count runs (AC14, AB6 tests on detail, items, and template). L6.
- API4 Resource consumption: found M2, L1, L4. Body limit 1 MB plus framing with 413 before the parser (S06 test), file over 1 MB 413, at most 2,000 lines, at most 1,000 counts per save, `take` at most 100, PJ options at most 50.
- API9 Inventory: not found. The new routes are in `docs/modules/warehouse/stock-opname/api.md`; the removed import routes answer 404 (AC35 tests); no integration route changes.
- API10 Third-party APIs: n/a. No outbound call.

## Checked, no issue

- Authorization: 16 new routes gated with 401 and 403 tests (table-driven in `stock-opname.routes.test.ts`), the preview route with its own 401 and 403 test; the cancel route accepts `write` or `approve` and refuses a read key; the Warehouse scope gives 404 on every read and write (AB4 tests); the PJ and the approver rules have service and route tests (AC10, AC26, AB5, AB7).
- SQL: tagged templates only; no `$queryRawUnsafe`; the guard query binds the opname id and the location ids; no dynamic identifier.
- Input: strict shared schemas; `idempotency_key` is a UUID; the count save is capped at 1,000 distinct items; a note and a reason have a length cap.
- Fraud and integrity: the freeze guard reads after the caller's Warehouse share lock and the start holds the stronger lock (AB3 held-lock tests in both orders); the ledger refuses a negative later month; an empty posting still opens the month rows (`openStockPeriods`).
- Removal (BR25): no route, controller, service, bulk upsert, queue, or worker of the FG and RM stock import remains in `apps/api/src`; `rg -n -e "stock/import" -e "STOCK_IMPORT" -e "applyFGStockImport" apps/api/src` finds nothing. The shared import schemas stay until T22 (N3). Rollout note: the `fg-stock-import` and `rm-stock-import` queues must be empty before the deploy.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/stock-opname` | ok (strict body, 422) | ok (S11 key, parallel test) | ok (403) | ok (404) | n/a | n/a | n/a |
| PUT `/:slug` | ok (strict body) | ok (idempotent edit) | ok (403) | ok (404) | n/a | ok (409 after start) | n/a |
| POST `/:slug/start` | ok (strict empty body) | ok (parallel start test) | ok (403, not PJ) | ok (404) | n/a | ok (409) | n/a |
| PUT `/:slug/counts` | ok (strict body, item must belong) | ok (last value wins) | ok (403, not PJ) | ok (404) | ok (422 scale, range, 1,000 cap) | ok (409) | n/a |
| GET `/:slug/count-template` | n/a | n/a | ok (403) | ok (404) | n/a | ok (409) | ok (formula cells escaped); 🟡 M2 no rate limit |
| POST `/:slug/counts/preview` | n/a | n/a | ok (403, not PJ) | ok (404) | ok (rejected rows) | ok (409) | ok (1 MB 413, 2,000 lines, header, formula strip); 🟡 M2 |
| POST `/:slug/finish` | ok (strict empty body) | ok (409 on a repeat) | ok (403, not PJ) | ok (404) | n/a | ok (409) | n/a |
| POST `/:slug/post` | ok (strict body) | ok (S11, 5 parallel) | ok (403, not PJ) | ok (404) | ok (ledger guard) | ok (409) | n/a |
| POST `/:slug/approve` | ok (strict body) | ok (S11, 4 parallel) | ok (403; PJ never approves) | ok (404) | ok (ledger guard) | ok (409) | n/a |
| POST `/:slug/return` | ok (strict body, note required) | ok (409 on a repeat) | ok (403; PJ never returns) | ok (404) | n/a | ok (409) | n/a |
| POST `/:slug/cancel` | ok (strict body, reason required) | ok (409 on a repeat) | ok (403 by status rule) | ok (404) | n/a | ok (409) | n/a |
| PUT `/:slug/opname-tolerance` | ok (strict body, 0–100, two decimals) | ok (same value) | ok (403 without the key) | ok (404) | ok (422 outside range) | n/a | n/a |

## Revision 2026-11-23

Skill: backend-security-review (solo run: the be owner). Fixes: none in this launch.

### Scope

The backend code added after the integrated scan of `d2ae0b4b8` (the file diff from `3097099f5~1` to `9765cd139`, limited to this list):

- `apps/api/src/lib/stock-ledger.ts`: the freeze guard joins `warehouses` and names the Warehouse in the 409 message (QA5, `6af33e4a2`).
- `apps/api/src/lib/stock-document-number.ts` and `modules/application/warehouse/transfer/transfer.service.ts`: the transfer uses the shared allocator with an optional `month` key (`bb732cd67`).
- `packages/shared/src/rbac/warehouse-access.ts`, `permission-dependencies.ts`, `modules/application/rbac/{role,permission}`: the list `WAREHOUSE_ACCESS_REQUIRED_KEYS` and the opname and transfer prerequisites (`6629db357`).
- The list `accuracy_pct` contract change (`053534889`: `stock-opname.shared.ts`, `plan.service.ts`, shared schema) and the T22 removal of the FG and RM import schemas.
- BR17: `permission-dependencies.ts` and `purchase-capabilities.ts` (no `warehouse:read` for the PO write keys, `a255b0c3b`), `tracking.schema.ts`, and `purchase/tracking/{route,controller,service}` with `GET /qc-warehouses` capped at 100 rows (`454c18e1a`, `59c9febce`).

Routes reviewed: 1 new route, `GET /api/app/purchase/tracking/qc-warehouses`. The list `GET /api/app/warehouse/stock-opname` changed its response only. The 16 opname routes keep the findings of the first review.

### Findings

No high finding. No medium finding. Three low points; none needs a fix before the merge. Each has a proposed fix for the coordinator to accept or reject.

**R1 — The lookup lists every active QC_INCOMING Warehouse, not only the Warehouses in the actor's Warehouse scope (S05, API1).** Low, by design (BR17, AC22).
`tracking.service.ts` `listQcWarehouses` reads `stock_role = QC_INCOMING` and `deleted_at IS NULL` and selects `slug` and `name`. An actor with only `warehouse:read:<slug>` keys sees the names of other QC Warehouses. The caller needs `purchase:tracking:write` and `qc:incoming:create`, and the arrival write (`resolveArrivalQcWarehouse`) has never checked the Warehouse scope. The response holds no stock, no id, no type. Proposed fix: none. Record the design in `docs/modules/purchase/receipt-flow` if it is not there. The `IN_TRANSIT` system Warehouse is not listed (`stock_role` filter; test `ensureSystemWarehouse`).

**R2 — The lookup does not filter `type` for RAW_MATERIAL (S12 class, functional).** Low.
`resolveArrivalQcWarehouse` refuses a QC_INCOMING Warehouse without the type `RAW_MATERIAL` (422 `WAREHOUSE_STOCK_ROLE_INVALID`). The lookup offers such a row, so a user can pick an option the arrival refuses. The server stays safe. Proposed fix: add `type: { has: "RAW_MATERIAL" }` to the `where` and one test row.

**R3 — `nextStockDocumentNumber(prefix, client, month?)` does not check the format of `month` (D13).** Low.
The one caller (`transfer.service.ts` `serverPeriod().key`) computes it from the clock. The value is a bound parameter, so there is no injection. A future caller could create a sequence row with any text. Proposed fix: refuse a `month` that does not match `^\d{6}$` with an `Error` in the function, and add one test.

Note without a fix. The server does not enforce the `warehouse:read` prerequisite of the opname and transfer keys when a Role saves (`role.service.ts` checks only the BR17 master rule). The prerequisite lives in the Role editor and in `warehouseScopeOf`. A Role with `warehouse:opname:write` and no Warehouse key reaches the route guard, then gets an empty scope: 404 for every read and write (AB4 tests). No data leaks. This was the state at the first review (A01 line).

### What the review checked

1. **`requirePerm` on the new route.** `.get("/qc-warehouses", requirePerm(trackingWrite), requirePerm(incomingCreate), handler)` is the first middleware (BSEC001). The static path is registered before `/:poSlug`, so the param route cannot catch it. `tracking.qc-warehouses.test.ts` has 401 (no token), 403 (only `qc:incoming:create`; no key), 403 (only `purchase:tracking:write`, AC23), and 200 with both keys and no Warehouse key (AC22). The 403 tokens use `is_system: false`.
2. **The data the lookup returns.** A bare array of `{ slug, name }`, parsed with `ResponsePurchaseTrackingQcWarehouseListSchema` in the test, key set asserted equal to `["name", "slug"]`. Soft-deleted, STANDARD, and `IN_TRANSIT` rows are not returned. `take: 100` with `orderBy name, id` bounds the read (D10, S22), and a test inserts 101 rows.
3. **No purchase or QC write lost a scope check.** The diff touches no write handler of `purchase/tracking`, `purchase/po`, or `qc/incoming`. The arrival still runs `createArrivalIncoming` → `resolveArrivalQcWarehouse` under the Warehouse share lock (active, `QC_INCOMING`, `RAW_MATERIAL`). The route keys of the arrival POST are unchanged. The PO write ignores a sent `destination_warehouse_slug` (receipt flow BR7), so the PO draft needs no Warehouse read.
4. **PO draft keys without `warehouse:read` read no Warehouse data beyond the lookup.** `rg` over `purchase/po` finds no `prisma.warehouse` read except the include of `{ slug, name }` for the stored destination and the receipt Warehouse in the PO detail (`po.service.ts:117,147`). Both exist before this change and sit behind the PO read keys. No `/api/app/warehouse` route accepts a PO key: `requirePerm(warehouse:read)` or its scoped form guards them. Dropping the prerequisite changes the Role editor only. No backend code reads `PERMISSION_PREREQUISITES`.
5. **Freeze guard (QA5).** The SQL is a tagged template; the opname id and the location ids are bound; `ownOpnameId` is bound too. The join adds the Warehouse name to the 409 text. The writer already names that Warehouse in its own request, so the text adds no new data. The call sites and the lock order are unchanged (M1 evidence stays valid). `stock-ledger.opname-freeze.test.ts` and `transfer-freeze.test.ts` cover the message.
6. **List `accuracy_pct`.** One grouped tagged query per page, ids bound as `uuid[]`, no `await` in a loop (D09). `isSummaryHidden` gives no entry for PLANNED, COUNTING round 1, and CANCELLED before the first finish, so the list does not open the blind count (BR10, AC40). Tests: `plan.service.test.ts` (hidden and visible rows), `stock-opname.routes.test.ts`, `stock-opname.schema.test.ts`.
7. **T22.** No import schema or route of the FG and RM stock import remains in `apps/api/src`. The 10 routes still answer 404 (AC35 tests).
8. **Transfer integration.** The allocator keeps one statement and a unique `document_number`; the `month` key follows the Jakarta month for `TRF` only (`bb732cd67`; test `stock-document-number.test.ts`). Point R3 applies.

### Coverage lines that changed (owasp.md)

- Idempotency: unchanged. The new route is a read. The stock writers keep their keys.
- Race conditions: unchanged. M1 stays closed. The freeze guard has the same locks.
- N+1: not found. The list accuracy is one query per page; the lookup is one query.
- A01 Access control / API1 / API5: found none open. New route has two `requirePerm` keys with 401 and 403 tests. R1 is by design. The Warehouse scope of the opname routes is unchanged.
- A06 Insecure design / API6: found the note on the server-side prerequisite (no data leak). R2 is a functional mismatch.
- A08 Data integrity: found R3 (format of the allocator `month`).
- API3 Object properties: not found. The lookup returns `slug` and `name`; the list returns `accuracy_pct` only for a visible result.
- API4 Resource consumption: not found. Lookup cap 100; list accuracy is one grouped query per page.
- All other lines (A02, A03, A04, A05, A07, A09, A10, API2, API7–API10): unchanged. No new dependency, env variable, outbound call, or log field.

### Abuse-case walk (new route)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET `/purchase/tracking/qc-warehouses` | n/a (no body, no query) | n/a (read) | ok (403 with one key only) | 🟡 R1 by design (names only) | n/a | n/a | n/a |

Remediation: none in this launch. Dispositions of R1–R3: for the coordinator.

## Revision 2026-11-23 (QA Q9: formula text in RM barcodes and Google Sheets)

Skill: backend-security-review (solo run: the be owner). Fixes: the change itself.

### Scope

`19fc6845a`, `ce87d6149`, `c56272d07`: `packages/shared/src/lib/spreadsheet-formula.ts` (new), `RequestRMSchema.barcode`, `RMImportRowSchema` barcode, and `apps/api/src/lib/google-sheets.ts`. No route, permission, or table changes.

### Findings

No high or medium finding. One low point, accepted:

**R4 — Existing RM rows may hold a formula-prefixed barcode (S07, A08).** Low. The guard refuses new input only. An existing row keeps its barcode and is escaped in the sheet. Its edit form now refuses the save until the barcode changes. Rollout note in the plan: a read-only count before the deploy.

### What the review checked

1. **Injection (S18, A03).** Every Sheets write goes through `toSheetValues`, so the RM, supplier, and fragrance rows are escaped as well as FG (`google-sheets.test.ts`). The RM CSV export already escaped string cells (`rm.service.ts:541`). The stock opname template escapes code and name (BB48 live).
2. **No double escape.** A cell that starts with `'` is not escaped again, so the FG row builder output stays `'=…` (test `keeps plain numbers, empty cells, and a cell the row builder already escaped`).
3. **Input validation (H02, S07).** Both RM barcode input paths (create/update route and the master import) refuse `'`, `=`, `+`, `-`, `@`, tab, and CR, the same set as the FG code. A plain number such as `-5` stays a number in the sheet.
4. **Data integrity.** The sheet resync matches rows by the slug and code columns. Google returns the shown value without the apostrophe, so the match is unchanged.

### Coverage lines that changed (owasp.md)

- A03 Injection: formula injection closed for the four sheet writers and both RM barcode inputs.
- All other lines: unchanged.
