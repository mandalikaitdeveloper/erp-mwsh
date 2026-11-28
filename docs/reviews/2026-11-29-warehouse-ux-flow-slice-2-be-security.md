Skill: backend-security-review
Scope: apps/api (warehouse my-tasks count; transfer list and detail next_steps and status_group=my_tasks; stock-opname list and detail next_steps and view=my_tasks; range cfd9e2d19^..HEAD, with the contract commit cfd9e2d19 in packages/shared)
Findings: SEC-1 (Medium, S22, D10, API4), SEC-2 (Low, S22, API4, API6), SEC-3 (Low, N3, N4, FS01), SEC-4 (Low, decision, FS01). No High finding. SEC-1 is open, so Status is not PASS.
Remediation: none applied. This is the checkpoint launch and it fixes nothing. The continuation launch applies the fixes listed below.
Re-review: Checkpoint. The warehouse and rbac test suites and the API typecheck pass on the source at dc7a66914 (see "Commands run"). SEC-1 to SEC-4 stay open. The continuation launch repeats this review after its fixes.
Status: OPEN (SEC-1 Medium; SEC-2 to SEC-4 Low)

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

- Path: `apps/api/src/modules/application/warehouse/my-tasks/my-tasks.route.ts:13` (`requireAnyPerm` only). `my-tasks.service.ts:28-37` (two counts in `Promise.all`).
- Risk: **[Likely]** An actor with one read key can call the endpoint in a loop. Each call pays SEC-1 plus two counts. The Warehouse stock route limits its reads (`apps/api/src/modules/application/warehouse/stock/stock.route.ts:12`, 30 requests per 60 s). This route has no limit.
- Rules: S22, API4, API6.
- Fix: add `rateLimiter({ namespace: "warehouse-my-tasks", maxRequests: N, interval: 60 })` after `requireAnyPerm`, as in `stock.route.ts`. Choose N from the web refresh rule (page open, own action, window focus; README A3). Test: 429 after N calls. The 401 and 403 tests stay as they are.

### SEC-3 (Low): an opname list row and `view=my_tasks` disagree for a system position that is not the PJ

- Path: `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts:304` (`pjAllowed`: a system position passes). `:367-369` (`opnameMyTasksWhere`: S1–S3 need `pj_account_id = actor`, so a system position is excluded). `apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts:156` (a list row keeps every `can_act` step).
- Risk: **[Pasti]** by code reading; not run as a test. An unfiltered opname list shows a row whose `next_steps` holds COUNT with `can_act: true` for a system position that is not the PJ. The same row is absent from `view=my_tasks` and from the badge. `flow.md` (lines 49–50) says S1–S3 are `can_act` false in the list filter for this actor. This is not an authorization gap. `assertPj` lets the system position through on the server (`stock-opname.shared.ts:71-73`), so the server accepts what the list shows. It breaks N3: the filter and the function must agree.
- Rules: N3, N4, FS01.
- Fix: in the list mapper (`plan.service.ts:156`), keep a step with `pj: true` only when `actor.id === pj_account_id`. Keep the detail as it is (N4). Test: for a system position, on a `COUNTING` row and a `PLANNED` row, the list `next_steps` and `view=my_tasks` agree (N3).
- Not chosen: add system positions to the filter. That changes the badge count and the `flow.md` rule.

### SEC-4 (Low, decision): the list hides a `DRAFT` from its non-creators; the server submit accepts them

- Path: the list rule is `SUBMIT` with `where: { status: "DRAFT", created_by_id: actorId }` (`transfer-next-steps.shared.ts`, STEPS table). The server accepts it: `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:391-398` (`submit` checks the status and the source scope, not the creator). The route is `transfer.route.ts:55` (`requirePerm(transferWrite)`).
- Risk: **[Kemungkinan Besar]** This is not a privilege increase. A holder of `warehouse:transfer:write` with source scope could already submit any `DRAFT` before this slice. The only difference is visibility: a `DRAFT` by another creator is not in that user's "Perlu Tindakan Saya" tab. FS01 says the UI is not the authority, so the difference is not a security finding. It is an open business rule: `README.md` A2 is an ASSUMPTION.
- Rules: FS01, BR19, A2.
- Fix: no security fix. Product decision needed:
  - (a) Keep the server rule. Record A2 as accepted in the README. No code change.
  - (b) Add the creator rule to the server `submit`. This changes the server flow that BR19 freezes, so it needs approval first.

## Coverage (owasp.md)

- Idempotency: n/a. The range has no stock, money, or document write. Reads only.
- Race conditions: n/a. No write path changed.
- N+1: not found. `next_steps` is built in memory from relations loaded in the same query. Each tab costs one count per call. Hand review (T09: the repo has no statement counter).
- A01 / API1 / API5 / API7: found SEC-4 (decision only). Not found: scope on every branch (AB2, AB3, see below). No outbound URL. Tenant isolation: n/a (S09).
- A02 / API8: not found. No config, CORS, or header change in the range.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret, token, or hash.
- A05 Injection: not found. The SQL in `freeDifferenceTransferIds` is a tagged template with no user input (BSEC003). No sort change.
- A06 / API6: found SEC-2 (no rate limit on the badge). Abuse-case walk: no mutating endpoint in scope.
- A07 / API2: n/a. No authentication change.
- A08 Data integrity: n/a. No write.
- A09 Logging: not found. No log change. The badge is a GET and writes no activity log (S02).
- A10 Exceptional conditions: not found. Error paths are the existing `AppError` paths.
- API3 Object properties: not found. Mappers build fields one by one: `mapHeader` (`transfer.shared.ts:345`), `toListItem` (`stock-opname.shared.ts:183-184`). The count omits a key the actor may not see; it does not send 0 (`my-tasks.service.ts:34-37`).
- API4 Resource consumption: found SEC-1 (Medium) and SEC-2 (Low).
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
- **Indexes.** `StockTransfer` has `[status, created_at]`. `StockOpname` has `[warehouse_id, status]` and `[pj_account_id]`. `StockTransferEvent` has `[transfer_id, created_at]`. `StockTransferResolution` has `[transfer_id, status]`. The opname count is index-backed. The free-difference query has an index on status but no bound (SEC-1).
- **Slug collision.** `my-tasks` is not in `RESERVED_WAREHOUSE_SLUGS` (`warehouse.service.ts:186`). **[Likely]** No collision: the route is `/my-tasks/count` only, and no `/:slug/count` route exists. Reserving the slug is cheap hardening. It is not a finding.
- **Contract (`packages/shared`, `cfd9e2d19`).** Codes, Peran, and reasons are closed enums. The new query values (`status_group=my_tasks`, `view`) are enums, not free text. Response fields are optional integers or strings. **[Certain]**
- **Opname detail.** It reads the same row twice (`plan.service.ts:164-167`). This costs one read. Not a finding.

## Commands run

- `bun run --cwd apps/api test src/test/warehouse/` → exit 0. 749 pass, 0 fail, 42 files.
- `bun run --cwd apps/api test src/test/rbac/` → exit 0. 158 pass, 0 fail, 13 files.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` → exit 0 (`tsc --noEmit`).
- Test slot: `flamboyan_whs2_be_test`, `REDIS_DB=5`, Redis port 6391.
