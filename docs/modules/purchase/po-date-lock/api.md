# PO date lock — API

Status: implemented ([plan](../../../plans/2027-01-01-po-date-lock.md))
Delta on existing endpoints. No new endpoint, no new permission key, no migration.

| Method | Path | Permission | Change | Rule |
|---|---|---|---|---|
| POST | `/api/app/purchase/po` | `purchase:po:<category>:write` | `po_date` in the body is accepted and ignored. The server sets `po_date` = the Asia/Jakarta day of the insert time | BR1, AB1 |
| PUT | `/api/app/purchase/po/:slug` | `purchase:po:<category>:write` | `po_date` in the body is accepted and ignored. The stored `po_date` stays | BR2, AB1 |
| PATCH | `/api/app/purchase/po/:slug/financials` | `purchase:po:<category>:write` | No `po_date` field today; unchanged | BR2 |
| POST | submit, bulk submit, approve (`approval.route.ts`) | existing order and approve keys | No WO month check | BR4 |
| PATCH | `/api/app/purchase/po/:slug/amend` (`Ubah PO`) | `purchase:po:<category>:amend` | No WO month check; the "not after the current business month" check stays (422 on `po_date`) | BR3, BR4, BR5 |
| POST | split, merge, move, supplier change (existing routes) | existing keys | No WO month check; a new draft copies the origin `po_date` | BR4, BR8 |
| POST | Recommendation approval (`recommendation-approval` routes) | existing keys | A new Draft PO gets `po_date` = the Asia/Jakarta day of the insert time | BR1 |
| GET | `/api/app/purchase/po/:slug` | `purchase:po:<category>:read` | `created_at` is already in the response; `po_date_rule` is always `{ kind: "UP_TO_MONTH", month, year }` of the current business month | BR5, BR6 |

## Error cases

| Case | Status | Field | Message | Rule |
|---|---|---|---|---|
| `Ubah PO` with a PO date in a month after the current business month | 422 | `po_date` | "Tanggal PO tidak boleh di bulan setelah bulan berjalan" | BR5 |
| Any action on a PO date outside the WO month | none (accepted) | – | – | BR4 |

The 422 "Tanggal PO harus di bulan WO (<bulan>)" is removed.

## Contract changes

- `draftFields.po_date` (`packages/shared/src/purchase/po/po-draft.schema.ts:71`, the create and replace request) and
  `RequestPurchaseOrderSchema.po_date` (`packages/shared/src/purchase/po/po.schema.ts:250`) stay optional. Its comment marks it
  deprecated: accepted and ignored by the draft create and replace, as `destination_warehouse_slug` is (`po.schema.ts:248`).
  No client gets a new 400 (H06, additive only). The create and replace controllers pass `po_date: undefined` to the
  service, so a client value never reaches the column (S10, AB1).
- `PurchaseOrderDateRuleSchema` keeps both kinds; the server sends only `UP_TO_MONTH` (response compatibility, H06).
- `resolvePurchaseOrderDateRule` and `addToPoDefaultDate` (`packages/shared/src/purchase/po/po-date-rule.ts`) lose their WO month
  branch or their last caller; the plan names the removal.
- The response shape does not change.
