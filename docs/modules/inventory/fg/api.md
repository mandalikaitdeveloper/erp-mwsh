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

## Trash and restore

| Method and path | Permission | Response schema | Success | Status |
|---|---|---|---|---|
| `DELETE /api/app/inventory/fg/:slug` | `inventory:fg:delete` | `ResponseFGDeleteSchema`: `{ slug, paired_rm: { slug, barcode, name } \| null }` | 200; `paired_rm` is the RM that this delete moved to Trash | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| `PATCH /api/app/inventory/fg/restore/:slug` | `inventory:fg:write` | `ResponseFGSchema` | 200 with the restored FG | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |

`ResponseFGSchema` carries `paired_rm: { slug, barcode, name, is_deleted } | null` on every FG response (list, detail, create, update, restore, builder).

| Error | When |
|---|---|
| 404 | The FG is missing, or not live (delete) or not in Trash (restore). |
| 409 `FG_PAIRED_RM_IN_USE` | Another live FG uses the paired RM in its recipe. Details: `FGPairedRmInUseDetailsSchema` = `{ rm_slug, fg_codes (1–20, sorted), total }`. The message lists the same codes. |
| 409 `CONFLICT` | A deadlock or serialization failure. Message `Data sedang diproses. Coba lagi.` |

The activity log: `Soft deleted FG <code>; trashed paired RM <rm id> (<barcode or ->)`, then the removed anchor group item. The restore log: `Restored FG <code>`, plus `; restored paired RM <rm id> (<barcode or ->)` when it restored an RM.
