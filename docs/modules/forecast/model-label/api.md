# Forecast Model Label API

Status: implemented on the feature branch ([plan](../../../plans/2026-11-16-forecast-model-label.md)).

Paths use the /api/app prefix.

| Method | Path | Consumer | Permission | Success |
| --- | --- | --- | --- | --- |
| GET | /forecast/settings | Both forecast lists | `forecast:read` or `forecast:rm:read` | 200 |
| GET | /forecast | Forecast FG list | `forecast:read` | 200 |
| GET | /forecast/rm | Forecast RM list | `forecast:rm:read` | 200 |
| POST | /forecast/report/print | Forecast FG PDF | `forecast:read` | 200 |
| POST | /forecast/rm/report/print | Forecast RM PDF | `forecast:rm:read` | 200 |

The list schemas already expose the model per period. Each of the two print request schemas accepts the optional
`model_used` selector in `columns` when the request also includes its corresponding name column.
The same key appears in the print response columns and each row. Its value is a statistical model code or null.
The print renderer consumes this value inside the name cell and skips its own physical column.
Requests without this selector keep the same strict response shape. Keep the selector out of default columns.

These routes keep their existing request schemas and reject the selector.

- POST /forecast/report/csv
- POST /forecast/others/report/print
- POST /forecast/others/report/csv
- POST /forecast/rm/report/csv

Suppress the model projection value when the query targets Others. Apply mode and source checks on the server.
Keep the current row cap, selection checks, and status codes. Test a legacy request against the unchanged response schema.
See [acceptance criteria](README.md#acceptance-criteria).
