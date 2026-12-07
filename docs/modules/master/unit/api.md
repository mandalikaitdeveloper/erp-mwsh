# Master unit — API

Routes: `apps/api/src/modules/application/master/unit/unit.route.ts`. Schemas:
`packages/shared/src/master/unit/unit.schema.ts`. Every route runs `authenticate` and
`requireActive` first (401 without a valid token, 403 for an account that is not active).

| Method and path | Permission | Schemas | Success | Errors | Status |
|---|---|---|---|---|---|
| `GET /api/app/master/unit` | none (S01 global lookup read) | `QueryUnitSchema`, `ResponseUnitSchema` | 200 paged list | 401, 422 (bad query, `search` over 100 characters) | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |
| `GET /api/app/master/unit/:id` | `master:unit:read` | `RequestUnitParamSchema`, `ResponseUnitSchema` | 200 | 401, 403, 404, 422 | implemented |
| `POST /api/app/master/unit` | `master:unit:create` | `RequestUnitSchema`, `ResponseUnitSchema` | 201 | 400 (no valid slug), 401, 403, 409 (`UNIT_NAME_TAKEN`, F3 planned), 422 | implemented |
| `PUT /api/app/master/unit/:id` | `master:unit:update` | `RequestUnitParamSchema`, `RequestUnitSchema` (partial) | 200 | 400 (no valid slug), 401, 403, 404, 409 (`UNIT_NAME_TAKEN`, F3 planned), 422 | implemented |
| `DELETE /api/app/master/unit/bulk` | `master:unit:delete` | `RequestUnitBulkDeleteSchema` | 200 | 401, 403, 409 (`UNIT_IN_USE`), 422 | implemented |
| `DELETE /api/app/master/unit/:id` | `master:unit:delete` | `RequestUnitParamSchema` | 200 | 401, 403, 404, 409 (`UNIT_IN_USE`), 422 | implemented |

Unit name rule (F3, planned): `POST` and `PUT` answer 409 `UNIT_NAME_TAKEN` when the slug of the
trimmed `name` (`normalizeSlug`) belongs to another unit. Body: `message` "Nama unit sudah ada",
`details: [{ path: ["name"], message: "Nama unit sudah ada" }]` (same shape as
`forecast/rm/buffer/buffer.service.ts:38`). The slug of a new or renamed unit is that slug with no
number suffix. A `PUT` whose slug equals the slug of the unit's current name keeps the stored slug
(BR6). The `400` "Slug unit sudah digunakan" goes away; the `400` for a name without a valid slug
stays. No request or response schema changes; the error code is a string of `ConflictError`, as
`UNIT_IN_USE` is today (no `@erp/shared` change, H06).

Postman: folder `Master / Unit` in `apps/api/docs/postman/erp-flamboyan.postman_collection.json`.
