# Forecast — RM notes per month — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/rm/note.schema.ts`) and the route files. This file lists
endpoints, permissions, and error cases. It does not copy Zod fields. Error envelope and
codes: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| PUT | `/api/app/forecast/rm/notes/:rm_slug` | Create, change, or clear the note of one month (BR3–BR6) | `forecast:rm:adjust` | 200 | 401, 403, 404, 409, 413, 422 | planned |
| GET | `/api/app/forecast/rm/notes/:rm_slug/history` | Revisions of one RM, newest first; optional `month` + `year` | `forecast:rm:read` | 200 | 401, 403, 404, 422 | planned |

Changed responses (additive, H06):

| Endpoint | Change | Status |
|---|---|---|
| `GET /api/app/forecast/rm` (Master RM and every group) | Optional `note` on each row: text, version, `updated_by`, `updated_at`, or null | planned |
| `GET /api/app/forecast/rm/export`, `POST /report/csv`, `POST /report/print` | New column id `note` in `RmPlanningColumnSchema` | planned |
| Discontinue material list and its CSV | Optional `note` on each row; new report column `note` | planned |

## Save body

`month`, `year`, `note`, `version`. The schema is strict. The actor comes from the token.

## History query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1; take 1–100 | 1, 20 |
| `month`, `year` | both or none | all months |

Sort is fixed: `changed_at` desc, then `id` desc.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `NOT_FOUND` | No RM with this slug | planned |
| 409 | `CONFLICT` | `version` differs from the current note, or a parallel first save won (BR5, AB3) | planned |
| 413 | `PAYLOAD_TOO_LARGE` | Body over the route body limit | planned |
| 422 | `VALIDATION_ERROR` | Note over 2000 characters, month or year out of range, unknown field, `month` without `year` | planned |

The plan reads the route `validate(...)` status and confirms 422 or 400 per endpoint (L106).

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-11 | New note save and history endpoints; optional `note` on RM and Discontinue material rows; report column `note` | no | planned |
