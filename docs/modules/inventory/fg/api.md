# FG bulk status API

| Method and path | Permission | Request and response schemas | Success | Status |
|---|---|---|---|---|
| `PATCH /api/app/inventory/fg/bulk/status` | `inventory:fg:write` | `RequestFGBulkStatusSchema` and `ResponseFGBulkStatusSchema` | 200 with the changed count | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |

Keep both schemas in `packages/shared/src/inventory/fg/fg.schema.ts`. Limit the JSON body to 512 KiB.

Use the existing authentication and validation error envelope. Return 409 `FG_BULK_STATUS_BLOCKED` if the batch contains an unavailable FG or a protected status change.

Define `FGBulkStatusBlockedDetailsSchema` beside the request and response schemas in the shared contract. Parse error details with that schema in the web app.

The details contain a `blocked` list with at most one entry per requested slug. Each entry contains the slug, a nullable product code, and one reason from this table.

| Reason | Meaning |
|---|---|
| `UNAVAILABLE` | The selected FG is missing or in Trash. Use a null product code. |
| `PRODEV_OPEN_MEMBER` | Prodev protects the requested status change. Include the product code. |

Log the target status and changed count after success. Include the first changed slug when the batch changes an FG. Derive the actor from the authenticated request.
