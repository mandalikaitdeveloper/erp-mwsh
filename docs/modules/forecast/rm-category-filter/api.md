# RM category filter — API

No new endpoint. One optional query field joins `RmPlanningQueryFields`
(`packages/shared/src/forecast/rm/rm-planning.schema.ts`), so every endpoint that parses
`QueryForecastRmSchema` or `QueryRmPlanningSchema` accepts it. Status: planned.

| Field | Type on the wire | Rule |
|---|---|---|
| `category_slugs` | string, comma-separated RM category slugs | optional; 1–50 slugs, each 1–255 characters, no duplicate (README BR4) |

Endpoints that read it (same permission as today, `forecast:rm:read`):

| Method | Path | Effect |
|---|---|---|
| GET | `/api/app/forecast/rm` | List of Master RM or a Recommendation group: only matching RM, `meta.total` counts them |
| GET | the Forecast RM report and export paths (`rm-forecast.route.ts`) | CSV and print rows: only matching RM |
| GET | the RM planning query paths that spread `RmPlanningQueryFields` | Bulk material lists: only matching RM |

Errors: 400 `VALIDATION_ERROR` for a malformed list (existing `validate("query", ...)`). 401 and 403 as today.
The response shape does not change.
