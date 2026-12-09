# Backend security evidence — Stock module refactor, track be (T9, T13–T21)

Skill: backend-security-review (Standard tier gate, track `be`, branch `bugfix/sop-gate-gaps-be`)
Scope: apps/api (diff `8592d633d..HEAD` and T9 `2002ef9d8`): `src/modules/application/warehouse/` (`stock/` after the move from `item-stock/`, the tab route, `warehouse.route.ts`, `warehouse.service.ts`, stock opname count and plan), `inventory/` (`shared/` folder gone, `fg/`, `rm/`, `inventory-pair.service.ts`, issuance, import workers), `item/` (`shared/` folder gone, item services, import, retention worker), `purchase/`, `qc/`, `forecast/internal/sign-off/`, `suppliers/`, `master/unit`, `master/exchange-rate`, `outlet/`, `production/recipe/import`, `src/lib/` (`exchange-rate.ts`, `purchase-coverage/`, `recipe-import-marker.ts`, `get-or-create.ts`, `supplier-code.ts`, `validator.ts`), `src/queues/supplier-sheet.queue.ts`, `src/worker.ts`, and their tests.
Findings: 3 (F1, F2, F3), all 🟡, none 🔴. F1 and F2 fixed with route tests; F3 accepted as a Rollout note. Details below.
Remediation: F1 fixed in commit `f08536082`: `AB1: the tab key warehouse:stock:read does not open the item stock routes` (six cases, `stock.routes.test.ts`; RED proven by breaking the key of `GET /fg` to `warehouse:stock:read`, then restored). F2 fixed in the same commit: `AB2: the bare /warehouse/stock paths` (five cases, `warehouse.old-item-stock-paths.test.ts`). F3: accepted risk, Rollout note (no code).
Re-review: at HEAD `34a9c6fb6` (CODE review r1 fixes: `b9d93dfb1` item forecast access takes the request user; `34a9c6fb6` separate summary sort maps; new arch case L4 `*.service.ts must not import hono`): `src/test/{item,inventory}` 2095 pass, 0 fail; `src/test/warehouse/stock/` 1157 pass, 0 fail; `bun run --cwd apps/api gate` exit 0 (0 conventions errors, 119 arch pass, `tsc` clean). Earlier at `f08536082`: `src/test/warehouse/` 2331 pass; at `3a922c1a5`: `src/test/{forecast,master,suppliers,outlet}` 2645 pass and `src/test/{purchase,qc,lib,production,integration}` 3190 pass, 0 fail. The orchestrator runs `bun run check:security` in O7.
Status: PASS

Section result: the review found no 🔴 finding. F1 and F2 are fixed, F3 is accepted as a Rollout note (flow §7 dispositions below).

## Security Review — stock module refactor (be)

Routes reviewed: 475 route registrations in the touched modules (`warehouse/stock` 68, `item` 64, `inventory` 93, `purchase` 62, `qc` 38, `forecast` 100, `suppliers` 38, `master/unit` 6, `master/exchange-rate` 2, `outlet` 15) plus `warehouse.route.ts`. A script read each registration (`/tmp/stock-refactor-be/routes.ts`) and looked for `requirePerm`, `requireAnyPerm`, or `requireSystem` in the middleware chain. Three registrations have none: `GET /` of `item/category`, `master/unit`, and `master/exchange-rate`. All three are on the `GLOBAL_LOOKUP_READ_ROUTES` allowlist of S01 (`scripts/check-security-quality.ts:30`), so they are the S01 exception. No route, permission key, request schema, or response shape changed in the diff except the path move below.

What changed on the wire surface:

- The item stock module moved from `/api/app/warehouse/item-stock/*` to `/api/app/warehouse/stock/*`. Each route keeps its own `requirePerm` key (`warehouse:item-stock:fg:read` and the other `itemStock*` keys).
- The tab route moved from `GET /:slug/item-stock` to `GET /:slug/stock`. It keeps the old key `warehouse:stock:read` (BR30) and the Warehouse scope.
- The legacy `GET /warehouse/:slug/stock` of the old tab (T9) is removed. `/:slug/stock` now serves the item stock tab.
- `RESERVED_WAREHOUSE_SLUGS` gained `stock`.
- Controllers of `item/` call `supplierAccess(requestUser(c))`; `supplierAccess` takes the request user and fails closed when there is none (A04, BR15).

### 🔴 Must fix

None.

### 🟡 Should fix

1. **`src/test/warehouse/stock/stock.routes.test.ts:70-80` — no test for a token that holds only the tab key (S01, T11, AB1).**
   Risk: a later change of a permission key could let `warehouse:stock:read` open the item stock screens. The code is correct now: `stock-list.route.ts` requires `itemStockFgRead` and `itemStockRmRead`, which differ from `stockRead`. The 403 cases use `warehouse:read` and the key of the other item type, not the tab key.
   Fix: add the key `warehouse:stock:read` as a third 403 case for every route of the loop in `stock.routes.test.ts` (list, summary, locations, card, reports, adjust). Rename the tab key constant in the test so a key rename fails loudly.
   Disposition: accepted and fixed in `f08536082`. Six cases (list, summary, locations of FG and RM) answer 403 for a token with only `warehouse:stock:read`. The tab route answers 200 with that key in `tab.routes.test.ts` (existing). RED: with the key of `GET /fg` swapped to `stockRead`, the new FG case failed; the route was restored.

2. **`src/test/warehouse/` — no test for `GET /warehouse/stock` and `GET /warehouse/stock/unknown` (S01, S05, T11, AB2).**
   Risk: after the removal of the legacy tab route and the new static mount, a request on these paths falls through to `GET /:slug`. The code gives 403 without `warehouse:read` and 404 for the reserved slug, because the Warehouse service never holds a `stock` row. No test records this.
   Fix: add two cases to `warehouse.old-item-stock-paths.test.ts`: a superadmin token gets 404 on both paths, and a token with `warehouse:stock:read` only gets 403 on `GET /warehouse/stock` and never 200.
   Disposition: accepted and fixed in `f08536082`. Both paths answer 401 without a token and 404 with no data for a superadmin; `GET /warehouse/stock` answers 403 for the tab key only. The code already held, so no RED run exists for these cases.

3. **Production data — a Warehouse row with the slug `stock` or `item-stock` shadows its own detail route (S05, AB3, BR37).**
   Risk: the new static mount `/warehouse/stock` wins over `/:slug`, so an existing row with that slug becomes unreachable by slug, and `GET /:slug/stock` for it would answer 404. The reserved list only blocks new rows (`warehouse.slug.test.ts`, AC25).
   Fix: no code. Add the check to the Rollout note on the production clone: `SELECT slug FROM warehouses WHERE slug IN ('stock','item-stock')` returns no row. The development database has none (BR37).
   Disposition: accepted risk, Rollout note. The plan's `## Rollout` holds the production-clone check; the user owns deploys. No code change.

### Coverage (owasp.md)

- Idempotency: not found — checked every stock, money, and document POST that moved. The outlet return, disposal, and condition attachment helpers keep their `hashNamespace` strings (`item-stock-reject-attachment`, `item-stock-disposal-attachment`, `item-stock-outlet-return-attachment`; same strings at `8592d633d` and `HEAD`). The item stock import chunk keeps `hashRequest(["item-stock-import", …])` and its UUIDv5 key. The unique constraint, scope, and `request_hash` handling files moved with 97–100% content equality. The `idempotency_key` replay tests move with the code and pass.
- Race conditions: not found — checked the sign-off unit locks. `lockUnits` keeps its ascending key order and its SHARED and EXCLUSIVE modes (D14). `assertUnitStage` still runs after the unit and row locks. The batch stage reader `computeUnitStages` reads inside the caller's transaction. `getOrCreateUnits` and `getOrCreateRMCategories` use `createMany` with `skipDuplicates` on a unique `slug` (`schema.prisma:444`, `:1013`), so two parallel writers of one slug do not fail. The RM slug probe keeps its bounded `while` loop (AC53, QD1).
- N+1: found and fixed in the diff — the D09 batches: `computeUnitStages` (one content read per scope, one read of the active rows), `getOrCreateUnits`/`getOrCreateRMCategories`, `assignSupplierCodes` (one read for all prefixes), `refreshIncomingStatuses` (one `updateMany` per status group), `purgeAttachmentBatch` (one guarded `updateMany`). No `await` in a loop over rows was added. A hand review found no new N+1 (T09: ERP has no statement-count helper). The `for … of groups` loop in `refreshIncomingStatuses` runs over status groups, a bounded set of at most four values, not over rows.
- A01 Access control / API1 / API5 / API7: not found, (F1, F2 fixed) — 475 route registrations read; only the three S01 lookup exceptions have no key. AB1, AB4, AB5, AB7 hold in code and tests (see the walk). No outbound fetch of a user URL was added (S21).
- A02 Misconfiguration / API8: not found — body limits stay: `rmWriteBodyLimit` (512 KB), `adjustBodyLimit` (16 KB), `reportBodyLimit` (16 MiB) before `validate`. No CORS, header, or env change. No debug route.
- A03 Supply chain: n/a — no dependency change in the diff.
- A04 Cryptography: n/a — no token, password, or key code touched. `lib/validator.ts` only splits `hasPerm` into `userHasPerm(user, perm)` and a wrapper with the same logic.
- A05 Injection: not found — no `$queryRawUnsafe`. Moved raw SQL stays tagged-template or `Prisma.sql`. `orderBy` columns of warehouse, unit, outlet, supplier, and fragrance now come from a `Record<…Enum, column>` map keyed by the shared enum (D05). `likeContains` in `lib/sql-like.ts` escapes the search term.
- A06 Insecure design / API6: not found — the abuse-case walk below covers AB1–AB9 and AB11. AB10 is a frontend case and is out of scope for this track. The server still computes prices, status, and actors (S10); no request schema gained a field.
- A07 Authentication / API2: n/a — no auth code touched. `supplierAccess` fails closed without a user.
- A08 Data integrity: not found — activity-log calls stay in the moved controllers (R002 passes in the gate). Posted records keep their immutability paths; the moved files carry no new update or delete path. Gap (existing, J02): no outbox, so a job enqueued after a commit can be lost; no change here.
- A09 Logging and alerting: not found — no secret added to a log. Existing alerting gap unchanged.
- A10 Exceptional conditions: not found — `AppError` subclasses stay in the moved code. `computeUnitStages` casts `contents.get(key) as UnitContent`; the map holds every distinct key by construction, so no throw path is added (🟢 note, no finding).
- API3 Object properties: n/a — no response field added or removed. The `item/` controllers still pass the supplier access flags into the mapper, so supplier rows stay gated by `supplier:read` and `supplier:fragrance:read` (BR8).
- API4 Resource consumption: not found — list `take` maxima, `withListWindow`, and the rate limits (`warehouse-item-stock-read` 60/min, `-write` 30/min, `-report` 30/min, `-tab` 60/min) moved unchanged. The new `OR` reads of `computeUnitStages` and `assignSupplierCodes` are bounded by the page size or the import chunk size.
- API9 Inventory: not found — no new public or integration route. The integration purchase-order service only changes an import path to `lib/purchase-coverage`. The old `/warehouse/item-stock/*` paths answer 404 with no alias (`warehouse.old-item-stock-paths.test.ts`).
- API10 Third-party APIs: n/a — the BI exchange-rate fetch moved to `lib/exchange-rate.ts` with the DTO mapper only (`getLatest`, `mapExchangeRateToDTO`); the fetch, parse, and size cap code did not change.

### ✅ Checked, no issue

- Authorization: 472 routes gated; 3 global lookup lists (S01 exception, on the allowlist). Moved route tests keep 401 and 403 cases. `GET /:slug/stock` keeps `requirePerm(warehouse:stock:read)` and the Warehouse scope (AB4 test in `tab.routes.test.ts:66`).
- SQL and N+1: no unsafe raw SQL; dynamic sort from enum maps; D09 batches listed above.
- Input: `validate("json" | "query" | "param")` stays before each handler; no `z.coerce` added.
- Jobs: queue names, job names, and worker registration in `worker.ts` changed only by import path (`config/queue.ts` has no diff). The supplier sheet queue moved to `src/queues/supplier-sheet.queue.ts` with the same queue and job names and its own payload types.
- Fraud and integrity: the recipe import markers moved to `lib/recipe-import-marker.ts` with the same 7-day retention (`MARKER_RETENTION_DAYS = 7`) and the same `created_at < cutoff` delete (AB11). The retention worker imports the new path.
- Tests: affected suites ran serial on the test slot (see Re-review).

### Abuse-case walk

Abuse cases of the plan (`docs/plans/2026-12-08-stock-module-refactor.md`):

| Case | Result | Evidence |
|---|---|---|
| AB1 Access widening by key move | Holds; test added (F1) | `stock-list.route.ts` uses `itemStockFgRead` and `itemStockRmRead`; `stock.routes.test.ts` covers `warehouse:read`, the other type key, and (AB1 describe, `f08536082`) the tab key `warehouse:stock:read` |
| AB2 Route without `requirePerm` after a removal | Holds; test added (F2) | 472 of 475 registrations have a key; the other 3 are allowlisted lookups; `GET /warehouse/stock` falls to `/:slug` (key, then 404 for the reserved slug) |
| AB3 Slug shadowing | Holds for new rows; accepted Rollout note (F3) | `RESERVED_WAREHOUSE_SLUGS` has `stock`; `warehouse.slug.test.ts` AC25 |
| AB4 Scope bypass through the tab path | Holds | `tab.routes.test.ts:66` (`AB4 and AC25`) answers 404 for another Warehouse |
| AB5 Old path as a bypass | Holds | `warehouse.old-item-stock-paths.test.ts` AC3 and BR2: 404 on `/warehouse/item-stock/fg` and the old outlet prefix; no alias in `warehouse.route.ts` |
| AB6 Queue and idempotency break | Holds | `config/queue.ts` no diff; job name `item-stock-import` and the three attachment hash namespaces unchanged |
| AB7 Token on a removed endpoint | Holds | `warehouse.old-item-stock-paths.test.ts` AC7: `GET /:slug/item-stock` answers 404 on an existing Warehouse |
| AB8 Sign-off check lost in the move | Holds | `lockUnits` order and `assertUnitStage` placement unchanged; `computeUnitStage` keeps its signature as the batch reader with one unit; the sign-off suites in `src/test/forecast` ran green |
| AB9 Batching changes partial-failure result | Holds | the batch helpers keep the per-row error reporting and the first-name-wins rule for equal slugs; worker and bulk tests ran green |
| AB10 Route guard lost in a route split | n/a | frontend track |
| AB11 Duplicate enqueue or lost purge | Holds | builder keeps `enqueueSupplierSheetSync` (path change only); retention purge keeps the 7-day cutoff and its delete filter |

Per mutating endpoint (the moved ones are byte-equal or import-only changes; none adds a body field):

| Endpoint group | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `POST /warehouse/stock/{fg,rm}/adjust` | ok (S10) | ok (S11, key) | ok (own key; tab key test F1) | n/a | ok (schema range) | ok (reversal only) | n/a |
| Condition, disposal, outlet return (`/warehouse/stock/**`) | ok | ok (hash namespace kept) | ok | ok (Warehouse scope) | ok | ok | ok (attachment helper unchanged) |
| Item stock import and outlet sales import | ok | ok (import id, UUIDv5 key) | ok | ok (owner of the import) | ok | ok | ok (CSV sanitizers moved unchanged) |
| `item/`, `inventory/` writes | ok | n/a (no ledger post) | ok | ok | ok | n/a | ok (import validators unchanged) |
| Forecast sign-off, work order, PO allocation | ok | ok (locks kept) | ok (approver keys) | ok | ok | ok | n/a |
