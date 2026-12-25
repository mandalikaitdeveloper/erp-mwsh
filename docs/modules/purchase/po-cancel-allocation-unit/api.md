# Purchase — PO cancel allocation unit — API

Base path: `/api/app/purchase/po`. Contract source: `packages/shared/src/purchase/po/po.schema.ts`. Every response uses
the `sendSuccess` envelope. No new endpoint and no new permission key.

## Endpoints

| Method | Path | Permission | Request | Response | Status |
|---|---|---|---|---|---|
| PATCH | `/:slug/cancel` | `purchase:po:<category>:order` (`requireAnyPerm(orderPermissions)` before the body schema, then the category of the locked supplier) | `cancelSchema` with the new optional `cancellations[].cancel_unit` | `ResponsePurchaseOrderDTO` with `cancel_capacity` | implemented (changed behavior) |
| GET | `/:slug` | `purchase:po:<category>:read` | – | `ResponsePurchaseOrderDTO` with the PO-level map `cancel_capacity` | implemented (additive field) |
| PATCH | `/:slug/amend` (`amend/amend.route.ts:15`) | `purchase:po:<category>:amend` (existing) | unchanged | `ResponsePurchaseOrderDTO` (gains `cancel_capacity` through `resolveDetail`) | implemented (changed behavior of the cut) |

## PATCH `/:slug/cancel`

### Request (one new optional field)

```json
{
  "expected_version": 7,
  "reason": "Supplier tidak bisa kirim sisa",
  "cancellations": [
    {
      "item_slug": "po-item-1",
      "cancel_qty": 1,
      "allocation_cancellations": [{ "work_order_id": 41, "cancel_qty": 1 }],
      "manual_cancel_qty": 0,
      "cancel_unit": "LINE"
    }
  ]
}
```

| Field | Unit | Rule |
|---|---|---|
| `cancellations[].cancel_unit` (new, `z.literal("LINE").optional()`) | – | The marker of the new dialog: its allocation buckets are in the PO line unit. The new dialog sends it on every cancellation. A cancellation with at least one allocation entry and no marker answers 422 "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan." before any write (BR16, L544). BR16 exempts a cancellation without allocation entries: a manual-only cancel and the empty split of a close pass the marker check with or without the marker |
| `cancellations[].cancel_qty` | PO line unit | `PurchaseQuantitySchema` (min 0.01). A partial cancel is at most the cancel room (`cancel_capacity[slug].room_qty`). A value equal to `open_qty` is a close (BR7, BR13) |
| `allocation_cancellations[].cancel_qty` | PO line unit (BR1) | min 0.01 per entry. The dialog leaves out each zero entry (RA3) |
| `manual_cancel_qty` | PO line unit | min 0. A partial cancel is at most the manual part of the line (BR6) |
| `allocation_cancellations: []` and `manual_cancel_qty: 0` | – | The empty split. Valid only for a close (BR9) |

Close example (empty split, BR7, BR9): `{ "item_slug": "po-item-1", "cancel_qty": 2, "allocation_cancellations": [], "manual_cancel_qty": 0 }`.

The shared contract exports the cancellation object schema `PurchaseOrderCancellationSchema` (`po.schema.ts:147-176`) and
its type `PurchaseOrderCancellationDTO` (`z.infer`, rule R005 of `packages/shared/scripts/conventions/r005-schema-dto.ts`),
so the web form schema extends it (FF01) instead of a local copy. Its only shape change is the optional `cancel_unit`. The
object stays a plain `z.object`, so an old API strips `cancel_unit` from a new body.

### Behavior changes

| # | Before | After | Rule |
|---|---|---|---|
| 1 | Adds the allocation `cancel_qty` (line unit) to `cancelled_qty` (item unit) with no conversion | Adds it to `cancelled_line_qty`, converts the total exactly with the frozen line ratio, stores `cancelled_qty` in the item unit | BR1–BR4 |
| 2 | Refuses an allocation cancel when the unconverted total is above `allocated_qty` | Refuses a partial cancel on a closed allocation, and when the exact converted total is above `allocated_qty` | BR3, BR14 |
| 3 | A manual cancel can take quantity that the allocations hold | A partial cancel refuses `manual_cancel_qty` above the manual part (floor 0) | BR6 |
| 4 | The split always comes from the body; a cancel of the whole room is not special | A cancel of the whole `open_qty` is a close: allowed only without an active Incoming and an uncounted receipt; the server derives the split; the body may send the empty split | BR7, BR9, BR13 |
| 5 | Allocations read in no fixed order | Allocations read `ORDER BY created_at, id` | BR8 |
| 6 | Status refusal (422) before the version check | Version check (409) before the status refusal (422) | BR11 |
| 7 | An old PO with an `rm_id` line can be written and then answer 404 | 404 before any write, after the category permission | BR15 |
| 8 | Any body shape of the old dialog is accepted | A cancellation with allocation entries and no `cancel_unit` answers 422 with the reload message as a form-level error (a stale tab of the old dialog sends item-unit buckets) | BR16 |

### Errors

| Status | Code | Message (Indonesian UI text) | When |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` (schema) | field messages | Body or param fails the schema, with the order permission of any category (unchanged) |
| 401 | – | – | No token or an invalid token |
| 403 | `FORBIDDEN` | – | No order permission of any category (route, before the body), or not of the PO category (service, before the BR15 check) |
| 404 | `NOT_FOUND` | "Purchase Order tidak ditemukan" | No PO with the slug (before the category check), or an old PO with an `rm_id` line for a holder of the PO category permission (BR15) |
| 409 | `STALE_PURCHASE_ORDER_VERSION` | existing | `expected_version` differs from the stored version. Also a resend after a cancel that ended the PO in `CANCELLED` (AC22) |
| 422 | `VALIDATION_ERROR` | "Sisa item <slug> masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC." | A close while the cancel room is below `open_qty` (BR13, path `cancellations[i].cancel_qty`) |
| 422 | `VALIDATION_ERROR` | "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan." | A cancellation with allocation entries and no `cancel_unit` (BR16). One form-level detail with the path `["root"]`: `handleApiFormError` maps it to the form `root`, which the old dialog renders (`cancel-dialog.tsx:211-222`) and the new dialog too. Checked in the service after the category permission (403) and the BR15 refusal (404), before the version check and before any write (DD4) |
| 422 | `VALIDATION_ERROR` | existing messages | The PO status is not cancellable and the version matches. A partial `cancel_qty` above the cancel room. A partial cancel whose split does not add up, whose split is empty, that charges a closed allocation (BR14), whose manual part is above the manual capacity (BR6), or whose exact allocation total is above `allocated_qty` (BR3). A close with a non-empty split that does not add up (BR9) |

## GET `/:slug`

The item object of the PO detail is `.strict()` (`PurchaseOrderItemResponseSchema`, `po.schema.ts:390-424`), and a
deployed web build parses it. A new key on it would fail that parse (H06, L034). The entries of its `allocations[]` are a
plain `z.object()` (`po.schema.ts:412-422`), so a parser strips a new key there and does not refuse it (DE1). This change
keeps both schemas as they are and adds no key to either object. The new values sit in ONE
optional PO-level map on `ResponsePurchaseOrderSchema` (a plain `z.object`, which an old parser strips), like
`item_quantities` (`po.schema.ts:639-641`):

```json
{
  "slug": "po-0001",
  "version": 8,
  "items": [
    {
      "slug": "po-item-1",
      "open_qty": 2,
      "allocations": [
        { "work_order_id": 41, "month": 12, "year": 2026, "approved_qty": 200, "allocated_qty": 200, "cancelled_qty": 100, "active_qty": 100 }
      ]
    }
  ],
  "cancel_capacity": {
    "po-item-1": { "room_qty": 2, "allocations": { "41": 1 } }
  }
}
```

(The example shows only the fields of this change; a real response has every field of `ResponsePurchaseOrderSchema`.)

| Field | Unit | Rule |
|---|---|---|
| `cancel_capacity` (new, `z.record(z.string(), CancelCapacitySchema).nullable().optional()`) | – | Key: the item slug of each line. Sent by every response built by `resolveDetail`. A list row and an old API do not send it. Absent or null means "room unknown" for every line (ui.md) |
| `cancel_capacity[slug].room_qty` | PO line unit | `arrivalRoomQty`: `open_qty` − active Incoming − received but not counted, not below 0 (BR13). A close is possible only when it equals `open_qty` |
| `cancel_capacity[slug].allocations[work_order_id]` | PO line unit | The `active_line_qty` of the allocation of that WO on the line (one allocation per WO and line, `@@unique([work_order_id, po_item_id])`): 0 for a closed allocation, else `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)`, exact helpers, factor 1 without a ratio (BR5, BR14). The key is the `work_order_id` as a string |
| `items[].allocations[].cancelled_qty` | item unit | Unchanged name and place. After the migration it is in the item unit for every row (BR1, BR12) |
| `items[].allocations[].active_qty` | item unit | `allocated_qty − cancelled_qty`, unchanged |

`CancelCapacitySchema` = `z.object({ room_qty: z.number().nonnegative(), allocations: z.record(z.string(), z.number().nonnegative()) }).strict()`,
exported with its type `CancelCapacityDTO` (`z.infer`, R005). It is new, so no deployed client parses it. No other response key of this branch is new: the item and allocation objects
keep their key sets.

The list of allocations comes in the stable order `created_at`, then `id` (BR8). `cancelled_line_qty` is not in the PO
detail DTO, so no response built by `resolveDetail` sends it (the GET detail, the cancel, and the others in Contract
changes): the dialog needs only the map. The deleted-draft audit stores the whole allocation row in its snapshot, also
`cancelled_line_qty`. Its public snapshot read (`publicAuditSnapshot`, `deleted-draft.service.ts:18-23`) removes the key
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
| `cancel_capacity` on `ResponsePurchaseOrderSchema` (PO level, optional and nullable) with the new strict `CancelCapacitySchema` and `export type CancelCapacityDTO` (R005). No key is added to `PurchaseOrderItemResponseSchema` or its allocation object | additive; an old parser strips it (H06, L034) | `apps/web` cancel dialog |
| `export` of `PurchaseOrderCancellationSchema` and `export type PurchaseOrderCancellationDTO` (`po.schema.ts:147`) | additive | `apps/web` cancel form schema |
| `cancellations[].cancel_unit: z.literal("LINE").optional()` on `PurchaseOrderCancellationSchema` | additive for the schema; the server refuses an allocation entry without it (BR16, L544) | `apps/web` cancel dialog (sends it); an old dialog (does not) |
| `cancel_capacity` reaches every response built by `resolveDetail` or `mapPurchaseOrderDetail`: GET detail (`po.service.ts:385`, `:389`), `PATCH /:slug/financials` (`updateDraftFinancials`, `:78`), the detail with `viewer_can_decide` (`:365`), create draft (`createDraft`, `:1541`), cancel (`:1791`), replace (`:1990`), amend (`amend.service.ts:691`), approval (`approval.service.ts:114`), payment term (`payment-term.service.ts:189`, `:252`) | additive | every PO detail consumer |
| The stored allocation `cancelled_qty` changes unit on lines with a ratio other than 1 | not additive in effect (H06) | every reader of the reservation (data.md → Readers) |
| The cancel answers 409 instead of 422 for a stale version on a non-cancellable PO; 422 for a close with an Incoming; 404 before any write for an old PO | not additive in effect | the cancel dialog |
| The dialog sends line-unit buckets from `cancel_capacity` and the empty split for a close | web behavior | the cancel endpoint |

Compatibility in both directions, proven by the shared contract test (T5):

- Old web, new API: the old `ResponsePurchaseOrderSchema` (from the base `72f15a9da9`) parses a new detail with
  `cancel_capacity` and strips the map; the item objects carry no new key.
- New web, old API: a detail without `cancel_capacity` parses, and the dialog shows "room unknown" (ui.md, AC33).

- Old dialog in a stale tab, new API: the old dialog fills the buckets from `active_qty` (item unit), keeps zero entries,
  requires the split to add up to `cancel_qty`, and sends no `cancel_unit` (`cancel-dialog.tsx:39-49`, `:59-83`,
  `:154-171`). Before `cancel.mutate` it runs `RequestPurchaseOrderSchema.parse` on the body (`:163-177`). So on a line
  with an allocation it never sends an empty split. It sends a PATCH only when the local parse passes (DE2, DF2). Its
  bodies get these results:
  - A line with an allocation, and the body passes the local parse: the PATCH goes out with allocation entries and no
    marker, and gets 422 with the reload message in the form `root`; nothing changes (BR16). Example: the checkbox
    close on the AC8 line sends `cancel_qty: 2`, one entry `min(100, 2) = 2` (it reads 100 PCS as ROLL), and
    `manual_cancel_qty: 0` (AC36 (1)).
  - The local parse fails, so the dialog shows the error in its form `root` and no PATCH goes out. The rule:
    `PurchaseQuantitySchema` (`po.schema.ts:27-28`) applies to the line `cancel_qty` and to each allocation entry
    (`:147-155`). So an entry of 0, or any entry or total with more than 2 decimals after the float math of the dialog,
    fails in the browser (DG1). Examples, not a closed list:
    - AC7 (3): the checkbox close of the last 0.01 ROLL fills the closed allocation with 0 (`active_qty` 0) and the
      manual bucket with 0.01. The zero entry fails the minimum 0.01.
    - AC32: the entry 0.10 and the manual 0.20 give `cancel_qty` 0.30000000000000004 (the float sum,
      `cancel-dialog.tsx:123-127`).
    - "Batalkan sisa" on an open 0.30 with two active allocations of 0.10 and 0.20 fills the second entry by subtraction
      (`cancel-dialog.tsx:64-67`): 0.30 − 0.10 = 0.19999999999999998. The total is still 0.3, but the entry fails.
    The same bodies sent straight to the API get 400 from the shared schema, as on staging today.
  - A line without an allocation (no entries, manual only, close or partial): the marker check does not apply, and the
    cancel works as before, because the manual value is in the line unit in both versions (AC36 (2)).
- New dialog: it sends `cancel_unit: "LINE"` on every cancellation and the empty split for a close. The server also accepts
  the empty split of a close without the marker (no allocation entries, AB10); this is the API control that the marker
  check does not refuse every close.

Deploy the API and the web together, after the migration (data.md → Migration notes step 6). The new dialog against the old
API would send the empty split of a close, which the old API refuses with 422.

## Postman and legacy docs

The ERP collection `apps/api/docs/postman/erp-flamboyan.postman_collection.json` holds the request "Cancel PO"
(`PATCH {{base_url}}/api/app/purchase/po/{{purchase_po_slug}}/cancel`). The design commits of review r2 and r3 updated that
entry only:

- `expected_version` is an integer, not a string (the schema requires `int`).
- The request body is a partial cancel in the line unit with one allocation bucket and `cancel_unit: "LINE"`.
- A saved example is a close with the empty split (`allocation_cancellations: []`, `manual_cancel_qty: 0`). Its request and
  its 200 body are the C7 close step of the T21 fixture (`po.cancel-dialog.fixture.json`): a close of 0.02 UNIT on a line
  with the ratio 3/2 and three allocations. The 200 body is a full PO detail, with `items` and `cancel_capacity` at the PO
  level, and the normalized fields hold sample values. Its `data` parses with `ResponsePurchaseOrderSchema`. Its amounts
  follow the cancel: the line is cancelled in full, so `subtotal_amount`, `total_amount`, and the payable amounts are 0
  (`po.service.ts:1743-1751`).
- A saved example is the 422 close refusal of BR13 when the cancel room is below `open_qty`.

Task T24 replaced the request and the 200 body of that example with the C7 step, checked that its `data` parses with
`ResponsePurchaseOrderSchema`, and ran `bun run --cwd apps/api postman:validate`. The legacy API doc lists the cancel
endpoint (`apps/api/docs/application/purchase/po/README.md:65`); it gets no new content (module docs rule). The BE task T21
added one cross-link line to this folder there (`docs/team.md`: `apps/api/**` is BE).
