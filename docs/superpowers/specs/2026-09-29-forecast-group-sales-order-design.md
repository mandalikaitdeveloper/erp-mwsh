# Forecast FG Group Ordering by Last-Month Sales

Date: 2026-09-29
Branch: `feature/forecast-sales-ranking`
Status: Written spec approved by the user on 2026-09-29

## Requirement

Order Forecast FG groups by highest total sales in the last month of the
displayed Sales History. The user selected `bulan terakhir` and explicitly
excluded visible Group Rank numbers. Preserve existing membership and role
ordering. Scope is the Forecast FG list only.

## Verified context

- `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`
  pages FG IDs in SQL. `groupedOrder()` currently leads with grouped versus
  ungrouped, group `name_key`, and group ID, then role and requested row sort.
  Three branches cover `need_produce`, status-filtered code, and ordinary code.
- Sales History reads actual `FGIssuance.qty`, summed across channels, for
  calendar months preceding the selected Forecast start month/year.
- `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`
  maps that history without applying forecast-role ratios.
- Existing models provide group membership and sales: `FinishGood`,
  `FinishGoodForecastParam`, `ForecastGroup`, `FGIssuance` in
  `apps/api/prisma/schema.prisma`.
- Relevant existing indexes are `FGIssuance(year, month)`,
  `FGIssuance(fg_id, year, month)`, and
  `FinishGoodForecastParam(forecast_group_id, forecast_role)`.
- Existing grouping and pagination coverage is in
  `apps/api/src/test/forecast/forecast.service.test.ts`.

## Chosen approach

Aggregate sales in the database and join one sales total per group into each
FG ID-page query. This retains bounded page hydration and global ordering
before `LIMIT`/`OFFSET`. Sorting only the current frontend page would produce
incorrect ordering across pages. Fetching all FGs into application memory
would defeat bounded pagination.

The ranking period is `shiftMonth(anchorYear, anchorMonth, -1)`. For Forecast
September 2026 it is August 2026; for January 2026 it is December 2025.
Use that specific month even if its issuance data is absent; do not fall back
to an older populated month or the system clock's previous month.

For each group, sum actual issuance quantities across all channels and all
current eligible group members: not deleted, not `is_others`, and status
`ACTIVE` or `FAVOURITE`. Include every role, including null role. Sum each
issuance record once, without mirror multipliers or size normalization.
The aggregate is independent of list search and forecast-status filters so
that hiding a sibling does not change the sales score of its group.

## Ordering contract

1. Grouped FGs precede ungrouped FGs.
2. Groups sort by last-month aggregate sales descending; absent sales is zero.
3. Equal group totals sort by `name_key` ascending, then group ID ascending.
4. Within each group, preserve `ANCHOR`, `MIRROR`, `FULL_ATOM`, `INDEPENDENT`,
   then null role.
5. Preserve the requested FG sort/direction inside each role partition and
   the current FG code/ID tie-breakers.

Ungrouped FGs remain at the end using their existing row ordering. Groups
without sales follow positive-sales groups. Row-based pagination remains:
a group may span pages and `total` counts matching FGs. Changing the selected
Forecast period recomputes the ordering for its preceding month.

## Implementation boundary

Production changes belong in `forecast.read.shared.ts`: one reusable
parameterized aggregate SQL fragment, a group-sales join in all three ID-page
queries, and a sales-descending term in `groupedOrder()`.

No wire field is necessary. Keep the existing shared Request, Response,
Query, and Param schema/DTO pairs; no rank property, label, badge, column,
or new sort control is introduced. Frontend, Master FG, Forecast RM, group
settings, forecast calculations, authentication, and permissions are outside
the change. No database mutation occurs.

No migration is expected because the required relations and period indexes
already exist. Confirm this decision with a bounded query-plan inspection
before accepting implementation. If inspection shows a material index
requirement, report it before expanding the schema scope.

## Acceptance and verification

Backend TDD uses the real isolated test PostgreSQL and Redis services under
`apps/api/.env.test`, with existing prefix-scoped fixtures and cleanup.

- A group named later alphabetically leads when its last-month total is higher.
- Multiple members and multiple channels contribute to the group total.
- Older-month totals cannot override last-month ordering.
- January correctly selects December of the preceding year.
- Missing sales and equal totals preserve deterministic name/ID ordering.
- Deleted, inactive, and Others members do not inflate a group's sales total.
- Search/status filters do not reduce group totals to visible siblings.
- Role order, ungrouped-last behavior, row counts, and page boundaries survive.
- Exercise ordinary code, status-filtered code, and `need_produce` branches,
  including both supported row sort directions.
- Existing constant-query-count coverage remains valid; no per-row queries.
- Route coverage confirms the existing GET contract and HTTP 200 ordering.

Run focused service and route suites, API typecheck and convention/architecture
gates, and `git diff --check`. Record RED/GREEN evidence, query-plan findings,
security/code review, and any unavailable checks. A browser check, when an
accessible local session exists, confirms the list follows server ordering
across pages and introduces no rank display.

## SOP Compliance

| Rule | Applies? | Design compliance |
| --- | --- | --- |
| R005 / CS1 shared schema source | Yes | Existing `@erp/shared` contract remains canonical; no local wire copy. |
| R005 four pairs / Iron Law | Yes | Existing base pairs retained, no derived exports. |
| R002 mutation activity log | N/A | Read-only list change, no mutating handler. |
| R003 multiple mutations in transaction | N/A | No mutations. |
| R007 single-mutation error mapping | N/A | No mutations. |
| R004 response wrapper | N/A | Existing controller response wrapping remains intact. |
| R006 route default export | N/A | No route implementation changes. |
| D1 database isolation | Yes | Queries stay in the existing service's internal reader. |
| Layer direction / names / cycles | Yes | Reuse the existing reader, no repository or cross-feature imports. |
| Index design | Yes | Existing membership and period indexes inspected; bounded query-plan verification required. |
| Raw SQL safety | Yes | `Prisma.sql` fragments and bound month/year values; typed ID rows, fixed identifiers. |
| HTTP status codes | N/A | Existing GET response remains HTTP 200. |
| R001 / R008 type safety | Yes | Typed Prisma SQL and `ForecastPageIdRow`, existing specific response DTO. |
| R009 / F007 strict schemas | Yes | No schema coercion or boundary changes. |
| Backend testing | Yes | Real-DB service/route regression tests with mandatory RED/GREEN. |
| Import pipeline | N/A | No import or worker changes. |
| Export CSV | N/A | No export endpoint changes. |

## Workflow state

The user's clarification establishes the last-month basis and excludes rank
display. Written-spec approval precedes implementation-plan authoring. The
plan records FULL EXECUTION after the user selected `1`. The reader change
and service/HTTP coverage are implemented and verified. Security and backend
quality/independent whole-change reviews found no issues. The user approved
the post-code-review checkpoint and local finalization. No rank display was added.
