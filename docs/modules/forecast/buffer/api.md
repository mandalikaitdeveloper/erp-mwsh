# Forecast — RM forecast buffer — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/rm/buffer.schema.ts`) and the route files in
`apps/api/src/modules/application/forecast/rm/buffer/`. Error envelope:
`apps/api/docs/ERROR_HANDLING.md`.

Static `/buffers` registers before `/:rm_slug` in `rm-forecast.route.ts`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/forecast/rm/buffers` | List, page and take (D10), search by RM name or barcode, filter `is_active` | `forecast:read` or `forecast:rm:read` | 200 | 401, 403 | planned |
| POST | `/api/app/forecast/rm/buffers` | Create a buffer for one RM (`rm_slug`, `percentage`, `is_active`) | `forecast:rm:buffer` | 201 | 401, 403, 404, 409, 422 | planned |
| PATCH | `/api/app/forecast/rm/buffers/:id` | Change `percentage` and/or `is_active` | `forecast:rm:buffer` | 200 | 401, 403, 404, 422 | planned |
| DELETE | `/api/app/forecast/rm/buffers/:id` | Hard delete | `forecast:rm:buffer` | 200 | 401, 403, 404 | planned |

Changed read endpoints (additive fields, BR10):

| Endpoint | Change | Status |
|---|---|---|
| `GET /api/app/forecast/rm` (list), `GET /api/app/forecast/rm/:rm_slug` (detail) | Row: `forecast_buffer` (`id`, `percentage`, `is_active`, `applied`, `reason` when not applied) or `null`. Month: `buffer_percentage`, `buffer_quantity`. `final_forecast` is the buffered value | planned |
| Planning report, report rows, CSV export | Use the buffered values; no new CSV column | planned |

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1; take 1–100 | 1, 20 |
| `search` | RM name or barcode, contains, case-insensitive | empty |
| `is_active` | `true`, `false` (`zQueryBool`) | all |
| `sortBy` | `rm_name`, `percentage`, `updated_at` | `rm_name` |
| `sortOrder` | `asc`, `desc` | `asc` |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `NOT_FOUND` | Unknown or deleted RM on create; unknown buffer id | planned |
| 409 | `CONFLICT` | The RM already has a buffer (P2002) | planned |
| 422 | `VALIDATION_ERROR` | Percentage out of 0.01–999.99 or more than 2 decimals; unknown body field (strict); empty PATCH body | planned |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-03 | New buffer endpoints; additive buffer fields on RM reads; `final_forecast` read value includes an active buffer | no for clients that ignore new fields; the `final_forecast` value differs for buffered RM by design | TBD |
