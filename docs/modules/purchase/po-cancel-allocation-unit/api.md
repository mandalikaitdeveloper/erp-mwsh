# Purchase — PO cancel allocation unit — API

Base path: `/api/app/purchase/po`. Contract source: `packages/shared/src/purchase/po/po.schema.ts`. Every response uses
the `sendSuccess` envelope. No new endpoint and no new permission key.

## Endpoints

| Method | Path | Permission | Request | Response | Status |
|---|---|---|---|---|---|
| PATCH | `/:slug/cancel` | `purchase:po:<category>:order` (`requireAnyPerm(orderPermissions)` before the body schema, then the category of the locked supplier) | `cancelSchema` (unchanged shape) | `ResponsePurchaseOrderDTO` | changed behavior (planned) |
| GET | `/:slug` | `purchase:po:<category>:read` | – | `ResponsePurchaseOrderDTO` with `items[].cancel_room_qty` and `items[].allocations[].active_line_qty` | additive fields (planned) |
| PATCH | `/:slug/amend` (`amend/amend.route.ts:15`) | `purchase:po:<category>:amend` (existing) | unchanged | `ResponsePurchaseOrderDTO` (gains the two fields through `resolveDetail`) | changed behavior of the cut (planned) |

## PATCH `/:slug/cancel`

### Request (unchanged schema)

```json
{
  "expected_version": 7,
  "reason": "Supplier tidak bisa kirim sisa",
  "cancellations": [
    {
      "item_slug": "po-item-1",
      "cancel_qty": 1,
      "allocation_cancellations": [{ "work_order_id": 41, "cancel_qty": 1 }],
      "manual_cancel_qty": 0
    }
  ]
}
```

| Field | Unit | Rule |
|---|---|---|
| `cancellations[].cancel_qty` | PO line unit | `PurchaseQuantitySchema` (min 0.01). A partial cancel is at most `cancel_room_qty`. A value equal to `open_qty` is a close (BR7, BR13) |
| `allocation_cancellations[].cancel_qty` | PO line unit (BR1) | min 0.01 per entry. The dialog leaves out each zero entry (RA3) |
| `manual_cancel_qty` | PO line unit | min 0. A partial cancel is at most the manual part of the line (BR6) |
| `allocation_cancellations: []` and `manual_cancel_qty: 0` | – | The empty split. Valid only for a close (BR9) |

Close example (empty split, BR7, BR9): `{ "item_slug": "po-item-1", "cancel_qty": 2, "allocation_cancellations": [], "manual_cancel_qty": 0 }`.

The shared contract exports the cancellation object schema (`PurchaseOrderCancellationSchema`, `po.schema.ts:147-174`) with
no shape change, so the web form schema extends it (FF01) instead of a local copy.

### Behavior changes

| # | Before | After | Rule |
|---|---|---|---|
| 1 | Adds the allocation `cancel_qty` (line unit) to `cancelled_qty` (item unit) with no conversion | Adds it to `cancelled_line_qty`, converts the total exactly with the frozen line ratio, stores `cancelled_qty` in the item unit | BR1–BR4 |
| 2 | Refuses an allocation cancel when the unconverted total is above `allocated_qty` | Refuses a partial cancel on a closed allocation, and when the exact converted total is above `allocated_qty` | BR3, BR14 |
| 3 | A manual cancel can take quantity that the allocations hold | A partial cancel refuses `manual_cancel_qty` above the manual part (floor 0) | BR6 |
| 4 | The split always comes from the body; a cancel of the whole room is not special | A cancel of the whole `open_qty` is a close: allowed only without an active Incoming and an uncounted receipt; the server derives the split; the body may send the empty split | BR7, BR9, BR13 |
| 5 | Allocations read in no fixed order | Allocations read `ORDER BY created_at, id` | BR8 |
| 6 | Status refusal (422) before the version check | Version check (409) before the status refusal (422) | BR11 |
| 7 | An old PO with an `rm_id` line can be written and then answer 404 | 404 before any write | BR15 |

### Errors

| Status | Code | Message (Indonesian UI text) | When |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` (schema) | field messages | Body or param fails the schema, with the order permission (unchanged) |
| 401 | – | – | No token or an invalid token |
| 403 | `FORBIDDEN` | – | No order permission of any category (route, before the body), or not of the PO category (service) |
| 404 | `NOT_FOUND` | "Purchase Order tidak ditemukan" | No PO with the slug, or an old PO with an `rm_id` line (BR15) |
| 409 | `STALE_PURCHASE_ORDER_VERSION` | existing | `expected_version` differs from the stored version. Also a resend after a cancel that ended the PO in `CANCELLED` (AC22) |
| 422 | `VALIDATION_ERROR` | "Sisa item <slug> masih punya Incoming aktif atau barang diterima yang belum dihitung. Selesaikan atau batalkan Incoming dulu, atau batalkan sebagian." | A close while `cancel_room_qty` is below `open_qty` (BR13, path `cancellations[i].cancel_qty`) |
| 422 | `VALIDATION_ERROR` | existing messages | The PO status is not cancellable and the version matches. A partial `cancel_qty` above the cancel room. A partial cancel whose split does not add up, whose split is empty, that charges a closed allocation (BR14), whose manual part is above the manual capacity (BR6), or whose exact allocation total is above `allocated_qty` (BR3). A close with a non-empty split that does not add up (BR9) |

## GET `/:slug`

Additive response fields:

```json
{
  "slug": "po-item-1",
  "open_qty": 2,
  "cancel_room_qty": 2,
  "allocations": [
    {
      "work_order_id": 41,
      "month": 12,
      "year": 2026,
      "approved_qty": 200,
      "allocated_qty": 200,
      "cancelled_qty": 100,
      "active_qty": 100,
      "active_line_qty": 1
    }
  ]
}
```

| Field | Unit | Rule |
|---|---|---|
| `items[].cancel_room_qty` (new, optional in the schema, always sent by the API) | PO line unit | `arrivalRoomQty`: `open_qty` − active Incoming − received but not counted, not below 0 (BR13). A close is possible only when it equals `open_qty` |
| `allocations[].cancelled_qty` | item unit | Unchanged name. After the migration it is in the item unit for every row (BR1, BR12) |
| `allocations[].active_qty` | item unit | `allocated_qty − cancelled_qty`, unchanged |
| `allocations[].active_line_qty` (new, optional in the schema, always sent by the API) | PO line unit | 0 for a closed allocation, else `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)`, exact helpers, factor 1 without a ratio (BR5, BR14) |

The list of allocations comes in the stable order `created_at`, then `id` (BR8). `cancelled_line_qty` is not in the PO
detail DTO, so no response built by `resolveDetail` sends it (the GET detail, the cancel, and the others in Contract
changes): the dialog needs only `active_line_qty`. The deleted-draft audit stores the whole allocation row in its snapshot,
also `cancelled_line_qty`. Its public snapshot read (`publicAuditSnapshot`, `deleted-draft.service.ts:18-23`) removes the key
`cancelled_line_qty`, so `GET /api/app/purchase/po/deleted-drafts/:id` never sends it. A snapshot stored before the
migration has no such key.

**Manual remainder (BR6).** No response field carries the manual part of a line. Only the server computes it, from
`manual_qty`, the line `cancelled_qty`, and `Σ cancelled_line_qty`. The dialog shows no manual room; a manual bucket above
the manual part gets 422 from the server.

## Amend

The amend request does not change. The cut of the line quantity follows BR10 (flow.md → Amend cut). A cut whose rest is
not storable in the item unit, or that is above the manual part plus the cut capacity of the allocations, answers 422 on
`items[i].ordered_qty` before any write.

## Contract changes

| Change | Kind | Consumers |
|---|---|---|
| `items[].cancel_room_qty: z.number().nonnegative().optional()` and `allocations[].active_line_qty: z.number().nonnegative().optional()` in the PO line response schema (`PurchaseOrderItemResponseSchema`, `po.schema.ts:390-424`, `.strict()`) | additive | `apps/web` cancel dialog |
| `export` of `PurchaseOrderCancellationSchema` (`po.schema.ts:147`) | additive, no shape change | `apps/web` cancel form schema |
| The two new fields reach every response built by `resolveDetail` or `mapPurchaseOrderDetail`: GET detail (`po.service.ts:385`, `:389`), create (`:78`), the detail with `viewer_can_decide` (`:365`), `:1541`, cancel (`:1791`), replace (`:1990`), amend (`amend.service.ts:691`), approval (`approval.service.ts:114`), payment term (`payment-term.service.ts:189`, `:252`) | additive | every PO detail consumer |
| The stored allocation `cancelled_qty` changes unit on lines with a ratio other than 1 | not additive in effect (H06) | every reader of the reservation (data.md → Readers) |
| The cancel answers 409 instead of 422 for a stale version on a non-cancellable PO; 422 for a close with an Incoming; 404 before any write for an old PO | not additive in effect | the cancel dialog |
| The dialog sends line-unit buckets from `active_line_qty` and the empty split for a close | web behavior | the cancel endpoint |

Deploy the API and the web together, after the migration (data.md → Migration notes step 6). The old dialog fills the
buckets from `active_qty` (item unit) and would send item-unit values to the new API. The new dialog against the old API
would send the empty split of a close, which the old API refuses with 422.

## Postman and legacy docs

The ERP collection `apps/api/docs/postman/erp-flamboyan.postman_collection.json` holds the request "Cancel PO"
(`PATCH {{base_url}}/api/app/purchase/po/{{purchase_po_slug}}/cancel`). The design commit of review r2 updated that entry
only:

- `expected_version` is an integer, not a string (the schema requires `int`).
- The request body is a partial cancel in the line unit with one allocation bucket.
- A second saved example is a close with the empty split (`allocation_cancellations: []`, `manual_cancel_qty: 0`).
- The response examples show a 200 detail with `cancel_room_qty` and `active_line_qty`, and the 422 close refusal of BR13
  when `cancel_room_qty` is below `open_qty`.

The plan records task (T24) checks the entry against the final code and runs `bun run --cwd apps/api postman:validate`. The legacy API doc lists the cancel
endpoint (`apps/api/docs/application/purchase/po/README.md:46`); it gets no new content (module docs rule). The plan
records task adds one cross-link line to this folder there.
