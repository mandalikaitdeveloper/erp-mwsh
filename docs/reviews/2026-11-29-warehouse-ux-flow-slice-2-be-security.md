Skill: backend-security-review
Scope: apps/api (warehouse my-tasks count; transfer list and detail next_steps and status_group=my_tasks; stock-opname list and detail next_steps and view=my_tasks; range cfd9e2d19^..HEAD, with the contract commit cfd9e2d19 in packages/shared)
Findings: SEC-1 (Medium, S22, D10, API4), SEC-2 (Low, S22, API4, API6), SEC-3 (Low, N3, N4, FS01), SEC-4 (Low, decision, FS01). No High finding. SEC-1 to SEC-3 are fixed. SEC-4 is a recorded risk with no code change.
Remediation: SEC-1 fixed in 764a2bf94bc70d35bcb2ee96a35081ae985c0a18; its residual (F1, id cap) fixed in 3eaec1a1e. SEC-2 fixed in 0a7db38ffdb6d5755f44b6866800347de01fd4d2. SEC-3 fixed in 55ac35a25f433938f9c2b256add806ab16195e24. SEC-4: no code change. Details in "Remediation (continuation)".
Re-review: `security-quality: PASS (37 changed files, 1 security scope(s))` (exit 0, run on 7c1eed7a1 after the F1 fix; 0 findings). The F1 residual of SEC-1 is in Remediation (continuation, SEC-1 residual).
Status: PASS

# Security Review — warehouse ux-flow slice 2, backend (checkpoint after T7, T8, T9)

Plan: `docs/plans/2026-11-29-warehouse-ux-flow-slice-2.md` (T10).
Module docs: `docs/modules/warehouse/ux-flow/README.md`, `flow.md`, `api.md`.

Routes reviewed: 5 changed routes, plus the sibling routes of the warehouse module for the gate.
- `GET /api/app/warehouse/my-tasks/count` (new). Gate: `requireAnyPerm(transferRead, opnameRead)`.
- `GET /api/app/warehouse/transfer` (list). Changed: `status_group=my_tasks`, `next_steps`, `group_counts.my_tasks`.
- `GET /api/app/warehouse/transfer/:slug` (detail). Changed: `next_steps`.
- `GET /api/app/warehouse/stock-opname` (list). Changed: `view=my_tasks`, `view_counts`, `next_steps`.
- `GET /api/app/warehouse/stock-opname/:slug` (detail). Changed: `next_steps`.

No write handler changed in the range. Checked by diff: the changed hunks are list and detail code only.

Confidence labels: **[Certain]** for a fact read from code or a test run. **[Likely]** for an inference from code. **[Guessing]** for a gap in information.

## Findings

### SEC-1 (Medium): unbounded, unscoped free-difference query on every transfer list and count

**Disposition:** SEC-1 (medium) accepted. Fix: `freeDifferenceTransferIds` takes the actor scope. When the scope is not "all", the raw query joins the destination Warehouse and filters its slug by the scope slugs (Prisma.join in the tagged template; never $queryRawUnsafe). When the scope is empty, return [] without a query. Call it inside the list's existing parallel batch, not before it, where the code allows it without a second round trip. No migration and no generated column (urgent path §2.0.2 item 8). Test first: a transfer IN_TRANSIT to a Warehouse outside the actor's scope is not in the returned ids, and the AB2, AB3 and AC20 tests stay green.

- Path: `apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts:155-167` (`freeDifferenceTransferIds`: no Warehouse scope, no limit). `:170-171` (`myTasksWhere` calls it when the actor holds `warehouse:transfer:receive`). `:94` (RECEIVE branch: `id: { in: [...freeDifferenceIds] }`).
- Callers: `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:82` (every list call, also without `status_group`) and `apps/api/src/modules/application/warehouse/my-tasks/my-tasks.service.ts:17` (every badge call).
- Risk: **[Likely]** Each transfer list call and each badge call scans every `IN_TRANSIT` transfer of every Warehouse, and joins its lines. The cost grows with the in-transit volume of the whole database, not with the actor's scope. The ids are then bound as one `IN` list. **[Guessing]** With a large id set, the bind-parameter count can pass a driver or Postgres limit. The list would then fail for every user with the receive key. No data leaks: the ids only narrow a `where` that already holds the scope.
- Rules: S22 (new unbounded query on a request path), D10 (no bound), API4.
- Fix, in the continuation launch:
  1. Limit the id query to the actor's destination Warehouses. RECEIVE is a destination step, so an id outside that scope cannot match the branch.
  2. Remove the all-scope full scan. Either move the free-difference condition into the database (a generated column or a view, with a partial index on `IN_TRANSIT`), or bound the id set and fail with a clear error. Record the choice in the ledger.
  3. Run the free-difference query inside the same `Promise.all` batch as the page query. It runs before the page query today, one after the other.
- Test first (`backend-testing`): a RED service test where an `IN_TRANSIT` free-difference row in another Warehouse changes nothing for the actor. Then a bound test with many in-transit rows that answers 200.

### SEC-2 (Low): `GET /my-tasks/count` has no rate limit; each call runs SEC-1 and two counts

**Disposition:** SEC-2 (low) accepted. Fix: add a rateLimiter to GET /my-tasks/count as in apps/api/src/modules/application/warehouse/stock/stock.route.ts:12 (own namespace "warehouse-my-tasks", reads limit of the same size). Add the existing rate-limit test pattern if one exists for stock (apps/api/src/test/warehouse/stock-opname/rate-limit.mount.test.ts shows one).

- Path: `apps/api/src/modules/application/warehouse/my-tasks/my-tasks.route.ts:13` (`requireAnyPerm` only). `my-tasks.service.ts:28-37` (two counts in `Promise.all`).
- Risk: **[Likely]** An actor with one read key can call the endpoint in a loop. Each call pays SEC-1 plus two counts. The Warehouse stock route limits its reads (`apps/api/src/modules/application/warehouse/stock/stock.route.ts:12`, 30 requests per 60 s). This route has no limit.
- Rules: S22, API4, API6.
- Fix: add `rateLimiter({ namespace: "warehouse-my-tasks", maxRequests: N, interval: 60 })` after `requireAnyPerm`, as in `stock.route.ts`. Choose N from the web refresh rule (page open, own action, window focus; README A3). Test: 429 after N calls. The 401 and 403 tests stay as they are.

### SEC-3 (Low): an opname list row and `view=my_tasks` disagree for a system position that is not the PJ

**Disposition:** SEC-3 (low) accepted. Fix: in the opname list rows, keep only the steps whose list filter would match: a PJ step (S1–S3) only when the actor is the PJ (pj_account_id = actor.id), so a system position that is not the PJ sees no PJ step on a row. The detail keeps N4 (system may act on S1–S3). Test first.

- Path: `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts:304` (`pjAllowed`: a system position passes). `:367-369` (`opnameMyTasksWhere`: S1–S3 need `pj_account_id = actor`, so a system position is excluded). `apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts:156` (a list row keeps every `can_act` step).
- Risk: **[Pasti]** by code reading; not run as a test. An unfiltered opname list shows a row whose `next_steps` holds COUNT with `can_act: true` for a system position that is not the PJ. The same row is absent from `view=my_tasks` and from the badge. `flow.md` (lines 49–50) says S1–S3 are `can_act` false in the list filter for this actor. This is not an authorization gap. `assertPj` lets the system position through on the server (`stock-opname.shared.ts:71-73`), so the server accepts what the list shows. It breaks N3: the filter and the function must agree.
- Rules: N3, N4, FS01.
- Fix: in the list mapper (`plan.service.ts:156`), keep a step with `pj: true` only when `actor.id === pj_account_id`. Keep the detail as it is (N4). Test: for a system position, on a `COUNTING` row and a `PLANNED` row, the list `next_steps` and `view=my_tasks` agree (N3).
- Not chosen: add system positions to the filter. That changes the badge count and the `flow.md` rule.

### SEC-4 (Low, decision): the list hides a `DRAFT` from its non-creators; the server submit accepts them

**Disposition:** SEC-4 (low) accepted as a recorded risk: README A2 (UI only) and BR19 (server flow unchanged). No code change.

- Path: the list rule is `SUBMIT` with `where: { status: "DRAFT", created_by_id: actorId }` (`transfer-next-steps.shared.ts`, STEPS table). The server accepts it: `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:391-398` (`submit` checks the status and the source scope, not the creator). The route is `transfer.route.ts:55` (`requirePerm(transferWrite)`).
- Risk: **[Kemungkinan Besar]** This is not a privilege increase. A holder of `warehouse:transfer:write` with source scope could already submit any `DRAFT` before this slice. The only difference is visibility: a `DRAFT` by another creator is not in that user's "Perlu Tindakan Saya" tab. FS01 says the UI is not the authority, so the difference is not a security finding. It is an open business rule: `README.md` A2 is an ASSUMPTION.
- Rules: FS01, BR19, A2.
- Fix: no security fix. Product decision needed:
  - (a) Keep the server rule. Record A2 as accepted in the README. No code change.
  - (b) Add the creator rule to the server `submit`. This changes the server flow that BR19 freezes, so it needs approval first.

## Remediation (continuation)

Each fix has a failing test first (L107). Each commit holds one fix and its test.

### SEC-1: commit 764a2bf94bc70d35bcb2ee96a35081ae985c0a18

- RED: `apps/api/src/test/warehouse/transfer/transfer.my-tasks.service.test.ts`. Two of the three new tests failed. An IN_TRANSIT transfer to a Warehouse outside the scope was in the ids. The empty-scope test ran a query.
- GREEN: the same file, `transfer.my-tasks.routes.test.ts`, and `my-tasks.routes.test.ts` pass: 35 pass, 0 fail. AB2, AB3, and AC20 stay green.
- Residual [Likely]: an actor with scope "all" still reads every IN_TRANSIT transfer. The id list grows with that volume.
- Residual [Guessing]: a very large id list can reach a bind-parameter limit for that actor. No migration was added (urgent path §2.0.2 item 8). The coordinator decides whether a later change adds a bound or a generated column.
- Update: the id list is capped now (F1, below). The scan of every IN_TRANSIT transfer of the scope remains.

### SEC-1 residual (F1, accepted at CODE review r3, rule S22, D10): commit 3eaec1a1e

- RED: `apps/api/src/test/warehouse/transfer/transfer.my-tasks.service.test.ts`, test "a limit of 1 keeps one id, logs one warning, and the my_tasks list still succeeds". It received 2 ids where 1 was expected.
- GREEN: the free-difference query orders by id and takes `FREE_DIFFERENCE_ID_LIMIT` + 1 rows (5000). Above the cap it keeps 5000 ids and logs one warning with the actor id and the limit. The list and the count stay 200.
- Recorded gap: above the cap, RECEIVE is missing for the transfers past it. The query still reads every IN_TRANSIT transfer of the scope. A generated column or a view is a coordinator decision.
- Verify: `src/test/warehouse/transfer/` and `src/test/warehouse/my-tasks/` pass: 387 pass, 0 fail. The API gate and `check:parity` exit 0.

### SEC-2: commit 0a7db38ffdb6d5755f44b6866800347de01fd4d2

- RED: `apps/api/src/test/warehouse/my-tasks/my-tasks.rate-limit.mount.test.ts`. The test failed: `rateLimiter` was not in the middleware list (index -1).
- GREEN: the same file, the stock-opname rate-limit test, and `my-tasks.routes.test.ts` pass: 16 pass, 0 fail.
- Scope of the proof: a real 429 does not run here. Rate limits skip under NODE_ENV=test (L190). The AST test proves the middleware order, as the stock-opname test does.

### SEC-3: commit 55ac35a25f433938f9c2b256add806ab16195e24

- RED: `apps/api/src/test/warehouse/stock-opname/my-tasks.service.test.ts`. The new test failed. A system position that is not the PJ got a POST step with `can_act: true` on a list row.
- GREEN: `src/test/warehouse/stock-opname/` passes: 168 pass, 0 fail. The detail still gives COUNT with `can_act: true` for the system position (N4).

### SEC-4: no code change

- Recorded risk only: README A2 (UI only) and BR19 (server flow unchanged).

## Coverage (owasp.md)

- Idempotency: n/a. The range has no stock, money, or document write. Reads only.
- Race conditions: n/a. No write path changed.
- N+1: not found. `next_steps` is built in memory from relations loaded in the same query. Each tab costs one count per call. Hand review (T09: the repo has no statement counter).
- A01 / API1 / API5 / API7: found SEC-4 (decision only). Not found: scope on every branch (AB2, AB3, see below). No outbound URL. Tenant isolation: n/a (S09).
- A02 / API8: not found. No config, CORS, or header change in the range.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret, token, or hash.
- A05 Injection: not found. The SQL in `freeDifferenceTransferIds` is a tagged template. Its only dynamic part is the actor's scope slugs, bound with `Prisma.join` (BSEC003). No sort change.
- A06 / API6: found SEC-2 (no rate limit on the badge). Abuse-case walk: no mutating endpoint in scope.
- A07 / API2: n/a. No authentication change.
- A08 Data integrity: n/a. No write.
- A09 Logging: not found. No log change. The badge is a GET and writes no activity log (S02).
- A10 Exceptional conditions: not found. Error paths are the existing `AppError` paths.
- API3 Object properties: not found. Mappers build fields one by one: `mapHeader` (`transfer.shared.ts:345`), `toListItem` (`stock-opname.shared.ts:183-184`). The count omits a key the actor may not see; it does not send 0 (`my-tasks.service.ts:34-37`).
- API4 Resource consumption: found SEC-1 (Medium) and SEC-2 (Low). Both are fixed (see Remediation).
- API9 Inventory: not found. The route is an app route, not an integration route. The Postman collection update belongs to T21, outside this range.
- API10 Third-party APIs: n/a. No outbound call.

## Abuse-case walk

No mutating endpoint changed in the range. The seven questions apply to write routes only. The read-side questions are in "Checked, no issue".

## Checked, no issue

- **Authorization.** `GET /my-tasks/count` has `authenticate` and `requireActive` from the app router (`apps/api/src/modules/application/app.routes.ts:21-22`). Then `requireAnyPerm(transferRead, opnameRead)` (`my-tasks.route.ts:13`). Tests: 401 without a token (`apps/api/src/test/warehouse/my-tasks/my-tasks.routes.test.ts:120-121`); 403 without both keys (`:124-129`). The transfer list answers 403 for `status_group=my_tasks` without transfer read (`apps/api/src/test/warehouse/transfer/transfer.my-tasks.routes.test.ts:167-170`).
- **Field presence per key.** A count is left out when the actor may not see it. It is not set to 0 (`my-tasks.service.ts:34-37`). `hasPerm` mirrors `requirePerm` for system positions (`apps/api/src/lib/validator.ts:25-31`). Tests: `my-tasks.routes.test.ts:132` (opname key only), `:142` (transfer key only).
- **AB2 (transfer list, Citra with `source_warehouse=gfg-cbb`).** The scope (`listWhere`) and the status group are ANDed (`transfer.service.ts:80-86`). Each branch adds its side scope (`transfer-next-steps.shared.ts:176-179`). Test: `apps/api/src/test/warehouse/transfer/transfer.my-tasks.routes.test.ts:155`.
- **AB3 (badge).** `transferCount` uses `transferScopeWhere` (`my-tasks.service.ts:16-19`). `opnameCount` uses the same Warehouse scope as the list: `requestContext` (`stock-opname.shared.ts:60-63`) and `resolveWarehouseScope` (`warehouse.shared.ts:11`) feed both. The opname `where` holds `warehouseScopeWhere` in every branch (`stock-opname.shared.ts:367-369`). Tests: `my-tasks.routes.test.ts:189-208`.
- **FS01 (no write path changed).** The changed hunks are list and detail code in `transfer.service.ts` (`detail` at `:51`, `list` at `:78`), `plan.service.ts` (`list` at `:124`, `detail` at `:163`), and the two controllers. The transfer write routes keep `requirePerm` and `forbidActAs` (`transfer.route.ts:49-71`). The opname write checks (`assertPj`) are unchanged.
- **Information exposure in `next_steps`.** A list row carries only `can_act` steps (`plan.service.ts:156`, transfer list `filter(can_act)`). A detail carries every open step. Its fields are warehouse slug and name, and `pj_name` on the opname PJ steps. Those fields already appear in the detail: the transfer detail loads both Warehouses (`transfer.shared.ts` `DETAIL_INCLUDE`), and the opname detail loads `pj` (`stock-opname.shared.ts:173`). `reason` shows only the caller's own permission state. No new exposure. **[Kemungkinan Besar]**
- **Explicit mappers.** No raw row is spread into a response. `mapHeader` and `toListItem` list each field. The `events`, `receipts`, and `resolutions` loaded for `next_steps` do not reach the body.
- **Bounds.** List `take` is at most 100 in the shared schema. Lines per transfer are at most `MAX_LINES` (`packages/shared/src/warehouse/transfer/transfer.schema.ts:106`). The `next_steps` loads are per page, not per table.
- **Indexes.** `StockTransfer` has `[status, created_at]`. `StockOpname` has `[warehouse_id, status]` and `[pj_account_id]`. `StockTransferEvent` has `[transfer_id, created_at]`. `StockTransferResolution` has `[transfer_id, status]`. The opname count is index-backed. The free-difference query has an index on status. Since the SEC-1 fix it also filters by the destination Warehouse slug (no new index).
- **Slug collision.** `my-tasks` is not in `RESERVED_WAREHOUSE_SLUGS` (`warehouse.service.ts:186`). **[Likely]** No collision: the route is `/my-tasks/count` only, and no `/:slug/count` route exists. Reserving the slug is cheap hardening. It is not a finding.
- **Contract (`packages/shared`, `cfd9e2d19`).** Codes, Peran, and reasons are closed enums. The new query values (`status_group=my_tasks`, `view`) are enums, not free text. Response fields are optional integers or strings. **[Certain]**
- **Opname detail.** It reads the same row twice (`plan.service.ts:164-167`). This costs one read. Not a finding.

## Commands run

- `bun run --cwd apps/api test src/test/warehouse/` → exit 0. 749 pass, 0 fail, 42 files.
- `bun run --cwd apps/api test src/test/rbac/` → exit 0. 158 pass, 0 fail, 13 files.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` → exit 0 (`tsc --noEmit`).
- Test slot: `flamboyan_whs2_be_test`, `REDIS_DB=5`, Redis port 6391.

Continuation (after the fixes; each command ran without a pipe):

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` → exit 0. Conventions 0 error, 0 warn. Arch 74 pass. `tsc --noEmit` exit 0.
- `bun run --cwd apps/api test src/test/warehouse/` → exit 0. 754 pass, 0 fail, 43 files.
- `bun run --cwd apps/api test src/test/rbac/` → exit 0. 158 pass, 0 fail, 13 files.
- `bun run check:parity` → exit 0. enum-parity 0 error. module-parity 0 warn.
- `git fetch origin main` → exit 0. Base `6d555b99d293a0ee81c02bbaf1b772d7892242b5`.
- `bun run check:security -- --base 6d555b99d293a0ee81c02bbaf1b772d7892242b5 --head HEAD` → see Re-review.

Continuation 2 (F1, the id cap; commit 3eaec1a1e, evidence commit 7c1eed7a1):

- `bun run --cwd apps/api test src/test/warehouse/transfer/ src/test/warehouse/my-tasks/` → exit 0. 387 pass, 0 fail, 17 files.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` → exit 0. Conventions 0 error, 0 warn. Arch 74 pass. `tsc --noEmit` exit 0.
- `bun run check:parity` → exit 0. enum-parity 0 error. module-parity 0 warn.
- `git fetch origin main` → exit 0.
- `bun run check:security -- --base 6d555b99d293a0ee81c02bbaf1b772d7892242b5 --head HEAD` → exit 0, PASS (see Re-review).
