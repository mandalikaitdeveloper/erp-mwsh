# FG bulk status API

| Method and path | Permission | Request and response schemas | Success | Status |
|---|---|---|---|---|
| `PATCH /api/app/inventory/fg/bulk/status` | `inventory:fg:write` | `RequestFGBulkStatusSchema` and `ResponseFGBulkStatusSchema` | 200 with the changed count | planned |

Keep both schemas in `packages/shared/src/inventory/fg/fg.schema.ts`. Limit the JSON body to 512 KiB.

Use the existing authentication and validation error envelope. Return 404 for missing or trashed selections. Return 409 `PRODEV_OPEN_MEMBER` for a blocked status change.

Log the target status and changed count after success. Derive the actor from the authenticated request.
