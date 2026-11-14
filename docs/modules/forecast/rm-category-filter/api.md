# RM category filter — API

No new endpoint. One optional field joins `RmPlanningQueryFields`
(`packages/shared/src/forecast/rm/rm-planning.schema.ts`) and the report body `rmReportQuery`
(`packages/shared/src/forecast/rm/rm-forecast.schema.ts`). Every endpoint that parses `QueryForecastRmSchema`,
`QueryRmPlanningSchema`, or `RequestForecastRmReportSchema` accepts it. Status: implemented.

| Field | Type on the wire | Rule |
|---|---|---|
| `category_slugs` | one comma-separated string, in the URL and in the report body | optional; 1–50 slugs, each 1–255 characters, no duplicate (README BR4); the backend splits it |

Endpoints that read it (same permission as today, `forecast:rm:read`):

| Method | Path | Form | Effect |
|---|---|---|---|
| GET | `/api/app/forecast/rm` | query string, comma-separated | List of Master RM, a Recommendation group, or Others RM: only matching RM, `meta.total` counts them |
| POST | `/api/app/forecast/rm/report/csv` | JSON body `query.category_slugs`, comma-separated string | CSV rows: only matching RM |
| POST | `/api/app/forecast/rm/report/print` | JSON body `query.category_slugs`, comma-separated string | Print rows: only matching RM |
| GET | `/api/app/forecast/rm/export` | query string, comma-separated | Legacy CSV export rows: only matching RM |
| GET | `/api/app/forecast/rm/planning/report` | query string, comma-separated | Bulk horizon, hide, show, and reset material list: only matching RM |

These five row endpoints read through `getForecastRm`, so one change there covers them. Bulk horizon, hide, and show
load their materials from `/planning/report`; Bulk Reset uses the rows of the filtered list page. Work Order, history,
Open PO, and detail reads do not list rows and do not change. The bulk write endpoints take
explicit `rm_slugs`, chosen from the filtered material list.

Errors: a malformed list is a validation error: 400 on the GET endpoints (`validate("query", ..., 400)`) and 422 on the report POSTs (`validate("json", RequestForecastRmReportSchema)` keeps its default status, `rm-forecast.route.ts:56-57`). 401 and 403 as today.
The response shape does not change.
