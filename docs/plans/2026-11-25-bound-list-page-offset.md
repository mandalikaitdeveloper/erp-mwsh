# Bound the page number of list queries (#443)

Branch: `bugfix/bound-list-page-offset` · Tier: Full (bugfix escalated: `@erp/shared` contract
used by both apps, backend and frontend tracks, cross-module; flow §2) · Team mode: solo ·
Issue: #443 · Related: #441, #433. Platform change: no module folder; the design goes to an ADR
in `docs/architecture/` and to this plan.

## Design

ADR: `docs/architecture/0013-list-offset-window.md` (approach A: window in each shared query schema, gate test, web page cap). Approved with the plan in the start bundle (2026-11-25); T16 sets it `Accepted`.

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

## Change brief

Every list query rejects a page whose end row `page × take` is above 10,000, with 422
`VALIDATION_ERROR` on `page` (BR1, BR4). One helper in `packages/shared/src/lib/boundary.ts` owns
the bound; a gate test checks that every exported `Query*` schema with `page` uses it (BR3). The
integration API queries use the same bound (Q4); their OpenAPI text changes. The web caps the page
count, shows the BR7 info text, and stops infinite lists at the bound (BR5, BR7). Schemas that a
caller derives with `.pick`, `.omit`, or `.partial` get an unrefined `Query<Name>FieldsSchema`
(Zod 4.6.7 throws on a refined object). Design and diagrams-free rationale:
`docs/architecture/0013-list-offset-window.md`. Non-goals: cursors, exact counts, `take` limits,
export caps (#441, S18). No Prisma change: no model or migration is touched (flow §6.2 step 1).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one holder in every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-25); SA hand-off note in `### Ready` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T16–T17 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: ADR `Accepted`, rule docs, integration API doc | BE, FE (Mikael Aditya N); after T16: QA |
| BE | Mikael Aditya N | T7–T10 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into `bugfix/bound-list-page-offset` | ARC for records |
| FE | Mikael Aditya N | T11–T15 | `fe` tasks in the ledger, affected tests and web gate green, security evidence, track merged | ARC for records |
| QA | Mikael Aditya N | T18–T21 | CODE branch review `APPROVED`, QA report PASS, sign-off (the user signs black box in the end stop) | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → `## Discovery` | `feature-discovery` | – | Ready stop recorded 2026-11-25 (commit `295715588`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` copied from the `### Ready` hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in `### Ready`, next ARC. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/lib/boundary.ts`, `packages/shared/src/lib/boundary.test.ts`; additive `Query<Name>FieldsSchema` exports (same object as today, no check yet) in `packages/shared/src/forecast/forecast.schema.ts`, `forecast/rm/rm-forecast.schema.ts`, `inventory/fg/fg.schema.ts`, `suppliers/supplier.schema.ts`, `rbac/role/role.schema.ts`, `rbac/division/division.schema.ts`, `rbac/account/account.schema.ts`, `purchase/po/po.schema.ts`, `outlet/safety-stock/safety-stock.schema.ts` (see N1) | `backend-dev-flow`, `backend-endpoint`, `backend-testing` | H01, H06, H07, D10, S22 | One contract-lock commit (L111). `cd packages/shared && bun test src/lib/boundary.test.ts` (fails first: AC0–AC3 window math, `maxListPage`, `listPageCount`, `isListWindowCapped`, `nextListPage` incl. AC13 and AC14 numbers; AB2: `withListWindow` rejects `page=9007199254740993` and `page=1e300` with `take=1`, see N4); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every BR and AC maps to a Verification | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in `Execution Context`; next BE and FE. ARC stops until T10 and T15 | T4, T5 |
| T7 | be | BE | shared contract | every exported `Query*` schema with `page` under `packages/shared/src/**` (application and `integration/**`; the gate test lists them), `packages/shared/src/lib/list-window.gate.test.ts`, the derived `.partial()` in `rbac/{role,division,account}/*.schema.ts`, the integration schema tests `packages/shared/src/integration/{forecast-group,catalog/fg,outlet,warehouse}/*.schema.test.ts` (see N2) | `backend-endpoint`, `backend-testing` | H01, H06, D10, S22, G01 | `cd packages/shared && bun test src/lib/list-window.gate.test.ts` (fails first: names every unwrapped schema); then `cd packages/shared && bun test` (AC0–AC7, AB3, integration bound 10,000; AB2 per query schema family: `page=1e9` fails the `zQueryNumber` format, `page=9007199254740993` and a 400-digit `page` fail the window or `.finite()`, all with 422-shaped issues on `page`, see N4); `bun run --cwd packages/shared gate` | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/forecast/forecast.route.ts`, `forecast/rm/rm-forecast.route.ts`, `inventory/fg/fg.route.ts`, `suppliers/supplier.route.ts`, `suppliers/fragrance/fragrance.{route,schema}.ts` (derive from the fields schemas), `apps/api/src/lib/integration-openapi.ts` (page text, maximum, 422 text), `docs/integration/openapi.v1.json` (regenerated with `bun run --cwd apps/api integration:openapi`, L193), tests: `apps/api/src/test/warehouse/transfer/transfer.routes.test.ts` (AC8), `apps/api/src/test/integration/{forecast-group,catalog-fg-page,outlet,warehouse}.routes.test.ts` and `openapi.test.ts` (AC10, new bound), `apps/api/src/test/suppliers/{supplier,fragrance}.routes.test.ts` and `apps/api/src/test/forecast/forecast.routes.test.ts` (AC9) | `backend-endpoint`, `backend-testing` | H03, H05, H06, S20, S22 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.routes.test.ts src/test/integration src/test/suppliers src/test/forecast/forecast.routes.test.ts` (AC8 and AC10 fail first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web test:logic src/test/integration-client` (read only, L193) | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; `docs/reviews/2026-11-25-bound-list-page-offset-be-security.md`; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track `bugfix/bound-list-page-offset-be` merged (O7); next ARC for records. BE stops | T9 |
| T11 | fe | FE | schema | `apps/web/src/features/purchase/po/po-list.schema.ts`, `apps/web/src/features/outlet/safety-stock/safety-stock-preferences.ts` (derive from the fields schemas), their tests under `apps/web/src/test/purchase/po/` and `apps/web/src/test/outlet/` | `frontend-api-client`, `frontend-testing` | FT02, FD01, FD04 | `bun run --cwd apps/web test:logic src/test/purchase/po src/test/outlet` green; a new test parses `PurchaseOrderListSearchSchema` and the safety-stock preferences after `withListWindow` wraps their base; test-after rule: point the file back at `QueryPurchaseOrderSchema.omit` with a wrapped base, see it throw, restore (see N3); `bun run --cwd apps/web typecheck` | T6 |
| T12 | fe | FE | ui | `apps/web/src/components/ui/table/data-table-pagination.tsx`, `apps/web/src/components/ui/table/data.tsx` (page count from `listPageCount`; BR7 text when `isListWindowCapped`), `apps/web/src/test/components/table/data-table-pagination.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU01, FU02, FT05, FD08, DS-N01 | `bun run --cwd apps/web test:ui src/test/components/table/data-table-pagination.test.tsx` (AC11 and AC12 fail first); `visual: any paged list with total above 10,000` | T6 |
| T13 | fe | FE | api-client | `apps/web/src/features/purchase/po/po.queries.ts`, `apps/web/src/features/inventory/issuance/channel/channel.queries.ts`, `apps/web/src/features/warehouse/stock-opname/stock-opname.queries.ts` (`getNextPageParam` → `nextListPage`), tests `apps/web/src/test/purchase/po/po.queries.test.ts`, `apps/web/src/test/inventory/issuance/channel/`, `apps/web/src/test/warehouse/stock-opname/` | `frontend-api-client`, `frontend-testing` | FA06, FT02, FD05 | `bun run --cwd apps/web test:logic src/test/purchase/po src/test/inventory/issuance/channel src/test/warehouse/stock-opname` (AC13 and AC14 fail first); `bun run check:parity` | T6 |
| T14 | fe | FE | self-review | – | `frontend-security-review` | – | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` green; `docs/reviews/2026-11-25-bound-list-page-offset-fe-security.md`; ledger row `self-review FE` | T11, T12, T13 |
| T15 | fe | FE | hand-off | – | none (hand-off) | – | Track `bugfix/bound-list-page-offset-fe` merged (O7); next ARC. FE stops | T14 |
| T16 | docs | ARC | docs | `docs/architecture/0013-list-offset-window.md` and its `README.md` row (`Accepted`), `.agents/skills/backend-dev-flow/references/rules.md` (D10 row), `.agents/skills/backend-dev-flow/references/rules/data.md` (D10), `.agents/skills/backend-dev-flow/references/rules/owasp.md` (API4), `.agents/skills/backend-endpoint/SKILL.md`, `.agents/skills/frontend-ui/references/data-table.md` (infinite mode `nextListPage`, page cap), `docs/integration/README.md` (the 422 window rule; `docs/modules/integration/api.md` does not exist, the integration README owns the API text) (lines 146, 337, 377, 419: the `page` text) | `module-documentation` | – | links resolve; D10 names `withListWindow` and the gate test; Postman unchanged (no endpoint added or removed); committed before the CODE branch review | T10, T15 |
| T17 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T16 |
| T18 | qa | QA | black box | `docs/qa/2026-11-25-bound-list-page-offset.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC0–AC15 with boundary and negative cases; every row PASS | T17 |
| T19 | qa | QA | white box | `docs/qa/2026-11-25-bound-list-page-offset.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR7 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T17 |
| T20 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status | T18, T19 |
| T21 | qa | QA | hand-off | `docs/qa/2026-11-25-bound-list-page-offset.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T20 |

T4 is the contract lock (L111). It adds the helpers and the fields schemas only, so no caller
changes behavior yet. T7 attaches the check. No Prisma model changes; the inspected models are
none (the change is query validation only).

Notes:
- N1: `Query<Name>FieldsSchema` is the plain object; in T4 `Query<Name>Schema` stays the same
  object, so T4 changes no behavior. Callers with a fields schema: `QueryForecastSchema` (4
  `.pick` in `forecast.route.ts`), `QueryForecastRmSchema` (3 `.pick`), `QueryFGSchema` (1
  `.pick`), `QuerySupplierSchema` (`.omit` in `supplier.route.ts` and `fragrance.route.ts` through
  the alias in `fragrance.schema.ts`), the three RBAC response metas (`.partial()`),
  `QueryPurchaseOrderSchema` (web `.omit`), `QueryOutletSafetyStockEchoSchema` (web `.pick`).
  `QueryRmPlanningSchema` has no `page` and is out of scope.
- N2: T7 passes `{ defaultTake: 25 }` for `QueryForecastSchema` and `QueryForecastRmSchema`
  (the service applies `take ?? 25`), and `{ defaultTake: 20 }` for `QueryRmNoteHistorySchema`
  (`note.service.ts:85` applies `take ?? 20`; corrected in T7, 2026-11-25). It replaces the integration
  `superRefine` that checks `(page - 1) × take > INT32_MAX` with the helper; the integration
  `page` keeps `.max(INT32_MAX)` as a type guard. Existing integration tests that accept
  `page=2147483647&take=1` change to the new bound (Q4).
- N3: T7 makes `QueryPurchaseOrderSchema.omit` throw at import. The `be` worktree does not run
  web tests; the web callers switch in T11 from the contract SHA. O7 merges both tracks before
  the baseline verify.

- N4: AB2 behavior (verified 2026-11-25 on `boundary.ts:53-61`): `zQueryNumber` rejects
  exponent text (`1e9`) by its regex and `Infinity` by `.finite()`. A digit string above
  `Number.MAX_SAFE_INTEGER` rounds to a large integer, and the window check rejects it because
  `page × take > 10,000`. The helper does not need its own safe-integer check; the tests prove
  the three paths.

## Rollout note

- `statement_timeout` (BR6, AC15): the development database returns `0` (disabled) and no role
  `rolconfig` (read 2026-11-25). For each server, the owner runs
  `ALTER ROLE <api role> SET statement_timeout = '<value>'` and reconnects the API pool. The value
  is the owner's choice; it must exceed the slowest report query. This branch changes no
  connection code.
- Integration clients: `page × take` above 10,000 now returns 422 (was `(page - 1) × take` above
  2,147,483,647). DRP reads FG per transaction and does not walk the full list (Q4).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | main executor | `bugfix/bound-list-page-offset` (this worktree) | the T4 files | `apps/` |
| be | `claude:sonnet` worker | `bugfix/bound-list-page-offset-be` (worktree `../bound-list-page-offset-be`) | `packages/shared/src/**` (after the contract SHA, solo), the T8 files under `apps/api/`, `docs/reviews/2026-11-25-bound-list-page-offset-be-security.md` | `apps/web/`, `docs/plans/`, `.agents/` |
| fe | fe executor | `bugfix/bound-list-page-offset-fe` | the T11–T13 files under `apps/web/`, `docs/reviews/2026-11-25-bound-list-page-offset-fe-security.md` | `apps/api/`, `packages/`, `docs/plans/`, `.agents/` |
| docs | plan owner (orchestrator) | `bugfix/bound-list-page-offset`, after the tracks merge | the T16 files, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (orchestrator session, solo) | `bugfix/bound-list-page-offset`, after T17 | `docs/qa/2026-11-25-bound-list-page-offset.md`, its review records, the plan's ledger | `apps/`, `packages/`, `.agents/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-25)
- Transport: `orca`
- Orchestrator: this session (`claude:claude-opus-5-5`)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract): `claude:claude-opus-5-5` (this session; user, 2026-11-25)
- Parallel executors: `be = claude:sonnet` (Orca worker; user, 2026-11-25 during T4: "Shared ini executor gunakan sonnet"; the whole `be` track, T7–T8, keeps one executor); `fe = claude:sonnet` (Orca worker; user, 2026-11-25 at O3, after `roster.md:96-99` showed Haiku is only for presentation-only UI; the earlier `claude:haiku` choice is replaced)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`; the orchestrator also reads every fe test file before it accepts a report
- Review cap: 3 rounds per stage
- Finish: push + draft PR + CI check
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: `docs/qa/2026-11-25-bound-list-page-offset.md` (AC0–AC15 from `## Discovery`)
- Contract SHA: `83f7e0c60`
- Fork SHA (track worktrees start here): `83f7e0c60`
- Base commit: `d2ac2014e` (baseline: shared gate 1918 pass, api and web typecheck green)
- Environment per track: `contract` (this worktree): no database task. `be` (worktree `../bound-list-page-offset-be`, owner: the `be` worker until it settles): dev `flamboyan_blpo` (`.env`, `REDIS_DB=7` on 6379), test `flamboyan_blpo_test` (`.env.test`, `REDIS_DB=8` on 6379; `bun run test` uses the test Redis 6380, index per worker), both migrated 2026-11-25. `fe` (worktree `../bound-list-page-offset-fe`): Vitest only, no database, no Redis

## GitHub

- Milestone: #32 (`bound-list-page-offset`)
- Issues: contract #445, be #446, fe #447, docs #448, qa #449 (parent #443)
- Branch cleanup: `PENDING` (asked at `branch-finish` step 6)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `295715588` | Definition of Ready checklist | 0 | Every BR has an AC; AB1–AB3; no open question (`### Ready`) |
| DESIGN review r1 | – | codex:gpt-6-luna high | `1c53804bb` | Orca worker `ctx_0e33f0f13677` | 0 | REVISE, F1 medium accepted (`docs/reviews/2026-11-25-bound-list-page-offset-design-r1.md`) |
| DESIGN review r2 | – | codex:gpt-6-luna high | `97bfe0dfd` | Orca worker `ctx_604ad1236c97` | 0 | APPROVED (`docs/reviews/2026-11-25-bound-list-page-offset-design-r2.md`) |
| PLAN review r1 | – | codex:gpt-6-luna high | `f0fe2f893` | Orca worker `ctx_8b1f1f83ec6a` | 0 | REVISE, F1 medium accepted: explicit AB2 tests in T4 and T7, N4 (`docs/reviews/2026-11-25-bound-list-page-offset-plan-r1.md`) |
| PLAN review r2 | – | codex:gpt-6-luna high | `bef1e1f24` | Orca worker `ctx_fe4367d74c63` | 0 | APPROVED (`docs/reviews/2026-11-25-bound-list-page-offset-plan-r2.md`) |
| self-review ARC | – | claude:claude-opus-5-5 | `bdd1e3cf7` | `feature-plan` checklist | 0 | Owner, skill, rules, Verification on every task; groups SA → ARC → BE/FE → ARC → QA end with self-review and hand-off; AC0–AC15 and BR1–BR7 map to T4, T7, T8, T12, T13, Rollout note; no path in two tracks; fe starts after T6 |
| readiness smoke | – | claude:sonnet (Claude 2.1.325, Orca 1.4.271) | `0b16a390a` → `a4eb12124` (throwaway branch, removed) | probe spec, Orca worker `ctx_0761a04621eb` | 0 | pass: file, `bun --version` 1.4.5, `git status`, `pg_isready`, `redis-cli ping`, two commits, `worker_done` received |
| T4 | T4 | claude:claude-opus-5-5 | `d2ac2014e` → `83f7e0c60` | `bun test src/lib/boundary.test.ts`; `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web --force` | 1 → 0; 1 → 0; 0 | RED: export `LIST_WINDOW_MESSAGE` not found; GREEN 18 pass; first gate 9 R005 errors (lesson L285), then 0 error and 1930 pass; typecheck 3/3. Contract SHA |
| plan amendment | T8, T16 | claude:claude-opus-5-5 | `1a65389c4` | grep `2147483647` in `docs/integration/` | 0 | T8 adds `docs/integration/openapi.v1.json` (regenerated, L193) and the integration-client web test; T16 adds `docs/integration/README.md`. Same behavior as the approved Q4; no new rule |
| launch be | T7–T9 | claude:sonnet | `83f7e0c60` → – | Orca worker `ctx_0bff4864b4aa`, spec `/tmp/bound-list-page-offset/specs/be.spec`, worktree `../bound-list-page-offset-be` | – | running (unit: T7, T8 up to the security checkpoint) |
| launch fe | T11–T14 | claude:sonnet | `83f7e0c60` → – | Orca worker `ctx_696313b69b05`, spec `/tmp/bound-list-page-offset/specs/fe.spec`, worktree `../bound-list-page-offset-fe` | – | running (unit: T11–T13 up to the security checkpoint) |
| T11 | T11 | claude:sonnet | `83f7e0c60` → `f32cbf57e` | `test:logic src/test/purchase/po src/test/outlet`; web typecheck | 1 → 0; 0 | test-after: a wrapped base makes `.omit`/`.pick` throw (2 files fail), restored, green. No lesson |
| T12 | T12 | claude:sonnet | `f32cbf57e` → `3ffe5625c` | `test:ui src/test/components/table/data-table-pagination.test.tsx` | 1 → 0 | AC11 RED (1250 pages, expected 500), then GREEN; AC12 negative case. Visual pending (no browser run approved). No lesson |
| T13 | T13 | claude:sonnet | `3ffe5625c` → `34cc0c46c` | `test:logic` po, channel, stock-opname queries; `check:parity` | 1 → 0; 0 | 4 tests RED (expected undefined at page 401/101), then GREEN. No lesson |
| security fe (T14) | T14 | claude:sonnet | `34cc0c46c` → `2f7986b40` | `bun run --cwd apps/web gate`; `frontend-security-review` | 0 | 0 findings, Status PASS (`docs/reviews/2026-11-25-bound-list-page-offset-fe-security.md`); orchestrator rerun: test:ui 6/6, test:logic 664/664 exit 0; transcript: no reviewer, checkout, merge, or push; piped test output and `/tmp/*.bak` noted (L110, flow §8.1), no effect on results. Disposition: text fix 400 → 422 sent as continuation `ctx_4da098a64c5e` |
| CODE fe r1 | T11–T14 | codex:gpt-6-luna medium | `e2dcd4434` | `docs/reviews/2026-11-25-bound-list-page-offset-code-fe-r1.md` | 0 | APPROVED, 0 findings. Two earlier launches gave no verdict (spec forbade git; lesson L286). fe track settled |
| T7 | T7 | claude:sonnet | `83f7e0c60` → `d6d174e58` | `bun test src/lib/list-window.gate.test.ts`; shared gate | 1 → 0; 0 | gate RED 3 fail (80 unwrapped), GREEN; 78 schemas wrapped; deviation `QueryRmNoteHistorySchema` defaultTake 20 (`note.service.ts:85`), accepted: N2 named 25 in error. No lesson |
| T8 | T8 | claude:sonnet | `d6d174e58` → `6a0305201` | api route tests; openapi.test; api gate; web `test:logic src/test/integration-client` | 1 → 0; 0; 0; 0 | RED 12 fail (T7 reverted via `git apply -R`), GREEN 966 pass; openapi RED 3 then 22 pass; `openapi.v1.json` regenerated. No lesson |
| security be (T9) | T9 | claude:sonnet | `6a0305201` → `083ca90a2` | `backend-security-review` | – | F1 medium (`ForecastRmWorkOrderQuerySchema` unbounded, name lacks `Query`), F2 low (gate selects by name). Both accepted; transcript: `sed -i.bak` twice (spec said Edit), no tracked `.bak`. Continuation `ctx_1f8921c9ba52` |
| security be fix (T9) | T9 | claude:sonnet | `083ca90a2` → `219173f54` | gate test; rm-forecast route test; shared gate; api gate | 1 → 0; 1 → 0; 0; 0 | F2: gate selects by shape, RED named only `ForecastRmWorkOrderQuerySchema`; F1 wrapped (defaultTake 25); `/workorders` keeps its existing `validate(..., 400)` status (H06, accepted). Status PASS. Orchestrator rerun: 55 pass exit 0. Python edit instead of Edit noted. be settled; CODE be r1 `ctx_037063d8162a` |
| CODE be r1 | T7–T9 | codex:gpt-6-luna medium | `219173f54` | `docs/reviews/2026-11-25-bound-list-page-offset-code-be-r1.md` | 0 | APPROVED, 0 findings. be merged (`38c9b4304`) |
| T16 | T16 | claude:claude-opus-5-5 | `38c9b4304` → this commit | grep `2147483647` in `docs/integration/` | 0 | ADR 0013 Accepted (gate by shape, 400 kept where a route passes it, defaultTake per service); D10, API4, backend-endpoint, data-table.md, integration README; N2 corrected. `docs/modules/integration/api.md` does not exist: the integration README owns the text. Postman unchanged. No lesson |
| O7 baseline | all | claude:claude-opus-5-5 | `720b36f30` | api gate; shared gate; web gate; test:ui; parity --strict; check:security; web build; api test | 0; 0; 0; 0; 0; 0; 0; 1 | api test 7944 pass, 2 fail (`sales-analytics.service.test.ts:322-343` parse pages above the window; plan missed the file, lesson L287). Others green: shared 1942, web 3869 + ui 2828, security PASS 119 files |
| fix be (O7) | T7 | claude:sonnet | `219173f54` → `f070e52d5` | `bun run --cwd apps/api test src/test/forecast/sales-analytics/sales-analytics.service.test.ts` | 1 → 0 | RED 23/2 fail, GREEN 26 pass; window AB1 test added; rg hits above the window only in reject lists. First launch exited at a session restart (resumed `ctx_bc1f072c8b93`); a `git checkout` prompt was allowed in its terminal before the deny (patch saved and restored, diff checked) |
| O7 api rerun | all | claude:claude-opus-5-5 | `05100b7fe` | `bun run --cwd apps/api test`; `check-parity --strict` | 0; 0 | 7947 pass, 0 fail |
| CODE branch r1 | all | codex:gpt-6-luna medium | `05100b7fe` | `docs/reviews/2026-11-25-bound-list-page-offset-code-branch-r1.md` | 0 | APPROVED, 0 findings (contract, integration, fix, records, lessons) |
| T18, T19 | T18, T19 | claude:claude-opus-5-5 | `05100b7fe` | live curl on `localhost:3010` (`flamboyan_blpo`, seeded); tests named in the report | 0 | `docs/qa/2026-11-25-bound-list-page-offset.md`: BB0–BB17 and WB1–WB9 PASS; no browser run (no list above 10,000 rows on the track database); token issued locally, not recorded |
| self-review QA | T20 | claude:claude-opus-5-5 | – | QA checklist `docs/qa/README.md` | – | every AC0–AC15 and AB2, AB3 has a BB row; every BR1–BR7 a WB row; Q1–Q3 fixed |
| T21 | T21 | claude:claude-opus-5-5 | – | QA sign-off | – | QA PASS; black box sign-off pending user (solo); next: branch-finish |
| QA final r1 | T18–T21 | codex:gpt-6-luna medium | `90fc2e658` | `docs/reviews/2026-11-25-bound-list-page-offset-qa-final-r1.md` | – | REVISE: F1 medium (WB8, WB9 lacked path:line), accepted; fixed `6f45f113b`. No lesson: one-off evidence gap |
| QA final r2 | T18–T21 | codex:gpt-6-luna medium | `6f45f113b` | `docs/reviews/2026-11-25-bound-list-page-offset-qa-final-r2.md` | – | APPROVED, 0 findings |
| finish | all | claude:claude-opus-5-5 | `6f45f113b` | protected-branch; commit-msg; lessons check; arch without env files (L065) | 0; 0; 0; 0 | O7 verify reused (later commits only `docs/qa`, `docs/reviews`, ledger). No migration: `test:migration` n/a. Readiness: Implementation complete until the user black box sign-off (solo); push + draft PR per roster. Lessons: L285, L286, L287; fold due (90 active) |
