# Security review — item purchase data, backend track (feature/item-fg-purchase-be)

Skill: backend-security-review
Scope: apps/api (modules/application/item/{fg,rm,shared,retention}, test/setup.ts and test/item/purchase), diff 658f2c572..71564cb90 on `feature/item-fg-purchase-be`. The contract (`packages/shared/src/item/`, `packages/shared/src/suppliers/`) at f6a7b3531 was read for the request and response shapes, and findings F2 and F3 name it as the owner.
Findings: one high (F1), one medium (F2), three low (F3, F4, F5). Every finding carries its proposed fix below. No fix was applied in this launch: this is the security checkpoint of the `orchestrator` (worker-spec, `Outcome: checkpoint`).
Remediation: none applied in this launch. The continuation launch applies the accepted fixes of F1–F5, adds the missing tests, and reruns the checks. F2 and F3 need the contract owner (ARC) and, for F2, a migration.
Re-review: not run in this launch. `bun run check:security` runs at the orchestrator step O7 after the fix commit (the skill skips the scan inside a worker). This file records the hand review; the O7 output is the machine evidence. A hand pass over the diff 658f2c572..71564cb90 plus every route of the two touched route files found the five items below.
Status: FAIL — one high (F1) and one medium (F2) are open; the fixes were not applied in this checkpoint launch.

Routes reviewed: 25 (13 under `/api/app/item/fg`, 12 under `/api/app/item/rm`; the only new route is `PATCH /api/app/item/fg/plan-purchase`).

## Findings

### High

**F1 — BR8 fragrance check is bypassed by the inline supplier path (S01, S10, A01/API1, API5, AB1, AC16).**
`apps/api/src/modules/application/item/shared/item-supplier.shared.ts:114-139` and `:164-178`. `getOrCreateSupplier` selects `id` and `deleted_at` only (`:119`), so it does not know the kind of the supplier it resolves. The loop adds an id to `incomingFragranceIds` only when the entry sends `supplier_slug` (`:170`). `assertFragranceSupplierChange` (`:194-205`) therefore sees an empty list.
Risk: an actor with `item:rm:write` or `item:fg:write` and without `supplier:fragrance:read` sends a row as `{ "supplier": { "name": "Aroma Prima", "country": "Indonesia" }, ... }` with no `supplier_slug`. `normalizeSlug` (`lib/utils/normalize-slug.ts:1-8`) maps the name to the slug of the existing fragrance supplier, the row links to it, and the request answers 200 or 201 instead of 403. The same request with the slug answers 403 (AC16 test, `test/item/purchase/item-supplier.write.test.ts:304`). On an edit the stored-row count of `:203` runs before `replaceItemSuppliers`, so an item without a fragrance row accepts the new one. The item then shows `can_edit_suppliers: false` to that actor. No supplier master data reaches the client (the response filter holds), so the effect is the unauthorized write and the hidden association that S3 and S4 will read.
Proposed fix: add `is_fragrance` to the `select` of `getOrCreateSupplier` and return it with `{ id, created }`. In `resolveItemSuppliers`, push an existing (`created: false`) fragrance supplier id into `incomingFragranceIds`. A supplier created in this transaction is never a fragrance supplier (`is_fragrance` defaults to false). Add two route tests: create and edit with an inline name of an existing fragrance supplier → 403, and 0 rows stored. Do the same in `inventory/shared/supplier-resolve.shared.ts` + `rm.service.ts:43-49` when the RM writer moves to the item module.

### Medium

**F2 — `min_buy` and `lead_time` have no upper bound, so a huge value answers 500 instead of 422 (H02, S06, S22, A10; abuse walk question 5).**
`packages/shared/src/suppliers/supplier-link.schema.ts:25` (`min_buy: z.number().min(0).nullable().optional()`) and `:26` (`lead_time: z.number().int().positive().nullable().optional()`). The database holds `Decimal(18,2)` and `int4` with lower-bound CHECKs only (`apps/api/prisma/migrations/20261129130000_item_purchase_data/migration.sql:45-46`). The values reach the raw insert at `item-supplier.shared.ts:232-243`.
Risk: `min_buy: 1e20` or `lead_time: 1e12` passes the contract. Postgres answers error 22003 (`numeric field overflow` / `value out of range for type integer`), Prisma raises `PrismaClientUnknownRequestError`, and `errorHandler` answers the generic 500. No row changes: the transaction rolls back. The client cannot distinguish a bad value from a server fault, and the error log fills with user-caused failures. The abuse walk expects 422 with no state change.
Proposed fix (contract owner, ARC): `.max(1_000_000_000)` on `min_buy` and `.max(36_500)` on `lead_time`, with the same upper bounds in the two CHECKs of a follow-up migration. Add a contract test for both, and a route test that a huge value answers 422 and stores nothing.

### Low

**F3 — `supplier_slug` and `addresses` carry no max length in the request contract (S06, S22).**
`packages/shared/src/suppliers/supplier-link.schema.ts:20` (`supplier_slug: z.string().trim().min(1).optional()`) and `:14` (`addresses: z.string().trim().nullable().optional()`). The same string in a query is capped at 255 (`item/item.schema.ts:140`). A body is capped only where the route sets `bodyLimit` (F5). The item writer ignores `addresses` and `phone` (`getOrCreateSupplier` stores neither).
Proposed fix: `.max(255)` on `supplier_slug` and `.max(500)` on `addresses`, or drop `addresses` and `phone` from the shared row if no caller stores them.

**F4 — supplier Clean Trash answers 500 when an item supplier row still references the supplier (A10; pre-existing, fail-closed).**
`apps/api/src/modules/application/suppliers/supplier.service.ts:229` runs `deleteMany` over trashed suppliers. The new `Restrict` foreign key `item_suppliers_supplier_id_fkey` (BR14) raises P2003, which `cleanTrash` does not map, so `errorHandler` answers 500 with the generic message. The transaction rolls back and nothing is deleted, so the invariant holds. The behavior is the same today for `supplier_materials`; the new table extends it. `test/item/purchase/item-supplier.lifecycle.test.ts:115-124` asserts the 500 as the current behavior (AC26).
Proposed fix (supplier module, its own change): catch P2003 in `cleanTrash` and answer the skipped suppliers, as item Clean Trash does with `skipped` (`item/fg/fg.controller.ts` → `describeCleanTrash`). Not this branch; record it in the supplier module docs until then.

**F5 — the item create and edit routes have no body limit (S06, API4; pre-existing).**
`apps/api/src/modules/application/item/fg/fg.route.ts:86` (`POST /`) and `:87-93` (`PUT /:id`); `rm.route.ts:73-80`. The new bulk route does set 512 KiB (`fg.route.ts:53-58`). The item body is small (at most 5 supplier rows), but the route parses any JSON size until the 60 s timeout of `app.ts`.
Proposed fix: add `bodyLimit({ maxSize: 512 * 1024, onError: () => { throw new PayloadTooLargeError(...); } })` before `validate("json", ...)` on the two writes of both types, as the bulk routes do.

Section result: FAIL — five open (F1 high, F2 medium, F3–F5 low); none fixed in this launch.

## Coverage (owasp.md)

- Idempotency: n/a. No stock, money, or document post. The supplier rows are item master data; an edit carries the item `version` and a replay answers 409 `STALE_VERSION` (AC24, AB2). A repeated bulk set of the same boolean is a no-op.
- Race conditions: not found. The edit locks in the documented order (supplier `FOR KEY SHARE` order by id, then the item `FOR UPDATE`, then the rows: `item-supplier.shared.ts:180-188`, `item.shared.ts:307`). The version check runs under the item lock (`item.shared.ts:310`). The bulk locks the items `FOR UPDATE` in id order before the BR6 count (`item-plan-purchase.shared.ts:43-53`). The database holds the unique pair, the partial unique preferred row, and four CHECKs. Tests: AB2 (parallel edits), AB3 (held lock, edit against bulk off).
- N+1: not found. List = one `findMany` with the supplier include (at most 5 rows per item) plus one `count` (`item.shared.ts:188-197`). Detail = one query. The write path calls the inline supplier resolution at most once per row, bounded to 5 by the contract. The bulk = one lock query, one supplier count query, one `updateMany`. The report = `count()` then rows, batched by 1,000 for SELECTED. Hand review; ERP has no statement-count helper (T09).
- A01 Access control / API1 / API5 / API7: found F1. All 25 routes call `requirePerm` first (BSEC001). The new bulk route is `item:fg:write` with 401 and 403 tests (`test/item/fg/routes.test.ts:75-105`), and `PATCH /api/app/item/rm/plan-purchase` answers 404 plus 422 for the field on the RM bodies (`test/item/rm/routes.test.ts:275-300`). Master data is global (S09): no owner scope, cross-type id → 404 or the bulk refusal (AB4). No outbound URL.
- A02 Misconfiguration / API8: found F5 (pre-existing). No CORS, header, `.env`, or debug route change.
- A03 Supply chain: not found. No dependency added; `check:audit` unchanged.
- A04 Cryptography: n/a. No secret, token, password, or cookie code in the diff.
- A05 Injection: not found. Every raw query is a tagged template or `Prisma.sql` with bound parameters (`item-supplier.shared.ts:182-187, 232-243`, `item-plan-purchase.shared.ts:43-46`); no `$queryRawUnsafe`, no `Prisma.raw`. The list sort comes from `z.enum` and a code map (`item.shared.ts:169-175`). `contains` search is bound and the supplier name has a GIN trigram index (`schema.prisma:796`). S2 has no CSV or sheet output; the supplier name reaches no cell (AB5 stays with S2B).
- A06 Insecure design / API6: found F1 and F2. The abuse walk below covers every mutating endpoint. Inline supplier creation from a write key is bounded by the global rate limit (100 requests per 15 s in production, `app.ts:97-108`) and by 5 rows per request; the design accepts it, as the RM form does today (`rm-write.shared.ts:69-80`, README → Codebase findings). Formula-prefixed supplier names are stored as typed and reach no output in S2.
- A07 Authentication / API2: not found. The `/api/app` PASETO middleware is unchanged; the new route joins it and has the 401 test.
- A08 Data integrity: not found. `logActivity` runs in the controller of every mutation (create, edit, bulk). Supplier rows belong to the item record and have no own edit path on a posted document. Invariants sit in the database (unique pair, partial unique preferred, `unit_price >= 0`, `min_buy`, `lead_time`, `plan_purchase` FG-only). F4 is fail-closed handling, not an integrity gap.
- A09 Logging and alerting: not found. The new log text carries SKUs, one boolean, and supplier slug and price tuples (`item-log.shared.ts:20-60`): no secret, no raw user text (the supplier name is not logged). `requestLogger` keeps its `SENSITIVE_KEY` filter; no new secret field.
- A10 Exceptional conditions: found F2 (500 instead of 422) and F4 (pre-existing 500). Every other error is an `AppError` subclass; `errorHandler` sends no Prisma text, path, or stack.
- API3 Object properties: not found. Both bodies are `.strict()`; `plan_purchase` on an RM body is 422 and `sku` is refused on an edit; `type` comes from the path, `updated_by` from the token, `version` from the body and compared under the lock. The response is a mapped DTO; `suppliers[]` holds eight fixed columns and no credential, and `can_edit_suppliers` is computed server side.
- API4 Resource consumption: found F5. `take` max 100 with the list window, bulk ids max 500 and unique, at most 5 supplier rows, 512 KiB on the bulk route, report body 16 MiB, 60 s request timeout. Writes are bounded by the global rate limit.
- API9 Inventory: not found. No public, integration, or debug route added. The contract and the Postman collection are the ARC records task (S24).
- API10 Third-party APIs: n/a. No outbound call in the diff.

Section result: PASS except F1, F2, F5 above; every OWASP row is recorded.

## Checked, no issue

- Authorization: 25 routes (13 FG, 12 RM), every registration `requirePerm(...)` first; 401 for each family, 403 for the new bulk route and the setting field on the edit, 404 for the RM bulk path. Master data is global, so AB4 is a type check, not a scope check.
- BR8 read access: the list (`item.shared.ts:147-164`), the detail, the create and edit response (`mapReadableSuppliers`), and the report filter and search (`item-report.shared.ts:75-101`) drop the rows and the matches of an unreadable supplier kind. Tests: AC14, AC23, report supplier filter and search (`item-supplier.read.test.ts:131-297`).
- Data exposure: `include: { supplier: true }` loads the whole supplier row, but the DTO maps eight fields only (`item-supplier.shared.ts:34-45`); `phone`, `addresses`, `code`, and `is_fragrance` never leave the server. `deleted_at` and `updated_by` on the item are pre-existing slice 1 fields.
- SQL: no unsafe raw query; `Prisma.join` over validated guids; the `INSERT ... ON CONFLICT` binds every value and the DB CHECKs back the contract.
- Locks and jobs: the retention copy adds `plan_purchase` to the same statement (`item-retention.service.ts:34-47`); the item delete cascades the supplier rows; no new queue, payload, or lock.
- Test setup: `test/setup.ts:99-105` deletes `item_supplier` rows before the suppliers, so the reset survives the new Restrict FK.
- Body limits: the new bulk route caps the body at 512 KiB before `validate` (S06); the report routes keep 16 MiB.
- Legend: F1 was found by reading the code, not by a failing test (the scenario has no test yet). F2 and F3 were read from the contract and the migration. F4 is the behavior the lifecycle test asserts today.

Section result: PASS for the listed areas.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/item/{type}` | ok (strict body, `type` from path, `updated_by` from token) | ok (no effect row; a second create answers 409 `SKU_TAKEN`) | F1 (inline fragrance supplier accepted) | n/a (S09) | F2 (huge `min_buy`/`lead_time` → 500) | n/a | ok (supplier name stored as typed, no output in S2) |
| PUT `/item/{type}/:id` | ok (version required, checked under the lock, AC24) | ok (stale version → 409 `STALE_VERSION`) | F1 (same inline path) | AB4 ok (a wrong-type id answers 404) | F2 | n/a | ok |
| PATCH `/item/fg/plan-purchase` | ok (`ids` and one boolean, strict) | ok (setting a boolean twice is a no-op) | ok (403 tests, AC17) | AB4 ok (an RM id is refused as missing, 409) | ok (1–500 ids, unique) | n/a | n/a |
| GET list, detail, report/print | n/a | n/a | ok (BR8 filter on list, detail, report filter, and search) | ok (cross-type id → 404) | ok (`take` max 100, report cap 50,000) | n/a | ok (no purchase column in the S2 CSV) |

Section result: FAIL — question 3 fails on the inline path (F1) and question 5 fails for the two unbounded numerics (F2).

## Business rule to test map (L007)

BR1–BR15 have a route or contract test in `test/item/purchase/` and `test/item/fg|rm/routes.test.ts`. BR16 (export columns unchanged) has AC28 in `item-supplier.lifecycle.test.ts`. BR17 (other suites unchanged) is the AC29 run at T11 and at `branch-finish`. BR8 has an uncovered case: the inline fragrance supplier of F1.

Section result: one gap (BR8, inline path), recorded as F1.
