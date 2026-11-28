Skill: backend-security-review
Scope: apps/api (warehouse list supply_summary and transfer count; PUT /api/app/warehouse/:slug/outlet-supplies; range f46cf7c17..1108ddb61)
Findings: SEC-1 (Medium, D12, D14, T07), SEC-2 (Medium, T07, D14), SEC-3 (Low, S06, API4), SEC-4 (Low, E04, S03), SEC-5 (Low, S22). Outside this range, O1 (pre-existing, not counted in Status).
Remediation:
- SEC-1 (Medium): fixed in 71629881b. `softDelete` checks the active Outlet links inside the transaction, after the Warehouse `FOR UPDATE` lock and the `deleted_at` recheck. The check outside the transaction is removed (moved, per the continuation brief). Test: `apps/api/src/test/warehouse/warehouse.soft-delete-outlet-race.test.ts`, two held-lock tests for both orders. RED before the fix: the forward case returned ok.
- SEC-2 (Medium): fixed in 3e21180cb (test only). Test: `SEC-2 stale lock set retry` in `outlet-supply.service.test.ts`. A new link to an Outlet outside the first read forces the retry; expect 200 and priorities 1..n. Mutation check: `MAX_ATTEMPTS = 1` made the test fail, then the value was restored.
- SEC-3 (Low): fixed in 5bccffae4. `bodyLimit` of 256 KB on `PUT /:slug/outlet-supplies`, the sales-analytics pattern. Test: 413 for a 300 KB body, no row change. RED before the fix: 200.
- SEC-5 (Low): fixed in db7bab9c2. One budget of 45 s covers all attempts. Each transaction timeout is the time left, and the connection wait is at most 10 s, so the last attempt ends by 55 s (bound stated in the code comment). No test: the review marked it optional.
- SEC-4 (Low): rejected, no code change. Verified: `outlet:update` requires `outlet:read` (`packages/shared/src/rbac/permission-dependencies.ts:110`), and the echo pattern matches `outlet.service.ts:80-83`. An actor with `outlet:update` already reads Outlet names.

Re-review: HEAD db7bab9c2 (last code commit; the evidence commit changes docs only). Result: each accepted finding was checked against its diff and its test. SEC-1 and SEC-2 (Medium) are closed. No high or medium finding stays open. The re-check ran in the building session; no reviewer was launched (continuation brief).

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
