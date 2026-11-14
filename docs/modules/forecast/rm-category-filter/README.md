# Forecast — RM category filter

Status: implemented ([plan](../../../plans/2026-11-13-wo-bulk-approve-selection.md))
Owner modules: backend `apps/api/src/modules/application/forecast/rm/`, contract `packages/shared/src/forecast/rm/rm-planning.schema.ts`, frontend `apps/web/src/features/forecast/rm/`
Base path: `/api/app/forecast/rm` (no new endpoint)
Files: [api](api.md) · [ui](ui.md)

## Purpose

A planner narrows the Forecast RM screens to one or more RM categories, for example "Botol" and
"Kemasan". The filter works on Master RM and on every Recommendation group. Reports and bulk actions
use the same filter, so a CSV or a bulk action holds the rows that the screen shows (user request 2026-11-13).

## Codebase findings

- Exists: the RM category master `RawMatCategories` with a unique `slug` (`apps/api/prisma/schema.prisma:827-835`).
  `RawMaterial.raw_mat_categories_id` is nullable and indexed (`schema.prisma:847,880`).
- Exists: the RM category list `GET /api/app/master/rm-category` is a global lookup without `requirePerm`
  (`apps/api/src/modules/application/master/rm-category/rm-category.route.ts:7`, BSEC001 allowlist). The web
  app reads it with `useRMCategorySelector` (`apps/web/src/features/master/rm-category/use.rm-category.ts:7`).
- Exists: Inventory RM filters one category with `category_slug` (`packages/shared/src/inventory/rm/rm.schema.ts:114`).
- Exists: the five Forecast RM row endpoints in scope go through `getForecastRm`
  (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:327`): the list
  (`rm-forecast.service.ts:82`), `GET /export` (`:98`), the report POST (`:526`), and `GET /planning/report`
  (`internal/rm-planning.report.shared.ts:45`). Routes: `rm-forecast.route.ts:56-57,219-227`.
- Exists: `getForecastRm` resolves rows in these paths:
  - Regular RM (Master RM and every group): `fetchRmPlanningScope` (`:393`;
    `internal/rm-planning.scope.shared.ts:169`). It filters `search`, `group`, `visibility`, `status`, and
    `work_order_review` before the sort and the page (`rm-planning.scope.shared.ts:182-205`).
  - Others RM, report or buffered `need_produce` sort: raw SQL predicate (`rm-forecast.read.shared.ts:370-378`).
  - Others RM, `need_produce` sort: Prisma `rMForecast` filter with `rm: buildRMSearchWhere(...)` (`:353,410-425`).
  - Others RM, default order with an issuance period: raw SQL count and page (`:436-467`).
  - Others RM, other orders: Prisma filters with `buildRMSearchWhere` (`:193-206`).
- Exists: the Bulk horizon, hide, and show dialogs load their materials with `GET /forecast/rm/planning/report`
  (`apps/web/src/features/forecast/rm/rm.queries.ts:47-58`, `planning.service.ts:42-47`). Bulk Reset takes the rows
  of the current list page (`apps/web/src/features/forecast/rm/components/index.tsx:309,330-331`). Work Order,
  history, Open PO, and detail reads do not list rows and stay unchanged (`rm-forecast.route.ts:229-261`). That service spreads the
  parsed query into the search params, so a string field passes through it unchanged.
- Exists: the query fields live once in `RmPlanningQueryFields` (`packages/shared/src/forecast/rm/rm-planning.schema.ts:62-71`).
  `QueryForecastRmSchema` and `QueryRmPlanningSchema` spread them, and the web route uses the schema as `validateSearch`
  (`packages/shared/src/forecast/rm/rm-forecast.schema.ts:34-53`).
- Exists: `selected_rm_slugs` is a comma-separated slug list checked with `.refine` (`rm-planning.schema.ts:55-57`).
- Exists: CSV and print are `POST /forecast/rm/report/csv` and `/report/print` (`rm-forecast.route.ts:56-57`) with
  `RequestForecastRmReportSchema`. Its strict JSON `rmReportQuery` lists each allowed field (`rm-forecast.schema.ts:306-329`).
- Exists: the web app copies fields one by one: `toParams` for the list GET (`apps/web/src/features/forecast/rm/rm.service.ts:45-64`)
  and `buildRmPlanningTableReportRequest` for the report body (`apps/web/src/features/forecast/rm/use.planning-report.ts:10-18`).
  A new field reaches the API only when both copy it.
- Exists: the RM category lookup pages with `take` 1–500, default 20 (`packages/shared/src/master/rm-category/rm-category.schema.ts:4-8`);
  `useRMCategorySelector` asks `take: 100` (`use.rm-category.ts:7`). The development database has 36 categories (2026-11-13).
- Exists: the report selection resets when its query context changes (`apps/web/src/hooks/use-table-report-selection.ts:5-10`);
  Forecast RM builds that context from `table.queryParams` (`apps/web/src/features/forecast/rm/components/index.tsx:121`).
- Gap: no Forecast RM query field filters the RM category. The screen pages on the server, so a browser filter cannot work.
- Gap: the web app has `MultiSelectForm` only inside react-hook-form (`apps/web/src/components/ui/form/multi.select.tsx:39`);
  no standalone multi-select exists for a filter row.
- Constraint: `apps/web/src/features/forecast/rm/components/index.tsx` has 391 lines (FA08, advisory 400).
- Exists: the report service spreads the report body query into the list query (`rm-forecast.service.ts:522`), and the
  web route uses `QueryForecastRmSchema` as `validateSearch` (`apps/web/src/app/(application)/forecast/rm.tsx:12`). A field
  must therefore have one form in the URL and in the report body, and must not transform to an array.
- Recommendation: add an optional `category_slugs` field to `RmPlanningQueryFields` and to `rmReportQuery`, in one form:
  a comma-separated string checked with `.refine`, like `selected_rm_slugs`. One backend helper splits it. Serialize it in `toParams`, in `planningService.report`, and in the report request builder.
  Inside `getForecastRm`, apply it in every path: one shared SQL fragment for each raw SQL path (the scope, the
  Others report predicate, the Others issuance query), and one relation filter in `buildRMSearchWhere` for the
  Prisma paths. Every read endpoint then follows it.
  So no path accepts the field and then ignores it. The UI comes only on `/forecast/rm`.
  Put the filter control in its own file under `apps/web/src/features/forecast/rm/components/`.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Forecast user | Filter Forecast RM by RM category | `forecast:rm:read` (exists) | all | implemented |
| Any signed-in user | Read the RM category options | none (global lookup, BSEC001) | all | exists |

No new permission key.

## Scope

In scope:
- Query field `category_slugs` on the Forecast RM list, report, export, and planning queries ([api.md](api.md)).
- A multi-select "Kategori RM" in the filter row of Master RM and of every Recommendation group ([ui.md](ui.md)).
- CSV and print with scope "Semua", Bulk horizon, Bulk hide or show, and Bulk reset use the filtered rows.

Out of scope:
- An option for RM without a category.
- A category column, a category sort, or a category in the print header.
- A filter control on the Forecast Others screen (the API applies the field there, BR6).
- The Discontinue material view, the PO Candidate, and the Prodev Recommendation.

## Business rules

| ID | Rule | Layer | Status |
|---|---|---|---|
| BR1 | With `category_slugs`, the scope keeps only RM whose category slug is in the list. An RM without a category is left out. Without the field, nothing changes. | service (SQL) | implemented |
| BR2 | The filter applies before the sort and the page, like `search`, so `total` and the pages count only matching RM. | service (SQL) | implemented |
| BR3 | A slug that matches no category returns no rows for that slug. It is not an error. | service | implemented |
| BR4 | The list takes 1–50 slugs, each 1–255 characters, no duplicate. It is one comma-separated string in the URL and in the report body (correction 2026-11-13, see Decisions); the backend splits it with one helper. A longer or malformed list is rejected: 400 on a GET, 422 on a report POST. | contract | implemented |
| BR5 | A filter change resets the page to 1 and clears the row selection. | UI | implemented |
| BR6 | Others RM (`is_others=true`) applies the same filter in all four of its paths. The Forecast Others screen gets no control in this change. | service | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given RM A (category `botol`), B (`kemasan`), and C (no category), when the list runs with `category_slugs=botol,kemasan`, then A and B return, C does not, and `total` is 2. | service test |
| AC2 | The same filter on a Recommendation group, on the report (CSV rows), on `GET /export`, on `GET /planning/report`, and on Others RM (each of its four paths) returns only matching RM. | service test |
| AC3 | `category_slugs` with 51 slugs, an empty item, or a duplicate returns 400 on the list GETs and 422 on the report POSTs (default status of their `validate`, found in T13). Without a token, 401; without `forecast:rm:read`, 403 (existing route tests). | schema test + route test |
| AC4 | On `/forecast/rm`, choosing two categories writes `category_slugs` to the URL, sets the page to 1, clears the selection, and the list query sends the slugs. "Reset" clears the filter. | logic test + UI test |
| AC5 | `toParams` and `planningService.report` send `category_slugs` as one comma-separated value; the report request body of CSV and print (scope "Semua") holds the same string; the Bulk horizon material list (`GET /planning/report`) sends the active filter; Bulk Reset offers only rows of the filtered list page. | logic test (service and report builder exact calls) |
| AC6 | With more than 500 categories, the selector shows the first 500 by name and the note "Hanya 500 kategori pertama yang tampil". | UI test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test |
|---|---|---|---|---|---|
| AB1 | SQL injection | Send `category_slugs=botol') OR 1=1--` | The slug is a bound array value in a tagged template; no injection, no row | D04, BR3 | service test |
| AB2 | Oversized filter | Send 10 000 slugs | 400 (GET) or 422 (report POST) from the schema (max 50) | H02, BR4 | schema test |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive optional field in the list query and in the strict report body; the response does not change. | Old web builds keep working. |
| D04 | One `Prisma.sql` condition with the slug array as a bound value, `rm.raw_mat_categories_id IN (SELECT id FROM raw_mat_categories WHERE slug = ANY(...))`. | No `$queryRawUnsafe`; the existing scope query is a tagged template. |
| D09 | One subquery inside each SQL path and one relation filter in the Prisma path; no extra round trip and no query per row. `raw_mat_categories_id` has an index. | Each path stays one statement. |
| FD04 | `category_slugs` lives in the URL through the shared `validateSearch`, like the other filters. | Back, forward, and shared links keep the filter. |
| FA01, FA03 | The filter control is a local component of `forecast/rm` (one use). | `AGENTS.md` → Coding guidelines 3: one use stays local; a second use moves to the shared place. |

## Decisions

User decisions 2026-11-13: the filter is the RM category master; it works on every Forecast RM view; reports and
bulk actions follow it; the control selects several categories. The work joins branch `feature/wo-bulk-approve-selection`.

Correction 2026-11-13, after the design approval and before the plan: the report body carries `category_slugs` as the
same comma-separated string as the URL, not as an array. The report service spreads its body into the list query
(`rm-forecast.service.ts:522`), and a transform would break the URL round trip of `validateSearch`.

## Open questions

None.
