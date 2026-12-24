# Purchase — PO cancel allocation unit — API

Base path: `/api/app/purchase/po`. Contract source: `packages/shared/src/purchase/po/po.schema.ts`. Every response uses
the `sendSuccess` envelope. No new endpoint and no new permission key.

## Endpoints

| Method | Path | Permission | Request | Response | Status |
|---|---|---|---|---|---|
| PATCH | `/:slug/cancel` | `purchase:po:<category>:order` (`requireAnyPerm(orderPermissions)`, then the category of the locked supplier) | `cancelSchema` (unchanged shape) | `ResponsePurchaseOrderDTO` | changed behavior (planned) |
| GET | `/:slug` | `purchase:po:<category>:read` | – | `ResponsePurchaseOrderDTO` with `items[].allocations[].active_line_qty` | additive field (planned) |
| PATCH | `/:slug/amend` (`amend/amend.route.ts:15`) | `purchase:po:<category>:amend` (existing) | unchanged | unchanged | changed behavior of the cut (planned) |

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
| `cancellations[].cancel_qty` | PO line unit | `PurchaseQuantitySchema` (min 0.01), at most the open remainder of the line |
| `allocation_cancellations[].cancel_qty` | PO line unit (BR1) | min 0.01 per entry. The dialog leaves out each zero entry (RA3) |
| `manual_cancel_qty` | PO line unit | min 0 |
| `allocation_cancellations: []` and `manual_cancel_qty: 0` | – | The empty split. Valid only for a close (BR9) |

Close example (empty split, BR7, BR9): `{ "item_slug": "po-item-1", "cancel_qty": 2, "allocation_cancellations": [], "manual_cancel_qty": 0 }`.

### Behavior changes

| # | Before | After | Rule |
|---|---|---|---|
| 1 | Adds the allocation `cancel_qty` (line unit) to `cancelled_qty` (item unit) with no conversion | Adds it to `cancelled_line_qty`, converts the total exactly, stores `cancelled_qty` in the item unit | BR1–BR4 |
| 2 | Refuses an allocation cancel when the unconverted total is above `allocated_qty` | Refuses when the exact converted total is above `allocated_qty` | BR3 |
| 3 | A manual cancel can take quantity of a line that its manual part does not hold | A partial cancel refuses `manual_cancel_qty` above the manual part (floor 0) | BR6 |
| 4 | The split always comes from the body | A close derives the split on the server; the body may send the empty split | BR7, BR9 |
| 5 | Allocations read in no fixed order | Allocations read `ORDER BY created_at, id` | BR8 |
| 6 | Status refusal (422) before the version check | Version check (409) before the status refusal (422) | BR11 |

### Errors

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` (schema) | Body or param fails the schema (unchanged) |
| 401 | – | No token or an invalid token |
| 403 | `FORBIDDEN` | No order permission of the PO category |
| 404 | `NOT_FOUND` | No PO with the slug (unchanged) |
| 409 | `STALE_PURCHASE_ORDER_VERSION` | `expected_version` differs from the stored version. Now also a resend after a cancel that ended the PO in `CANCELLED` (AC22) |
| 422 | `VALIDATION_ERROR` | The PO status is not cancellable and the version matches. A line `cancel_qty` above the open remainder. A partial cancel whose split does not add up, whose split is empty, whose manual part is above the manual capacity (BR6), or whose exact allocation total is above `allocated_qty` (BR3). A close with a non-empty split that does not add up (BR9) |

## GET `/:slug`

Additive response field on each allocation of a PO line (A31):

```json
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
```

| Field | Unit | Rule |
|---|---|---|
| `cancelled_qty` | item unit | Unchanged name. After the repair migration it is in the item unit for every row (BR1, BR12) |
| `active_qty` | item unit | `allocated_qty − cancelled_qty`, unchanged |
| `active_line_qty` (new, optional in the schema, always sent by the API) | PO line unit | `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)`, exact helpers, factor 1 without a ratio (BR5). 0 for a closed allocation |

The list of allocations comes in the stable order `created_at`, then `id` (BR8). `cancelled_line_qty` is not in the
response: the dialog needs only `active_line_qty`.

## Amend

The amend request and response do not change. The cut of the line quantity follows BR10 (flow.md → Amend cut). A cut
above the manual part plus the cut capacity of the allocations answers 422 on `items[i].ordered_qty` before any write.

## Contract changes

| Change | Kind | Consumers |
|---|---|---|
| `allocations[].active_line_qty: z.number().nonnegative().optional()` in the PO detail response schema (`po.schema.ts:412-421`, `.strict()`) | additive | `apps/web` cancel dialog |
| The stored allocation `cancelled_qty` changes unit on lines with a ratio other than 1 | not additive in effect (H06) | every reader of the reservation (README → Codebase findings) |
| The cancel answers 409 instead of 422 for a stale version on a non-cancellable PO | not additive in effect | the cancel dialog (409 → reload) |
| The dialog sends line-unit buckets from `active_line_qty` and the empty split for a close | web behavior | the cancel endpoint |

Deploy the API and the web together. The old dialog fills the buckets from `active_qty` (item unit) and would send
item-unit values to the new API. The new dialog against the old API would send the empty split of a close, which the old
API refuses with 422.

## Postman and legacy docs

The repo keeps no Postman collection for purchase. The legacy API doc lists the cancel endpoint
(`apps/api/docs/application/purchase/po/README.md:46`); it gets no new content (module docs rule). The plan records task
adds one cross-link line to this folder there.
