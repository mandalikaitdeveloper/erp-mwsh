# Master unit — API

Routes: `apps/api/src/modules/application/master/unit/unit.route.ts`. Schemas:
`packages/shared/src/master/unit/unit.schema.ts`. Every route runs `authenticate` and
`requireActive` first (401 without a valid token, 403 for an account that is not active).

| Method and path | Permission | Schemas | Success | Errors | Status |
|---|---|---|---|---|---|
| `GET /api/app/master/unit` | none (S01 global lookup read) | `QueryUnitSchema`, `ResponseUnitSchema` | 200 paged list | 401, 422 (bad query, `search` over 100 characters) | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |
| `GET /api/app/master/unit/:id` | `master:unit:read` | `RequestUnitParamSchema`, `ResponseUnitSchema` | 200 | 401, 403, 404, 422 | implemented |
| `POST /api/app/master/unit` | `master:unit:create` | `RequestUnitSchema`, `ResponseUnitSchema` | 201 | 401, 403, 409, 422 | implemented |
| `PUT /api/app/master/unit/:id` | `master:unit:update` | `RequestUnitParamSchema`, `RequestUnitSchema` (partial) | 200 | 401, 403, 404, 409, 422 | implemented |
| `DELETE /api/app/master/unit/bulk` | `master:unit:delete` | `RequestUnitBulkDeleteSchema` | 200 | 401, 403, 422 | implemented |
| `DELETE /api/app/master/unit/:id` | `master:unit:delete` | `RequestUnitParamSchema` | 200 | 401, 403, 404, 422 | implemented |

Postman: folder `Master / Unit` in `apps/api/docs/postman/erp-flamboyan.postman_collection.json`.
