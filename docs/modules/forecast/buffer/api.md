# Forecast — RM forecast buffer — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/rm/buffer.schema.ts`) and the route files in
`apps/api/src/modules/application/forecast/rm/buffer/`. Error envelope:
`apps/api/docs/ERROR_HANDLING.md`.

Static `/buffers` registers before `/:rm_slug` in `rm-forecast.route.ts`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/rm/buffers` | List, page and take (D10), search by name, filter `is_active` | `forecast:read` or `forecast:rm:read` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/forecast/rm/buffers/active` | The active buffer, or `null` | `forecast:read` or `forecast:rm:read` | 200 | 401, 403 | implemented |
| POST | `/api/app/forecast/rm/buffers` | Create (`name`, `percentage`, `is_active`) | `forecast:rm:buffer` | 201 | 401, 403, 409, 422 | implemented |
| PATCH | `/api/app/forecast/rm/buffers/:id` | Change `name`, `percentage`, and/or `is_active` (activation follows BR3) | `forecast:rm:buffer` | 200 | 401, 403, 404, 409, 422 | implemented |
| DELETE | `/api/app/forecast/rm/buffers/:id` | Hard delete | `forecast:rm:buffer` | 200 | 401, 403, 404 | implemented |

`/active` registers before `/:id`. The CRUD changes no existing endpoint (BR7).

Changed read endpoints ([apply.md](apply.md), additive, H06):

| Endpoint | Change | Status |
|---|---|---|
| `GET /api/app/forecast/rm` (list), `GET /api/app/forecast/rm/:rm_slug` (detail) | Row: `forecast_buffer` (`name`, `percentage`) or `null`. Month: `buffer_percentage` (number or null), `buffer_quantity` (number, 0 when none). `final_forecast`, `total_forecast`, Total Need, planning fields, and `need_produce` include the buffer when apply.md BA1–BA2 hold | implemented |
| `GET /api/app/forecast/rm/export`, planning report, report rows, report CSV | Use the buffered values (they call the list read); no new CSV column | implemented |
| `PATCH /api/app/forecast/rm/finalize`, `/unfinalize` | Also set or clear `buffer_percentage_snapshot` (apply.md BA5); same request and response | implemented |

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1; take 1–500 (ADR 0026, planned) | 1, 25 |
| `search` | name contains, case-insensitive | empty |
| `is_active` | `true`, `false` (`zQueryBool`) | all |

Order: active first, then `name` ascending, then `id`. No `sortBy` parameter.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `NOT_FOUND` | Unknown buffer id | implemented |
| 409 | `CONFLICT` | Duplicate name (P2002 on `name_key`); parallel activation lost (P2002 on the partial index); 100 buffers exist | implemented |
| 422 | `VALIDATION_ERROR` | Name empty or over 100 characters; percentage out of 0.01–999.99 or more than 2 decimals; unknown body field (strict); empty PATCH body | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-03 | New buffer endpoints | no | [plan](../../../plans/2026-11-03-forecast-buffer.md) |
