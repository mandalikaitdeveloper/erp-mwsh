# FG bulk status API

| Method and path | Permission | Request and response schemas | Success | Status |
|---|---|---|---|---|
| `PATCH /api/app/inventory/fg/bulk/status` | `inventory:fg:write` | `RequestFGBulkStatusSchema` and `ResponseFGBulkStatusSchema` | 200 with the changed count | planned |

Keep both schemas in `packages/shared/src/inventory/fg/fg.schema.ts`. Limit the JSON body to 512 KiB.

Use the existing authentication and validation error envelope. Return 409 `FG_BULK_STATUS_BLOCKED` if the batch contains an unavailable FG or a protected status change.

Use the shared error details schema. Include one entry per blocking selection, up to the batch limit. Include its requested slug, reason, and code when available.

Log the target status and changed count after success. Include the first changed slug when the batch changes an FG. Derive the actor from the authenticated request.
