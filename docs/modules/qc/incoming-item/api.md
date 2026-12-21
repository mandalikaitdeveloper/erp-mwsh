# QC Incoming item names — API

The shared contract lives in `packages/shared/src/qc/incoming/incoming.schema.ts`. Use `QueryQCIncomingSchema` and `ResponseQCIncomingListSchema`.
The controller retains `sendSuccess`. The [list](ui.md) consumes the response through `incomingService.list`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/qc/incoming` | List readable Incoming records and their item names | `qc:incoming:read` | 200 | 401, 403, 422 | implemented |

## List query

Keep the existing query unchanged. Default to page 1, take 25 and descending creation time with ID ascending for ties.
Use `GetPagination` with `zListTake` (1–500) and `withListWindow` (page times take at most 10,000).
Keep number prefix search, status, PO, warehouse and SJ date filters. Exclude names from search, sort, count and filters.

## Contract changes

| Date | Change | Breaking (H06) | Status |
|---|---|---|---|
| 2026-12-21 | Add `item_previews` to list rows only | No | implemented |

Extend `ResponseQCIncomingSchema` as `ResponseQCIncomingListRowSchema`. Export `ResponseQCIncomingListRowDTO` for the API list return type and table rows.
Accept omitted previews for older servers. New servers return an ordered array of Incoming item slug and display name pairs. Return an empty array for no items.
Use that row schema in `ResponseQCIncomingListSchema`. Return `ResponseQCIncomingListDTO` from the web service.
Keep `ResponseQCIncomingDTO`, detail responses and mutation responses unchanged.
Older clients parse non-strict row objects and ignore the new key. Other list readers need no UI changes.

Build the name list in the list path after `mapIncomingSummary`. That function also serves detail.
Never populate the optional full `items`, timeline or attachments on list rows. Reuse only the item slug already visible in detail. Exclude internal IDs and lot properties.
Follow the [page cost rules](data.md#page-cost-adr-0026-l132). Do not add a separate request for each row or popover.

The optional `item_previews` array contains one entry per Incoming item. Each entry has string properties `slug` and `name`.
An empty snapshot falls back to the RM name. Two empty names yield an empty string. The UI displays `—` in that position.

## Response size

BE-SEC-01 is an accepted low risk. The popover needs all names even when the preview shows three.
The page limit is 500 Incoming records. At 100 items per record, a page would contain 50,000 entries.
A local test used 500 Incoming records with four items each. The response increased from 560,642 to 755,642 bytes at take 500.
At take 25 it increased from 28,165 to 37,915 bytes. Both reads added one statement. These figures describe test data only.

## Error cases

| Status | Code | When | Status |
|---|---|---|---|
| 401 | `UNAUTHORIZED` | Missing token | implemented |
| 403 | `FORBIDDEN` | Missing read permission | implemented |
| 422 | `VALIDATION_ERROR` | Invalid query, including page zero | implemented |

Keep the service category predicate. An inaccessible PO filter returns an empty result with zero total.
The existing number link opens detail through its unchanged route.
