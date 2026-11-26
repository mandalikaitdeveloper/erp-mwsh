# Purchase — PO month and PO number edit — API

Status: implemented on the feature branch ([plan](../../../plans/2026-11-25-po-number-edit.md)).

Base path: `/api/app/purchase/po`. Contract: `packages/shared/src/purchase/po/` (`po.schema.ts`,
`amend/amend.schema.ts`), integration contract in `packages/shared/src/` of the integration
purchase order. Every change is additive (H06): no field is removed or renamed.

## Endpoints

| Method | Path | Change | Permission | Rules |
|---|---|---|---|---|
| `PATCH` | `/:slug/amend` | Request adds optional `po_date` and optional `po_number` (manual). Response unchanged (PO detail) | `purchase:po:<category>:amend` (existing) | BR6–BR14 |
| `GET` | `/:slug` | Response adds `number_change_block`, `po_date_rule`, `retired_po_numbers`; the `AMENDED` timeline entry may carry `po_date` and `po_number` on both sides | `purchase:po:<category>:read` (existing) | BR2, BR3, BR6, BR11, BR12 |
| `POST` | `/` (draft create) | No contract change; 422 on `po_date` for BR2, BR3 | `write` (existing) | BR2, BR3 |
| `PUT` | `/:slug` (draft replace) | No contract change; 422 on `po_date` for BR2, BR3 | `write` (existing) | BR2, BR3 |
| `POST` | `/:slug/submit`, `/:slug/approve` | No contract change; 422 for BR2, BR3 on a draft that breaks the rule | existing | BR2, BR3 |
| `POST` | `/candidates/<fragrance\|general/local\|general/import>/:rm_slug/add-to-draft` | No contract change; the new draft date follows BR4, the merge follows BR5 | existing | BR4, BR5 |
| `GET` | `/api/integration/v1/purchase-orders/:po_number` | A retired number returns the PO with its current `po_number`. The v1 response shape does not change (strict schema, H06) | existing integration scopes | BR11 |
| `GET` | `/api/integration/v1/purchase-orders` | No change. A renumbered PO has a new `updated_at`, so a sync by `updated_at` sees it | existing integration scopes | BR11 |

## Request: `PATCH /:slug/amend` (new fields)

| Field | Type | Rule |
|---|---|---|
| `po_date` | `zDate`, optional | The new PO date. Counts as a change for "Minimal satu perubahan wajib diisi" |
| `po_number` | string, optional | Manual number. Shared schema `ManualPurchaseOrderNumberSchema` checks the format `PO-YYYYMM-NNNNNN`, `NNNNNN` 000001–999999 ([po-number-six-digits](../po-number-six-digits/api.md)); a wrong format is 400 at the route. The service checks that `YYYYMM` equals the month of the new (or current) PO date, and that no current or retired number has the value |

Existing fields stay: `expected_version` (BR14) and `reason` (BR12, max 500). A request with only
`po_date` or only `po_number` is valid.

Behavior:

| Sent | PO date month changes | Result |
|---|---|---|
| `po_date` only | yes | Next number of the new month (BR8); old number retired (BR11) |
| `po_date` only | no | Number unchanged (BR9) |
| `po_number` (with or without `po_date`) | either | Manual number (BR10); old number retired |
| `po_date` and `po_number` equal to the stored values | — | 422 "Tidak ada perubahan" when no other amend field changes (BR14) |

## Response additions: `GET /:slug`

| Field | Type | Meaning |
|---|---|---|
| `number_change_block` | `"STATUS" \| "HAS_RECEIPT" \| "HAS_QC_INCOMING" \| null` | Why the date and number cannot change now (BR6); `null` = allowed. UX only; the PATCH checks again |
| `po_date_rule` | `{ kind: "WO_MONTH", month, year } \| { kind: "UP_TO_MONTH", month, year }` | The allowed range of the PO date (BR2, BR3), from the shared rule function. `UP_TO_MONTH` carries the current business month |
| `retired_po_numbers` | `string[]` | Retired numbers of this PO, oldest first (BR11) |

The amend audit side (`PurchaseOrderAmendAuditSchema`) adds optional `po_date` and `po_number`.
A side has them only when they changed.

## Shared rule function

`@erp/shared` exports one pure function that the API and the web app both use (DRY):
`resolvePurchaseOrderDateRule(woMonths, currentPeriodMonth)` → `WO_MONTH` when `woMonths` has
exactly one month, otherwise `UP_TO_MONTH` (BR2, BR3). It also exports the number format schema
for `po_number` and the Add To PO default date function (BR4). Business month comes from
`currentPeriodMonth` (`packages/shared/src/lib/period-month.ts`).

## Error cases

| Case | Status | Field | Message |
|---|---|---|---|
| Draft `po_date` outside the WO month | 422 | `po_date` | "Tanggal PO harus di bulan WO (<Bulan YYYY>)" |
| Free PO `po_date` after the current month | 422 | `po_date` | "Tanggal PO tidak boleh di bulan setelah bulan berjalan" |
| Date or number change on a blocked PO | 422 | `po_date` or `po_number` | The blocked text of `ui.md` |
| Manual number format or month mismatch | 400 (route schema) / 422 (service) | `po_number` | "Format nomor PO: PO-YYYYMM-NNNNNN" / "Bulan nomor PO harus sama dengan bulan Tanggal PO" |
| Manual number taken (current or retired) | 409 | `po_number` | "Nomor PO sudah dipakai" |
| BR13 active PO in the target month | 422 | `po_date` | Existing BR-1 message, naming the other PO |
| Sequence over 999999 | 409 | — | "Nomor dokumen bulan ini sudah melebihi batas (999999)" ([po-number-six-digits](../po-number-six-digits/README.md) BR3) |
| Stale version | 409 | — | Existing stale message |
| No amend key of the category | 403 | — | Existing |

## Contract changes

All additive: two optional request fields, three app response fields (the app schema is not
strict, and the web app changes in the same branch), two optional audit fields, and the shared
rule functions. The integration v1 response shape does not change (H06, design session r1). No permission key. Integration
clients that ignore unknown fields keep working.
