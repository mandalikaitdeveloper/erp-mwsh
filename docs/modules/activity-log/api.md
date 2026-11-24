# Activity log — API

Base path: `/api/app/activity-logs`. Route: `apps/api/src/modules/application/activity-log/activity-log.route.ts`.
Contract: `packages/shared/src/activity-log/activity-log.schema.ts`. Envelope and casing: `apps/api/docs/CONVENTIONS.md`.

| Method and path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|
| `GET /` | List and filter (`QueryActivityLogSchema`) | `activity_log:read` | 200 | 401, 403, 422 | implemented |
| `POST /clean` | Enqueue a manual clean (`RequestActivityLogSchema`) | `activity_log:clean` | 202 `{ jobId }` | 401, 403, 409 `CONFLICT` (a clean runs), 422 `VALIDATION_ERROR` | implemented; schema change planned |
| `GET /clean/:jobId` | Status of a clean job and its deleted count | `activity_log:clean` | 200 | 401, 403, 404, 422 | implemented |

## Change of `POST /clean` (planned, BR5, H06 breaking)

- `RequestActivityLogSchema` accepts only `mode: "olderThan"` with an integer `days` of at least 365.
  Message on a smaller value: "days minimal 365".
- `mode: "all"` is refused with 422 `VALIDATION_ERROR`.
- The schema keeps `mode` as a literal, so the body shape of the web app stays the same.
- Consumers: the clean dialog (`ui.md`). No external caller.

## Removed

- No endpoint ever exposed the semiannual wipe. The job is removed (`flow.md`).
