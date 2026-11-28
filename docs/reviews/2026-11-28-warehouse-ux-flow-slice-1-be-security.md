Skill: backend-security-review
Scope: apps/api (warehouse list supply_summary and transfer count; PUT /api/app/warehouse/:slug/outlet-supplies; range f46cf7c17..1108ddb61)
Findings: SEC-1 (Medium, D12, D14, T07), SEC-2 (Medium, T07, D14), SEC-3 (Low, S06, API4), SEC-4 (Low, E04, S03), SEC-5 (Low, S22). Outside this range, O1 (pre-existing, not counted in Status).
Remediation:
- SEC-1 (Medium): fixed in 71629881b. `softDelete` checks the active Outlet links inside the transaction, after the Warehouse `FOR UPDATE` lock and the `deleted_at` recheck. The check outside the transaction is removed (moved, per the continuation brief). Test: `apps/api/src/test/warehouse/warehouse.soft-delete-outlet-race.test.ts`, two held-lock tests for both orders. RED before the fix: the forward case returned ok.
- SEC-2 (Medium): fixed in 3e21180cb (test only). Test: `SEC-2 stale lock set retry` in `outlet-supply.service.test.ts`. A new link to an Outlet outside the first read forces the retry; expect 200 and priorities 1..n. Mutation check: `MAX_ATTEMPTS = 1` made the test fail, then the value was restored.
- SEC-3 (Low): fixed in 5bccffae4. `bodyLimit` of 256 KB on `PUT /:slug/outlet-supplies`, the sales-analytics pattern. Test: 413 for a 300 KB body, no row change. RED before the fix: 200.
- SEC-5 (Low): fixed in db7bab9c2. One budget of 45 s covers all attempts. Each transaction timeout is the time left, and the connection wait is at most 10 s, so the last attempt ends by 55 s (bound stated in the code comment). No test: the review marked it optional.
- SEC-6 (Medium): fixed in 9067d54ea. The Outlet create takes `FOR SHARE` on the named Warehouses (sorted id order) before its read. Test: `apps/api/src/test/outlet/outlet.create-race.test.ts`, held-lock race. RED before the fix: 201.
- SEC-7 (Medium): fixed in 9067d54ea. The create passes the actor's Warehouse scope; an out-of-scope Warehouse is refused. Tests: `apps/api/src/test/outlet/outlet.security.routes.test.ts`, SEC-7 group. RED before the fix: 201.
- SEC-8 (Low): fixed in 9067d54ea. One message for missing, trashed, or out-of-scope slugs; the type message only for an in-scope Warehouse. Tests: SEC-8 group in the same file. RED before the fix: old message.
- SEC-9 (Low): fixed in 9067d54ea. 256 KB `bodyLimit` on Outlet create and update (after `requirePerm`); supply slug items `.max(255)`. Tests: SEC-9 group in the routes file and in `packages/shared/src/outlet/outlet.schema.test.ts`. RED before the fix: 201, 200, and 400 for a 256-character slug.
- SEC-4 (Low): rejected, no code change. Verified: `outlet:update` requires `outlet:read` (`packages/shared/src/rbac/permission-dependencies.ts:110`), and the echo pattern matches `outlet.service.ts:80-83`. An actor with `outlet:update` already reads Outlet names.

Re-review: Re-review 3 (fix 9067d54ea; HEAD 9067d54ea at the code commit, the evidence commit follows). See the section "Re-review 3 (Outlet create fix: SEC-6 to SEC-9)" at the end of this file. Re-review 2 (HEAD 2d54257f1) left SEC-6 to SEC-9 open; Re-review 1 (HEAD db7bab9c2) closed SEC-1 and SEC-2 (Medium), and its result stands for that range.

Status: PASS

# Security Review — ux-flow slice 1, backend (checkpoint after T7 and T8)

Plan: `docs/plans/2026-11-28-warehouse-ux-flow-slice-1.md` (T7 list `supply_summary`, T8 Outlet supply save).
Module docs: `docs/modules/warehouse/ux-flow/README.md`, `api.md`, `flow.md`.
Routes reviewed: 2 changed routes and every route of the warehouse module that the commit touched.
- `GET /api/app/warehouse` (list, changed: `supply_summary`, `active_transfer_count`).
- `PUT /api/app/warehouse/:slug/outlet-supplies` (new).
- Sibling routes of `warehouse.route.ts` (detail, create, update, delete, stock, tolerance, transfer, stock-opname) checked for the gate only. No change in range.

Confidence labels: **[Certain]** for a fact read from code or a test run. **[Likely]** for an inference from code. **[Guessing]** for a gap in information.

## Findings

### SEC-1 (Medium): trash of a Warehouse can commit with an active Outlet link

- Path: `apps/api/src/modules/application/warehouse/warehouse.service.ts:587-595` (link check, no lock) and `:601-613` (`FOR UPDATE` on the Warehouse, then the trash write). The in-transaction check `assertNoSupplyRelation` (`:570-580`) reads `warehouse_supplies` only, not `outlet_warehouses`.
- Risk: **[Likely]** an Outlet save that adds Warehouse W commits between the pre-check (`:587`) and the `FOR UPDATE` (`:601`). `softDelete` then trashes W. The result is an active Outlet supplied by a trashed Warehouse. The new save refuses a trashed Warehouse (BR10), but the trash path does not refuse a link added just before it.
- Rules: D12, D14 (check after the lock), T07 (no race test for this path).
- Fix: inside the transaction, after the `FOR UPDATE` and the `deleted_at` recheck, run the same `outletWarehouse.findMany` with `outlet: { deleted_at: null }`. Refuse with 400 and list the Outlet codes. Keep the pre-check as the fast path.
- Test (held-lock, deterministic): hold an uncommitted Outlet save that adds W to O2 and keeps W `FOR SHARE`. Start `softDelete(W)`, release the hold, then expect 400 and `deleted_at` still null. Add the reverse order: trash first, then the save answers 400 (BR10).
- Note: the window already exists for the Outlet form save (`outlet.service.ts:194-203`). This slice adds a second writer that creates the same link.

### SEC-2 (Medium): the stale lock-set retry has no test

- Path: `apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.service.ts:78-79` (throws `OutletLockSetStale`) and `:138-150` (retry loop, 409 at attempt 3).
- Evidence: **[Certain]** no test name in `apps/api/src/test/warehouse/outlet-supply/` names a stale, retry, or attempt case. The held-lock tests (AC14 a and b, AB4) do not create a new link on the saved Warehouse between the first read and the lock.
- Risk: **[Likely]** the retry reads correctly on review: `lockIds` is rebuilt on each attempt, and the transaction rolls back. A later change (for example, a lock set built once, or a retry that keeps the old `linkedBefore`) passes every current test.
- Rules: T07 (concurrency path of the 1..n priority invariant, AC14), D14.
- Proposed test (held-lock, deterministic):
  1. Start a hold transaction H. H inserts the link (W, O3) and takes `FOR UPDATE` on O1. H does not commit.
  2. Start the save of W with `outlet_slugs = [O1]`. Its first read sees only O1. It blocks on the O1 lock.
  3. Commit H. The save gets O1, reads `linkedAfter = {O1, O3}`, and throws `OutletLockSetStale`.
  4. Expect the second attempt to lock O1 and O3, answer 200, and keep priorities 1..n with no gap or duplicate.
- Optional: a second test with a spy that forces the stale error three times. Expect 409 `Relasi outlet sedang berubah, coba lagi` and no row change.

### SEC-3 (Low): no body limit on the new PUT route

- Path: `apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.route.ts:11-19`.
- Risk: **[Certain]** the route has no `bodyLimit`. The schema limits the list to 500 slugs of up to 255 characters, so a valid body is about 128 KB. The body is read in full before `validate("json")` runs. A caller with the three keys can send a much larger body.
- Rules: S06, API4.
- Fix: add `bodyLimit({ maxSize: 256 * 1024, onError: ... })` before `validate("json", ...)`. Use the same pattern as `apps/api/src/modules/application/inventory/shared/write-body-limit.shared.ts`. Map the error to `PayloadTooLargeError`.
- Test: a body over 256 KB answers 413 and changes no row. A body of 500 slugs at 255 characters answers 200 or the business refusal, not 413.
- Note: other write routes of the warehouse module have no `bodyLimit` either. That is the same gap, outside this range.

### SEC-4 (Low): the 400 messages echo request slugs and name Outlets

- Path: `outlet-supply.service.ts:63` (missing slugs echoed from the request), `:82` (trashed Outlets), `:105` and `:109` (Outlet names in the BR10 refusals).
- Risk: **[Likely]** a caller with `outlet:update` but without `outlet:read` can test whether an Outlet slug exists. The echo of the request text is JSON only, so no injection. BR10 requires the Outlet names in the refusal, so the names stay.
- Rules: E04, S03.
- Fix: for `missing`, return a count (for example, "2 outlet tidak ditemukan") instead of echoing slugs, if `api.md` does not require the slugs. Decision for the owner: whether `outlet:read` should gate the names. **[Guessing]** the role preset of BR13 gives `outlet:update` without `outlet:read` in practice; check the Role data before the fix.
- Test: a missing slug answers 400 with the count and no request text.

### SEC-5 (Low): three attempts can run longer than the 60 s request timeout

- Path: `outlet-supply.service.ts:139-150` (up to three attempts) and `:143` (`maxWait: 10_000, timeout: 30_000`). The app sets a 60 s Hono timeout (`apps/api/src/app.ts:91`).
- Risk: **[Likely]** each attempt can take up to 40 s (`maxWait` plus `timeout`). Under contention, the total can pass 60 s. The client then gets a timeout while the last attempt still runs (S22).
- Rules: S22.
- Fix: a deadline for the whole loop. Stop retrying when the elapsed time exceeds about 45 s, and answer 409. Or reduce the per-attempt timeout to 15 s.
- Test: optional. A unit test of the loop with a fake clock.

## Outside this range (not counted in Status)

### O1 (pre-existing): a type change can remove FINISH_GOODS while Outlets still link the Warehouse

- Path: `warehouse.service.ts:404-412` (`assertRoleAndTypeRules`). It refuses a removed type only when an open transfer uses it. It does not read `outlet_warehouses`.
- Effect: **[Likely]** an Outlet can keep a supplier that is no longer FINISH_GOODS. BR10 refuses such a save, but the state is reachable already.
- Proposed follow-up (new plan item, not this slice): refuse a removal of FINISH_GOODS while an active Outlet link exists, under the same lock.

## Checked, no issue

- **Authorization (S01, S05).** `outlet-supply.route.ts:14-17` has `requirePerm` for `warehouse:read`, `warehouse:update`, and `outlet:update`. Tests: 401; 403 for missing `outlet:update` (AC13); 403 for a scoped `warehouse:read:<slug>` key (AB1); 403 for missing `warehouse:read`.
- **Scope and IDOR (S05, API1).** `outlet-supply.service.ts:132-136` uses `scopedSlugWhere` and `NOT_SYSTEM_WAREHOUSE`. An out-of-scope slug answers 404 with the same text as an unknown slug. Test: scope 404 (service test "404: a scope without Pusat SBY").
- **Transfer count (BR2).** `warehouse.controller.ts:14-16` uses `hasPerm(c, "warehouse:transfer:read")`. Without the key, the response has no `active_transfer_count` key. Tests: `warehouse.supply-summary.routes.test.ts:115` and `:132`.
- **Supply counts across scope (BR2).** `supplied_from_count`, `supplies_to_count`, and `outlet_count` count partners outside the reader's scope. This is the decision in BR2 and is accepted. The count reveals no name or slug.
- **N+1 (D09, T09).** `supplySummaryOf` (`warehouse.service.ts:213-237`) runs four grouped queries per page, whatever the page size. Test: N2 in the supply-summary test. The save uses one `findMany` for the Outlets, one for the links, and one `createMany`. No query in a loop.
- **Bounds (D10, S22).** `take` is capped by the list query (existing). The Outlet list is capped at 500 and the link count at 1000 (`outlet-supply.service.ts:14`, `warehouse.schema.ts:61`). The `slug` param has a minimum length but no maximum; the value is an equality lookup, and the URL length bounds it.
- **Validation (H02, H03, S06).** `RequestWarehouseOutletSupplySchema` (`warehouse.schema.ts:63-69`): array of trimmed strings, 1 to 255 characters each, at most 500, no duplicates. The body goes through `validate("json")`; the controller uses `getValidated`. No `c.req.json()`. No `z.coerce`.
- **SQL (D04, D05, BSEC003).** Only tagged templates (`outlet-supply.service.ts:54`, `:70`). `Prisma.join` binds the ids. No `$queryRawUnsafe`.
- **Lock order (D14).** The save takes the Warehouse `FOR SHARE` (`:54`), then the touched Outlets `FOR UPDATE` in one sorted statement (`:70`).
  - The Outlet form save locks one Outlet (`outlet.service.ts:181-183`). Its Warehouse lookup has no lock (`outlet.service.ts:74-77`). The `KEY SHARE` of its link insert is compatible with `FOR SHARE`. No cycle **[Likely]**.
  - The Warehouse update locks Warehouses in sorted order and takes no Outlet lock (`warehouse.service.ts:370`). No cycle.
  - Two saves of different Warehouses lock Outlets in the same order. No cycle.
  - The held-lock tests AC14 (a and b) and AB4 show no deadlock on these paths.
- **Mapping of errors (E01–E04).** The service throws `AppError` subclasses only (`BadRequestError`, `NotFoundError`, `ConflictError`). No Prisma text reaches the client. A Postgres deadlock (`40P01`) would map to 500; no cycle was found, so it is not reached **[Likely]**.
- **Activity log (S02, S14).** `outlet-supply.controller.ts:41` writes one row per line after the commit. The lines name only the slugs from the database (`outlet-supply.service.ts:91-92`), not request text. Control characters (L139) do not apply.
- **Idempotency (S11).** Not a stock, money, or document write. The save replaces the set, so the same body changes nothing (test "a save with the same set changes no priority"). Idempotency key: n/a with this reason.
- **Response (S03, API3).** `warehouseService.detail(slug, scope)` returns the mapped DTO. No credential or internal field.
- **Timeout (S22).** One transaction is 30 s, below the 60 s request timeout. Retries are covered by SEC-5.
- **Routes outside the diff.** `warehouse.route.ts` keeps `requirePerm` on every route checked in this range.
- **Tests run.** `bun run --cwd apps/api test src/test/warehouse/outlet-supply/`: 18 pass, 0 fail, 51 `expect()` calls. Database `flamboyan_whui_be_test`, Redis 6391 index 5.

## Abuse-case walk (PUT /api/app/warehouse/:slug/outlet-supplies)

| Question | Answer |
|---|---|
| 1 tamper (price, owner, actor, status) | ok: the body has only `outlet_slugs`. Priorities, ids, and actor come from the server (S10) |
| 2 repeat or parallel | partly: one effect by the Outlet lock and the held-lock tests (AC14, AB4). The stale retry is untested (SEC-2) |
| 3 low-privilege actor | ok: 403 per missing key (four tests) |
| 4 other scope | ok: 404 (scope test) |
| 5 quantity or amount | n/a: no quantity or amount |
| 6 posted record | ok: a trashed Warehouse answers 400 with no change (test at routes:172). A trash race is open (SEC-1) |
| 7 file or CSV | n/a: no file, no CSV |

## Coverage (owasp.md)

- Idempotency: n/a. The PUT replaces one set, is a no-op on a repeat, and posts no stock, money, or document (S11). The same-set test covers it.
- Race conditions: found (SEC-1, SEC-2). Not found: a deadlock path (lock order checked, held-lock tests AC14 and AB4). The stale retry branch has no test.
- N+1: not found. `supply_summary` uses four grouped queries per page; the save uses no query in a loop. Test N2 covers the list.
- A01 Access control / API1 / API5 / API7: not found, for the new route and the list. Three keys on the route, scope 404, transfer count by key. No fetch of a user URL (API7 n/a). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: found (SEC-3, no body limit). Not found: CORS and `secureHeaders` unchanged in this range.
- A03 Supply chain: n/a. No dependency change in the range.
- A04 Cryptography: n/a. No secret, token, or hash in the change.
- A05 Injection: not found. Tagged-template SQL and `Prisma.join`; the validated schema bounds the input.
- A06 Insecure design / API6: found (SEC-1, a window in the trash flow). Abuse-case walk done (table above).
- A07 Authentication / API2: n/a. No login, refresh, or token change. The 401 test covers the route.
- A08 Data integrity: found (SEC-1). Not found: a 1..n priority gap on the tested paths. The activity row is written after the commit (J02 gap, pre-existing).
- A09 Logging and alerting: not found. The activity log names DB slugs only. No alerting rule exists (no rule in the repo).
- A10 Exceptional conditions: found (SEC-5, a timeout can pass the request limit). Not found: a raw error to the client.
- API3 Object properties: not found. Strict input shape; mapped response DTO.
- API4 Resource consumption: found (SEC-3, no body limit; SEC-5, retry time). The 500-slug and 1000-link caps are present.
- API9 Inventory: n/a. No integration route in the range; `docs/integration/openapi.v1.json` is unchanged.
- API10 Third-party APIs: n/a. No outbound call.

## Commands

- `bun run team:whoami`: exit 0, `Mode: solo`.
- `bun run --cwd apps/api test src/test/warehouse/outlet-supply/`: exit 0, 18 pass, 0 fail.
- `bun run check:security -- --base f46cf7c17 --head HEAD`: run after the commit. Result in the worker report.

## Ledger row (for the plan owner)

| Task | Gate | Result | Evidence |
|---|---|---|---|
| T7, T8 | backend-security-review checkpoint | FAIL: SEC-1 (Medium), SEC-2 (Medium); Low SEC-3, SEC-4, SEC-5 | this file |
| T7, T8 | backend-security-review re-review | PASS: SEC-1, SEC-2, SEC-3, SEC-5 fixed; SEC-4 rejected (verified) | this file, Remediation section |
| T24, T25, fix 2d54257f1 | backend-security-review re-review 2 | OPEN: SEC-6 (Medium), SEC-7 (Medium); Low SEC-8, SEC-9. No fix in this launch | this file, section "Re-review 2 (Outlet scope change)" |

# Re-review 2 (Outlet scope change)

Scope: T24 (Outlet create with `primary_warehouse_slug`; Outlet update without supplier fields), T25 (`primary_outlet_slugs` on the Outlet supply save), fix 2d54257f1.
Diff: `git diff 998dfdd62..2d54257f1 -- apps/api` (12 files, 442 insertions, 134 deletions).
Routes reviewed: `POST /api/app/outlet`, `PUT /api/app/outlet/:slug`, `PUT /api/app/warehouse/:slug/outlet-supplies`. Sibling routes of `outlet.route.ts` checked for the gate only; no change.
Method: read the diff and the full service files; Zod probe of the shared schemas (scratch, not committed); scoped test run. No code change. No reviewer launched.

Confidence labels: **[Certain]** for a fact read from code or a probe. **[Likely]** for an inference from code. **[Guessing]** for a gap in information.

## Findings

### SEC-6 (Medium): Outlet create reads the Warehouse without a lock; a soft delete can commit first

- Path: `apps/api/src/modules/application/outlet/outlet.service.ts`, `create`, transaction, `resolveSupplyWarehouses` (plain read, no `FOR SHARE`). Soft delete: `apps/api/src/modules/application/warehouse/warehouse.service.ts:581` (`FOR UPDATE`) and `:586` (link check).
- Risk: **[Likely]** Create reads the Warehouse as active. Soft delete locks it, finds no committed link, and commits the trash. The create then inserts its link. The foreign key takes `FOR KEY SHARE`, which the trash does not block. Result: an active Outlet supplied by a trashed Warehouse. The window existed before this range for `supply_warehouse_slugs`. The primary path makes it the normal create path.
- Rules: D14, T07. `docs/modules/warehouse/ux-flow/flow.md` → Lock order says every writer takes `FOR SHARE`. Its "Tambah Outlet" row takes no lock and does not cover a trash race.
- Fix: in the create transaction, run `SELECT id FROM warehouses WHERE id IN (...) ORDER BY id FOR SHARE` before `resolveSupplyWarehouses`. Then read the rows. Update the "Tambah Outlet" row of `flow.md`.
- Test (held-lock, deterministic): (a) a create holds `FOR SHARE` on W and does not commit; start `softDelete(W)`; commit the create; expect 400 and `deleted_at` null. (b) Reverse order: soft delete holds the lock; the create waits; after the commit, expect 400 and no Outlet row.

### SEC-7 (Medium): Outlet create links a Warehouse outside the actor's warehouse scope

- Path: `apps/api/src/modules/application/outlet/outlet.route.ts:47-50` (`requirePerm("outlet:create")` only, no scope). `outlet.service.ts`, `resolveSupplyWarehouses` (no scope filter). The response (`mapResponse`) returns `supplies[].name`.
- Risk: **[Likely]** A Role with `outlet:create` and `warehouse:read:<slug>` can make an Outlet supplied by a Warehouse outside its scope. That changes the other Warehouse's supply relation. AB1 denies the same change from the Warehouse side. The response shows the Warehouse name. The legacy `supply_warehouse_slugs` path has the same gap; it predates this range.
- Rules: S05, API1; access-scope AB1.
- Decision for the owner: whether `outlet:create` is a global key. **[Guessing]** The design expects the scope on this relation, because AB1 applies it.
- Fix (default): pass `resolveWarehouseScope(user)` into `create`. Add `warehouseScopeWhere(scope)` to the Warehouse lookup. An out-of-scope slug gets the same 400 as a missing slug. If the owner keeps the key global, record that decision in the module docs and in access-scope.
- Test: a scoped actor with `outlet:create` and `warehouse:read:gfg-sby` posts primary `gfg-bdg`. Expect 400, no Outlet row, no link row. The same actor posts `gfg-sby`. Expect 201.

### SEC-8 (Low): Outlet create errors reveal Warehouse slugs and types

- Path: `outlet.service.ts`, `resolveSupplyWarehouses`: "Warehouse berikut tidak ditemukan / sudah dihapus: <slugs>" and "Warehouse berikut bukan tipe FINISH_GOODS: <slugs>".
- Risk: **[Certain]** A caller with only `outlet:create` learns whether an active Warehouse slug exists, and its type. The message echoes request values as JSON. No injection.
- Rules: E04, S03.
- Fix: with SEC-7, an out-of-scope, missing, or trashed slug gets one message. Name the type only for an in-scope Warehouse.
- Test: a missing slug and an out-of-scope RM slug return the same status and body.

### SEC-9 (Low): Outlet create and update have no body limit; legacy supplier slugs have no length cap

- Path: `outlet.route.ts:47-56` (no `bodyLimit` on `POST /` or `PUT /:slug`). `packages/shared/src/outlet/outlet.schema.ts:21` (`supply_warehouse_slugs` items: `z.string().trim().min(1)`, no `.max`). `apps/api/src/app.ts` sets no global body limit; only the auth routes have one.
- Risk: **[Certain]** A caller with `outlet:create` can send up to 20 slugs of any length. The body is read in full before `validate` runs. The primary path caps its slug at 255 characters; the legacy path does not.
- Rules: S06, API4.
- Fix: add `.max(255)` to the item schema. Add a 256 KB `bodyLimit` to `POST /` and `PUT /:slug`, as SEC-3 did for the save route.
- Test: a body over 256 KB answers 413. A 256-character slug is refused with no row change.

## Checked, no issue

- **Authorization (S01, S05).** `requirePerm` on every Outlet route is unchanged in this range. The save route keeps three keys (`outlet-supply.route.ts:16-18`). The scoped Warehouse lookup (`saveOutletSupplies`) answers 404 out of scope. Scoped tests pass (see Commands).
- **Mass assignment (BR23, C10).** `UpdateOutletSchema` omits both supplier keys (`packages/shared/src/outlet/outlet.schema.ts:53-57`). Probe [Certain]: an update body with `supply_warehouse_slugs` and `primary_warehouse_slug` parses to `{ name }`. `update` writes only the named fields and no `outlet_warehouses` row.
- **Type reset (AC31).** Probe [Certain]: a body without `type` has no `type` key after parsing. A body with `POPUP` keeps `POPUP`. The write uses `type: data.type`, so `undefined` leaves the column alone.
- **Create validation (AC30).** Probe [Certain]: both supplier keys are refused; neither is refused; `primary_warehouse_slug` alone is accepted. The FINISH_GOODS and trash check runs inside the create transaction. It has no lock (SEC-6).
- **Primary subset (C11).** `saveOutletSupplies` refuses a primary slug outside `outlet_slugs` with 422 (`ValidationError`) before any database read. No oracle.
- **Lock order (D14).** Unchanged: Warehouse `FOR SHARE` (step 1), then sorted Outlet `FOR UPDATE` (step 4). The primary order reads `rowsOfOutlets` after the lock, and `readIds` is inside the lock set. No new lock.
- **Priority rewrite (D09).** One `deleteMany` and one `createMany` for all touched Outlets. No query in a loop. The new list keeps the old order after the primary, so priorities run 1..n.
- **Activity log (S14).** `outlet.controller.ts` `createHandler` and `updateHandler` write one row each. Save lines use database slugs (`rowOf(id).slug`), never request text. This includes the "dijadikan utama" rows.
- **Errors (E01–E04).** The new code throws only `AppError` subclasses (`ValidationError`, `BadRequestError`, `ConflictError`, `NotFoundError`). No Prisma text reaches the client.
- **Bounds (S22, D10).** Save: 500 slugs per array, 1000 links, 256 KB body (SEC-3 still in place). Two full arrays of 255-character slugs come to about 258 KB, below the 262,144-byte limit **[Likely]**.
- **Raw SQL (BSEC003).** No new raw SQL in this range. Existing tagged templates and `Prisma.join` are unchanged.
- **Response (S03, API3).** `mapResponse` returns the mapped DTO. No new field.
- **Idempotency (S11).** n/a for the save: no stock, money, or document write. The save replaces one set; a repeat changes no row. Outlet create is not idempotent: a retry adds a second Outlet, as before this range. This is a UX note, not an S11 finding.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /api/app/outlet | ok (S10: server sets slug, code, updated_by) | UX note: retry adds a second Outlet | ok (403 without `outlet:create`) | 🔴 SEC-7 | n/a | 🔴 SEC-6 (trash race) | n/a |
| PUT /api/app/outlet/:slug | ok (supplier keys stripped, probe) | ok (no link change) | ok (403 without `outlet:update`) | n/a (Outlet has no warehouse scope) | n/a | n/a | n/a |
| PUT /api/app/warehouse/:slug/outlet-supplies | ok (slugs only; ids and priority from the server) | ok (set semantics, Outlet lock) | ok (403, three keys) | ok (404) | n/a | ok (400 for a trashed Warehouse; trash race covered by SEC-1 test) | n/a |

## Coverage (owasp.md)

- Idempotency: n/a. No stock, money, or document write (S11). The save replaces one set and a repeat changes no row. Outlet create is not idempotent (UX note only).
- Race conditions: found (SEC-6). Not found: save lock order (held-lock tests AC14, AB4; SEC-2 stale-retry test present).
- N+1: not found. The primary path reuses the same reads; `rowsOfOutlets` runs once per save.
- A01 Access control / API1 / API5 / API7: found (SEC-7, Outlet create scope). Not found: `requirePerm` unchanged on the Outlet and save routes; scope 404 on save. API7: n/a (no URL from a user).
- A02 Misconfiguration / API8: found (SEC-9, no body limit on Outlet `POST` and `PUT`). Not found: CORS and `secureHeaders` unchanged in this range.
- A03 Supply chain: n/a. No dependency change in the range; `check:audit` not run.
- A04 Cryptography: n/a. No secret, token, or hash in the change.
- A05 Injection: not found. Tagged templates, `Prisma.join`, bounded input; no new raw SQL.
- A06 Insecure design / API6: found (SEC-6, SEC-7).
- A07 Authentication / API2: n/a. No change to login, refresh, or token.
- A08 Data integrity: found (SEC-6). Not found: priorities 1..n after the rewrite; Outlet type not reset on update.
- A09 Logging and alerting: not found. `logActivity` on each write; database slugs only. The repo has no alert rule.
- A10 Exceptional conditions: not found. `AppError` only; the SEC-5 budget is still in place.
- API3 Object properties: not found. The probe strips supplier keys; the response DTO is mapped.
- API4 Resource consumption: found (SEC-9). Not found: save body cap (SEC-3), 500-slug and 1000-link caps.
- API9 Inventory: n/a. No integration route in the range; `docs/integration/openapi.v1.json` is unchanged.
- API10 Third-party APIs: n/a. No outbound call.

## Commands

- `git fetch origin main`: exit 0.
- `bun run check:security -- --base f46cf7c17 --head HEAD` (before the evidence commit): exit 0. Last line: `security-quality: PASS (67 changed files, 2 security scope(s))`. This run checks the committed range before this section.
- `bun run --cwd apps/api test src/test/outlet src/test/warehouse/outlet-supply`: exit 0. 197 pass, 0 fail, 856 `expect()` calls. Database `flamboyan_whui_be_test`, Redis 6391 index 5.
- `bun /tmp/warehouse-ui-flow/probe-outlet-schema.ts` and `probe-outlet-type.ts`: exit 0. Scratch files, not committed.

Expected after the evidence commit: the scan fails, because `Status:` no longer reads exactly `PASS`. That is the gate working. The fix loop must close SEC-6 and SEC-7 first.

# Re-review 3 (Outlet create fix: SEC-6 to SEC-9)

Scope: `apps/api/src/modules/application/outlet/` (create, update, route, controller), `packages/shared/src/outlet/outlet.schema.ts`, and the warehouse test setup that calls `outletService.create`.
Fix commit: `9067d54ea`. Routes reviewed: `POST /api/app/outlet`, `PUT /api/app/outlet/:slug`. Other Outlet routes are unchanged.
Findings closed: SEC-6 (Medium), SEC-7 (Medium), SEC-8 (Low), SEC-9 (Low). Status: PASS (no 🔴 or Medium finding open).

Confidence labels: **[Certain]** for a fact read from a test run or code. **[Likely]** for an inference.

## Remediation per finding

- SEC-6: `9067d54ea`. The create transaction runs `SELECT id FROM warehouses WHERE slug IN (...) ORDER BY id FOR SHARE` before the read (D14). Held-lock test: a soft delete holds `FOR UPDATE`; the create waits, then answers 400 and writes no Outlet or link row. RED before the fix: 201. **[Certain]**
- SEC-7: `9067d54ea`. The controller passes `warehouseScopeOf(actor.perms, actor.is_system)`. The service filters the Warehouse read by the scope. Tests: route SEC-7 group (out-of-scope 400, in-scope 201, global 201, legacy path 400). RED before the fix: 201 for an out-of-scope Warehouse. **[Certain]**
- SEC-8: `9067d54ea`. One message for a missing, trashed, or out-of-scope slug: `Gudang pemasok tidak ditemukan atau tidak bisa dipilih: <slug>`. The type message appears only for an active in-scope Warehouse. Tests: route SEC-8 group. **[Certain]**
- SEC-9: `9067d54ea`. `bodyLimit` of 256 KB on `POST /` and `PUT /:slug`, placed after `requirePerm` and before `validate`. Supply slug items have `.max(255)`. Tests: 413 for POST and PUT (300 KB body, no row change), 422 for a 256-character legacy or primary slug, 400 (not 422) for a 255-character slug, and two shared schema tests. RED before the fix: 201, 200, and 400. **[Certain]**

## Decisions and side effects

- [Likely] A role that holds `outlet:create` but no `warehouse:read` key can no longer name a supplier Warehouse. The owner should confirm this in the module docs.
- [Likely] The lock takes `FOR SHARE` on every named slug, including an out-of-scope one. This changes no data.
- Test setup: six calls in `warehouse.service.test.ts` (lines 113, 129, 146, 150, 503) and `warehouse.supply.service.test.ts` (line 366) pass `{ all: true }` as the third argument. The orchestrator approved this ownership change. Two message assertions in `outlet.service.test.ts` now expect the SEC-8 message. No other assertion changed.
- Open documentation item: `docs/modules/warehouse/ux-flow/flow.md`, row "Tambah Outlet", still says it takes no lock. It is outside this worker's ownership. The owner must update it.

## Commands

- `bun run --cwd apps/api test src/test/outlet/`: exit 0, 176 pass, 0 fail, before the warehouse setup edit.
- `bun run --cwd apps/api test src/test/warehouse/`: exit 0, 694 pass, 0 fail, after the setup edit.
- `bun run --cwd packages/shared gate`: exit 0.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0, after the setup edit.
- `bun run check:parity`: exit 0.
- `git fetch origin main` and `bun run check:security -- --base f46cf7c17 --head HEAD`: see the worker report.
