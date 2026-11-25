# Bound the page number of list queries (#443)

Branch: `bugfix/bound-list-page-offset` · Tier: Full (bugfix escalated: `@erp/shared` contract
used by both apps, backend and frontend tracks, cross-module; flow §2) · Team mode: solo ·
Issue: #443 · Related: #441, #433. Platform change: no module folder; the design goes to an ADR
in `docs/architecture/` and to this plan.

## Design

ADR: `docs/architecture/0013-list-offset-window.md` (approach A: window in each shared query schema, gate test, web page cap). Status `Proposed` until the start bundle.

## Discovery

### Problem and impact

- **Problem.** List query schemas bound `take` but not `page`. `GetPagination`
  (`apps/api/src/lib/utils/pagination.ts:1-9`) computes `skip = (page - 1) * take` with no upper
  bound. An authenticated user can send `?page=99999999&take=500` and make Postgres compute and
  skip that many rows.
- **Who has it.** Every deployment that runs the API. Any account with a list permission can
  send the request. The cost falls on the shared database.
- **Outcome.** A request above one shared offset bound gets a validation error before a query
  runs. Lists inside the bound behave as today.
- **Success signal.** Schema tests show the boundary values pass and fail as expected. A
  request above the bound returns 422 `VALIDATION_ERROR` and no SQL runs.
- **Non-goals.** No cursor or keyset pagination (#441). No exact-count or aggregate tuning
  (#441). No change to `take` limits. No change to export caps (S18). No change to response
  `meta` schemas.
- **Affected.** `packages/shared/src/lib/boundary.ts`, about 56 list query schemas in
  `packages/shared/src/**` (the integration API queries included, Q4), the API routes that
  derive from them, `apps/web/src/components/ui/table/data-table-pagination.tsx`, and the
  `getNextPageParam` of the infinite lists (Q3).

### Codebase findings

- `page` appears in 61 shared files (107 fields). 56 files hold query fields (`zQueryNumber`).
  The rest are response `meta` fields (`z.number().int().positive()`), which stay as they are.
  Query shapes differ: `.positive()`, `.min(1)`, `.default(1)`, `.default(1).optional()`.
- `take` has a `max` on the list queries: 44 schemas use `max(500)`, 29 use `max(100)`.
- `packages/shared/src/lib/boundary.ts:49-66` holds `zDate`, `zQueryNumber`, and `zQueryBool`.
  It has no pagination helper yet.
- The integration API already guards the offset per schema:
  `packages/shared/src/integration/forecast-group/forecast-group.schema.ts:28-31` uses
  `superRefine` with `(page - 1) * take > INT32_MAX` → "Halaman melebihi batas data". The same
  `INT32_MAX` page bound exists in `integration/catalog/fg`, `integration/outlet`, and
  `integration/warehouse`.
- **[Certain]** Zod 4.6.7 (probe in `packages/shared`, 2026-11-25): `.extend()` and
  `.safeExtend()` keep an object refinement. `.pick()`, `.omit()`, and `.partial()` throw
  "cannot be used on object schemas containing refinements". Callers of those methods on list
  query schemas:
  - API routes: `forecast/forecast.route.ts` (`QueryForecastSchema.pick`),
    `forecast/rm/rm-forecast.route.ts` (`QueryForecastRmSchema.pick`, `QueryRmPlanningSchema.pick`),
    `inventory/fg/fg.route.ts` (`QueryFGSchema.pick`), `suppliers/supplier.route.ts`
    (`QuerySupplierSchema.omit`), `suppliers/fragrance/fragrance.route.ts` (`QueryFragranceSchema.omit`).
  - Shared: `rbac/role`, `rbac/division`, `rbac/account` (`Query*Schema.partial()` in a response meta).
  - Web: `outlet/safety-stock/safety-stock-preferences.ts` (`.pick`), `purchase/po/po-list.schema.ts`
    (`.omit`), `forecast/discontinue/discontinue-search.schema.ts` and `prodev/detail-search.schema.ts` (`.extend`).
  - `.shape.<field>` reads (forecast, recipe, rm-forecast, supplier, issuance) still work.
- `GetPagination` has 59 callers. Several services compute the offset in raw SQL without it
  (`forecast/internal/forecast.read.shared.ts`, `forecast/rm/internal/rm-forecast.read.shared.ts`,
  `outlet/stock/stock.service.ts`, `inventory/issuance/{fg,rm}/issuance.service.ts`, and others).
  A guard only in `GetPagination` misses those paths. A guard in the shared query schema covers them.
- `validate()` (`apps/api/src/lib/validator.ts:7-19`) maps a Zod failure to `ValidationError`
  with status 422 and code `VALIDATION_ERROR`.
- Frontend infinite lists repeat one next-page rule
  (`lastPage.page * lastPage.take < lastPage.total`): `purchase/po/po.queries.ts:53-54`,
  `inventory/issuance/channel/channel.queries.ts:16-17`,
  `warehouse/stock-opname/stock-opname.queries.ts:38-39` (take 100, `maxPages` 10). Without a
  stop at the bound, "load more" asks for a page above it and gets 422.
- Frontend: `data-table-pagination.tsx:31` sets `totalPages = ceil(total / take)`. The
  "Halaman terakhir" button (`:120-122`) jumps to `totalPages` with no cap. A bound below the
  last page makes that button return 422. Lesson L129 records the same failure for `take`.
- `statement_timeout`: no setting in the repo (code, migrations, or `.env.example`). The
  development database (2026-11-25, read-only check) returns `0` (disabled) and no role-level
  `rolconfig`. The production value is unknown; the user owns the server (Rollout note only).
- Data volume (development database, 2026-11-25): the largest table is `fg_issuances` with
  10,376 live rows. Production volume is unknown.
- Practice: "The rows skipped by an OFFSET clause still have to be computed inside the server;
  therefore a large OFFSET might be inefficient." — PostgreSQL, LIMIT and OFFSET,
  <https://www.postgresql.org/docs/current/queries-limit.html> (read 2026-11-25).
- Practice: `statement_timeout` "A value of zero (the default) disables the timeout." —
  PostgreSQL, Client Connection Defaults,
  <https://www.postgresql.org/docs/current/runtime-config-client.html> (read 2026-11-25).
- Practice: Elasticsearch `index.max_result_window` is "The maximum value of `from + size`"
  and "Defaults to `10000`". The paging guide says "you cannot use `from` and `size` to page
  through more than 10,000 hits", because each shard loads the hits of all previous pages. —
  <https://www.elastic.co/docs/reference/elasticsearch/index-settings/index-modules>,
  <https://www.elastic.co/docs/reference/elasticsearch/rest-apis/paginate-search-results>
  (read 2026-11-25).
- Practice: OWASP API4:2023 asks for a server-side limit on the parameter that sets the number
  of records per page —
  <https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/>.
  It names page size, not page number; a bound on the list window is the same idea **[Likely]**.

### Weak points

1. **A cap removes access to rows beyond it.** With 10,000 and `take=20`, page 501 and later
   return 422. A user who wants an old row must filter or sort. Evidence: the "Halaman
   terakhir" button (`data-table-pagination.tsx:120`).
2. **One object refinement per schema breaks `.pick/.omit/.partial`.** The probe above shows the
   throw. The design must keep the base object unrefined, or bound `page` per field.
3. **The integration API has another reader.** A server-to-server client could walk every page.
   Resolved by Q4: DRP reads FG directly per transaction and keeps only a stale quantity, so it
   does not walk the full catalog (user, 2026-11-25).
4. **The DB timeout is the second line of defense, and it is off** on the development
   database. A schema bound alone does not stop other slow queries.

### Business rules

- **BR1** — A list query with `page` and `take` is rejected when its list window
  `page × take` exceeds `MAX_LIST_WINDOW = 10000`. The list window is the end row of the page:
  the offset `(page - 1) × take` plus the `take` rows the page reads. It equals Elasticsearch
  `from + size`. So page 1 counts its own rows: `page=1, take=500` uses 500 of the window. The rule applies to the application list
  queries and to the integration API queries. Source: Q1, Q2, Q4; issue #443; Elasticsearch
  `max_result_window`.
- **BR2** — Inside the bound, a list query keeps its current defaults, limits, and messages.
  Source: issue #443 AC2.
- **BR3** — The bound and its check live in one helper in `packages/shared/src/lib/boundary.ts`.
  Module schemas use the helper; no module declares its own bound. Source: issue #443 scope.
- **BR4** — A rejected request returns 422 `VALIDATION_ERROR`. The issue path is `page`. The
  message is "Halaman melebihi batas data". Source: `validator.ts:7-19`,
  `integration/forecast-group/forecast-group.schema.ts:29-30`.
- **BR5** — The list UI never requests a page above the bound. Paged lists cap the page count
  at `floor(MAX_LIST_WINDOW / take)` and show an info text when `total` exceeds the bound.
  Infinite lists stop "load more" at the bound. The stock opname item list has no exception:
  a user finds items above the bound by search or filter. Source: Q3, Q6; lesson L129.
- **BR7** — The info text is "Hanya 10.000 data pertama yang bisa dibuka. Persempit pencarian
  atau filter untuk melihat data lain." It shows as muted text in the pagination area, not as a
  toast or an Alert. The number comes from `MAX_LIST_WINDOW`. Source: Q7; `docs/DESIGN.md`
  message channel rules.
- **BR6** — The plan records the `statement_timeout` value of the development database (`0`,
  disabled) and a Rollout note for the server: set it per API role with
  `ALTER ROLE <api role> SET statement_timeout = '<value>'`. The branch changes no connection
  code. Source: Q5; PostgreSQL `statement_timeout` docs; the user owns the server deploy.

### Acceptance criteria

_The numbers below use `MAX_LIST_WINDOW = 10000` and the window `page × take` (Q1, Q2)._

- **AC0 (BR1)** — Given `take=500`, when `page=1`, then the query passes (window 500, offset 0).
- **AC1 (BR1)** — Given `take=20`, when `page=500`, then the query passes (window 10,000;
  offset 9,980, the page reads rows 9,981–10,000).
- **AC2 (BR1, negative)** — Given `take=20`, when `page=501`, then the query fails (window 10,020).
- **AC3 (BR1)** — Given `take=500`, when `page=20`, then it passes (10,000). When `page=21`,
  then it fails (10,500).
- **AC4 (BR1, negative)** — Given `take=100`, when `page=99999999`, then the query fails and no
  SQL runs.
- **AC5 (BR2)** — Given no `page` and no `take`, then the defaults apply as today (for example
  `page=1`, `take=20` on `QueryStockTransferSchema`).
- **AC6 (BR2, negative)** — Given `page=0`, then the current "Halaman minimal 1" error stays.
- **AC7 (BR3)** — Given a list query schema in `@erp/shared`, then its `page` uses the shared
  helper (a convention test lists every query schema with `page` and `take`).
- **AC8 (BR4)** — Given `GET /api/app/warehouse/transfer?page=501&take=20` with a valid token,
  then the response is 422, `code` is `VALIDATION_ERROR`, and `details[0].path` is `["page"]`.
- **AC9 (BR2)** — Given a route that derives its query with `.pick` or `.omit`, then the route
  still loads and still enforces the bound.
- **AC10 (BR1)** — Given an integration client with a valid key, when it sends
  `GET /api/integration/v1/forecast-groups?page=101&take=100`, then the response is 422 (window 10,100).
  When it sends `page=100&take=100`, then it gets 200.
- **AC11 (BR5)** — Given a paged list with `total=25000` and `take=20`, then the pagination
  shows 500 pages, "Halaman terakhir" goes to page 500, and the BR7 info text is visible.
- **AC12 (BR5, negative)** — Given a paged list with `total=180` and `take=20`, then the
  pagination shows 9 pages and no info text.
- **AC13 (BR5)** — Given an infinite list with `take=25` and `total=12000`, then "load more"
  stops after page 400 (10,000 rows) and requests no page 401.
- **AC14 (BR5)** — Given a stock opname session with 10,050 items and `take=100`, then
  the item list loads 100 pages (10,000 items) and requests no page 101.
- **AC15 (BR6)** — Given the plan, then its Rollout note states the development value `0` and
  the `ALTER ROLE` action for the server.

### Abuse cases

- **AB1** — An authenticated user loops `?page=<huge>&take=500` to hold DB CPU. Expected: 422
  before any SQL (AC4, AC8).
- **AB2** — A user sends `page=1e9` or `page=9007199254740993`. Expected: 422 (integer and
  window checks), never a number overflow in `skip`.
- **AB3** — A user sends a small `take` with a deep page to stay under the `take` limit
  (`take=1&page=10001`). Expected: 422 (the window, not `page` alone, is bounded).

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Issue #443; this section |
| C2 | Actors, permissions, scope | Clear | Any account with a list permission; no permission change |
| C3 | Scope and non-goals | Clear | Q4 (integration API in); non-goals above |
| C4 | Rules and examples | Clear | Q1, Q2; AC0–AC15 |
| C5 | Data, lifecycle, delete | N/A | No data change |
| C6 | States and transitions | N/A | No state |
| C7 | UX flow and list mode | Clear | Q3, Q6, Q7; BR5, BR7 |
| C8 | Edge, failure, abuse | Clear | AB1–AB3 |
| C9 | Integrations and jobs | Clear | Q4: DRP reads FG per transaction, no full walk |
| C10 | Non-functional | Clear | Q1, Q5; BR1, BR6 |
| C11 | Impact on modules and contract | Clear | Codebase findings (56 query files, `.pick/.omit/.partial` callers) |
| C12 | Terminology | Clear | "list window" = end row = `page × take` = offset + `take`, defined in BR1 |
| C13 | Completion signal | Clear | AC0–AC10 as schema, route, and convention tests; AC11–AC14 as web logic and UI tests; AC15 as a plan check |

### Clarifications

### Session 2026-11-25

- Q1 — Offset window bound value? → 10,000 rows (recommended default; Elasticsearch `max_result_window`).
- Q2 — Bound `page × take` or `page` alone? → `page × take`.
- Q3 — Pagination UI above the bound? → Cap the page count and show an info text.
- Q4 — Integration API in scope? → Yes, the same bound. DRP reads FG directly per transaction
  and keeps only a stale quantity; it does not walk the full list.
- Q5 — `statement_timeout` action? → Record the development value and write a Rollout note
  (`ALTER ROLE ... SET statement_timeout`). No code change.
- Q6 — Exempt the stock opname item list? → No exception. Search or filter finds items above the bound.
- Q7 — Info text? → "Hanya 10.000 data pertama yang bisa dibuka. Persempit pencarian atau
  filter untuk melihat data lain."

### Ready

Ready: 2026-11-25, user (solo). Next: ARC (no screen layout change; `feature-design` writes the
ADR and the design delta).

SA hand-off (solo, self-review): every BR has an AC; AB1–AB3 cover the misuse paths; no open
question. For ARC: keep `.pick/.omit/.partial` callers working (Codebase findings, Zod 4.6.7 probe);
place the frontend page cap next to the shared constant so both apps read one value.
