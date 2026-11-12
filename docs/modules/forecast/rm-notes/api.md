# Forecast — RM notes per month — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/forecast/rm/note.schema.ts`) and the route files. This file lists
endpoints, permissions, and error cases. It does not copy Zod fields. Error envelope and
codes: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| PUT | `/api/app/forecast/rm/notes/:rm_slug` | Create, change, or clear the note of one month (BR3–BR6) | `forecast:rm:adjust` | 200 | 401, 403, 404, 409, 413, 422 | implemented |
| GET | `/api/app/forecast/rm/notes/:rm_slug/history` | Revisions of one RM, newest first; optional `month` + `year` | `forecast:rm:read` | 200 | 401, 403, 404, 422 | implemented |

Changed responses (additive, H06):

| Endpoint | Change | Status |
|---|---|---|
| `GET /api/app/forecast/rm` (Master RM and every group) | Optional `note` on each row: an object with `text`, `version`, `updated_by`, `updated_at`, or null | implemented |
| `GET /api/app/forecast/rm/export`, `POST /report/csv`, `POST /report/print` | New column id `note` in `RmPlanningColumnSchema`; `singleValue`, the API report labels, and the web `planning-report.ts` labels handle it (README → Affected) | implemented |
| Discontinue material list and its CSV | Optional `note` on each row (same object); `note` in `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS` | implemented |

## Save body

`month`, `year`, `text`, `version`. The wire name of the note text is `text` in the request, the response, and the history (`text_before`, `text_after`); the DB column is `note`. The schema is strict. The actor comes from the token.

## History query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1; take 1–100 | 1, 20 |
| `month`, `year` | one period: both or none | all months |

Sort is fixed: `changed_at` desc, then `seq` desc (insert order; two revisions can share one millisecond, L140).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 404 | `NOT_FOUND` | No RM with this slug | implemented |
| 409 | `CONFLICT` | `version` differs from the current note, or a parallel first save won (BR5, AB3) | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | Body over the route body limit | implemented |
| 422 | `VALIDATION_ERROR` | Text over 2000 characters, month or year out of range, unknown field, `month` without `year` | implemented |

The plan reads the route `validate(...)` status and confirms 422 or 400 per endpoint (L106).

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-11 | New note save and history endpoints; optional `note` on RM and Discontinue material rows; report column `note` | no | [2026-11-11-rm-notes](../../../plans/2026-11-11-rm-notes.md) |
