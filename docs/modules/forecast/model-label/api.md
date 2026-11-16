# Forecast Model Label API

Status: planned ([plan](../../../plans/2026-11-16-forecast-model-label.md)).

Paths use the /api/app prefix.

| Method | Path | Consumer | Permission | Success |
| --- | --- | --- | --- | --- |
| GET | /forecast/settings | Both forecast lists | `forecast:read` or `forecast:rm:read` | 200 |
| GET | /forecast | Forecast FG list | `forecast:read` | 200 |
| GET | /forecast/rm | Forecast RM list | `forecast:rm:read` | 200 |
| POST | /forecast/report/print | Forecast FG PDF | `forecast:read` | 200 |
| POST | /forecast/rm/report/print | Forecast RM PDF | `forecast:rm:read` | 200 |

The list schemas already expose the model per period. Extend the two existing print projections with an explicit model selector.
Apply the stored settings and source rules on the server. The PDF renderer uses the returned value within the name cell.
Keep the current response shape for requests without the selector. The selector is exclusive to these print endpoints.
Keep the existing row cap, selection checks, and error handling. See [acceptance criteria](README.md#acceptance-criteria).
