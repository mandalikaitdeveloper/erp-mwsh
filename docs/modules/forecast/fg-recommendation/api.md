# FG Recommendation — API

Wire schemas belong in `packages/shared/src/forecast/fg-recommendation/`; backend routes in `apps/api/src/modules/application/forecast/fg-recommendation/`. This is a new read/report surface. Correction stays on canonical RM and Purchase correction resources. New endpoints are implemented; test coverage remains a gap.

| Method | Path | Purpose / UI consumer | Permission | Success | Errors |
|---|---|---|---|---|---|
| GET | `/api/app/forecast/fg-recommendation` | Paged flat pair read and RM shared context; UI list/search/period/horizon/page | `forecast:fg-recommendation:read` | 200 | 401, 403, 400 |
| POST | `/api/app/forecast/fg-recommendation/report/csv` | CSV for ALL filtered data or SELECTED stable pair/placeholder IDs; UI export menu | `forecast:fg-recommendation:read` | 200 | 401, 403, 400, 409, 413 |
| POST | `/api/app/forecast/fg-recommendation/report/print` | Print/PDF dataset with same columns and scopes as CSV; UI export menu | `forecast:fg-recommendation:read` | 200 | 401, 403, 400, 409, 413 |
| GET | `/api/app/purchase/po/candidates/{fragrance\|general/local\|general/import}` | Load canonical candidate rows and correction context for reuse panel | existing candidate read permission for category | 200 | 401, 403, 400 |
| PUT/DELETE | `/api/app/purchase/po/candidates/{fragrance\|general/local\|general/import}/:rm_slug/correction` | Save or clear the one shared RM-period correction; reused Purchase Draft panel | existing category correction permission and scope guard | existing status | existing errors |

The candidate router is mounted below `/api/app/purchase/po/candidates` by `purchase/purchase.route.ts` and `app.routes.ts`; the reused panel loads category rows and selects the RM row. No per-RM candidate GET exists. Do not add a parallel write route. Every endpoint above has a consumer in `ui.md`.

## Query and report rules

- The list accepts the URL filter state described in `ui.md#list-state-in-the-url`. It returns complete FG groups, with pair rows ordered by FG code then RM code. `take` counts FG groups, not pair rows.
- Search matches visible FG and RM code/name fields, case-insensitively. Search filtering identifies matching FG/RM pairs; retain all rows of an FG when at least one pair matches, so the FG group remains complete and its RM attribution is visible. Shared RM contributor context ignores the page boundary and pair search and covers every eligible FG contributor in the current period/horizon.
- Read queries use bounded batches: select paged eligible FGs, batch-load recipe items, allocate BOM forecast for those FG IDs using existing BOM projection helpers, then batch-load all off-page FG contributors for RM IDs appearing on the page. Batch RM context through existing Forecast RM read/planning logic. Avoid per-row queries.
- Each monthly FG pair amount comes from the existing BOM allocation/conversion and rounding rules. Do not substitute RM engine demand for the FG-attributed contribution. Shared RM recommendation, stock, and Open PO fields retain Recommendation RM semantics and are explicitly RM-scoped.
- Shared RM total is the sum of known FG contributions for that RM and period. Missing forecast contributors produce a known subtotal plus an incomplete signal; zero is numeric zero. Recommendation RM may independently calculate its shared recommendation and is not derived by summing displayed pair recommendation cells.
- CSV and print use the shared table-report schema/helpers, 50,000 row cap, body-size limit, neutral print styling, pair attribution, and shared-total label. Print follows RM Recommendation column rules, including physical stock beside Net Stock and omitting procurement correction.
- Stable IDs encode the FG/RM pair without delimiter ambiguity, using an explicit typed/length-prefixed encoding. Placeholder IDs encode a distinct FG-only variant. Contract lock must define the final encoding and validate round trips. For selected reports, deduplicate repeated IDs, validate exact current membership after filters, reject unknown/stale/out-of-scope IDs, and keep placeholder RM/amount cells blank.

## Error cases

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid period, horizon, page, search, report scope, or ID encoding |
| 403 | `FORBIDDEN` | Missing dedicated read permission or existing correction permission/scope |
| 409 | `CONFLICT` | Selected pair/placeholder no longer belongs to the filtered report result |
| 413 | `PAYLOAD_TOO_LARGE` | Report request exceeds the shared report body limit |
| 500 | standard error envelope | Read or report calculation fails; UI offers retry |
