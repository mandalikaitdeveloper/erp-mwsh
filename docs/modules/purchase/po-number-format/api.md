# PO number format per PO category — API

Status: planned (plan pending)

Base path: `/api/app/purchase/po`. Contract: `packages/shared/src/purchase/po/`. No new endpoint
and no new permission key. Consumers: the `Elements` rows of [ui.md](ui.md); the QC app for the
integration row (external; it reads `po_number` as text of up to 20 characters).

## Changed endpoints

| Method | Path | Change | Permission (unchanged) | Rules |
|---|---|---|---|---|
| `POST` | `/:slug/approve` | The issued `po_number` has the format of the PO category. New 409 cases: no fragrance prefix, sequence exhausted | Category `approve` key | BR1–BR6, BR8 |
| `POST` | `/:slug/submit` | With the PO approval off, it issues the number in the same way | Category `order` key | BR1–BR6, BR8 |
| `PATCH` | `/:slug/amend` | The request field `po_number` is removed. New optional field `po_number_change`. A date change gives the number of BR9 or BR10 | `purchase:po:<category>:amend` | BR9–BR15 |
| `GET` | `/:slug` | The response adds `number_series` | Category `read` key | BR2, BR7, BR8 |
| `GET` | `/api/integration/v1/purchase-orders/:po_number` | No change. A new number and a retired number resolve as today | Existing integration scopes | BR16 |

## Request: `PATCH /:slug/amend`

| Field | Type | Rule |
|---|---|---|
| `po_number` | removed | The request schema is strict (`packages/shared/src/purchase/po/amend/amend.schema.ts:65`), so a request with this key gets 400 (AC29, AB7). The server alone builds a number (S10) |
| `po_number_change` | optional object, one of two modes | Counts as a change for "Minimal satu perubahan wajib diisi" |
| `po_number_change.mode` = `AUTOMATIC` | no other field | The request for the format of the PO (BR12). 422 when the stored number is a conforming number |
| `po_number_change.mode` = `MANUAL`, `sequence` | `sequence`: text of exactly 3 digits, `001`–`999` | The manual sequence value (BR13). A wrong form is 400 at the route |

`po_date`, `expected_version`, and `reason` stay as they are.

The number that a valid request gives:

| `po_number_change` | PO date | Prefix kind | Result |
|---|---|---|---|
| `MANUAL` | same or new | any | The number built from the prefix of the PO, the new PO date, and `sequence` (BR13). 409 when another PO holds that value in the same prefix and sequence period (BR14). The automatic sequence does not move (BR5) |
| `AUTOMATIC` | same or new | any | The next automatic number of the prefix and the sequence period of the new PO date (BR12) |
| not sent | same day | any | The number does not change (BR11) |
| not sent | another day | `POI`, `POL` | The next automatic number of the prefix on the new PO date (BR9) |
| not sent | another day, same year | fragrance, stored number in the fragrance format of that prefix | The stored sequence value with the new date (BR10). When that text is a retired number of this PO: the next automatic number of the year (ASSUMPTION A6) |
| not sent | another day | fragrance, other cases | The next automatic number of the prefix in the year of the new PO date (BR10) |

Every row that changes the number retires the old number (the registry trigger, unchanged).

## Response addition: `GET /:slug`

| Field | Type | Meaning |
|---|---|---|
| `number_series` | `{ prefix, format } \| null`, optional | The number prefix of this PO and its format name (`GENERAL` or `FRAGRANCE`). Null when the PO category is `FRAGRANCE` and the deployment has no fragrance prefix (BR8). The web app builds the previews of `ui.md` from it. UX only; the server builds the saved number |

The app response schema is not strict, so the field is additive (H06). The fields
`number_change_block`, `po_date_rule`, and `retired_po_numbers` that `ui.md` names already exist
([po-number-edit/api.md](../po-number-edit/api.md)). The PO list (`GET /`) does not change:
`sort_by=po_number` keeps the stored sort key (ASSUMPTION A4).

## Shared functions (`@erp/shared`, one new file in `purchase/po/`)

Pure functions that the API and the web app both use (DRY; the pattern of `po-date-rule.ts`):

| Function | Purpose | Rule |
|---|---|---|
| Build a number | From a series (prefix, format), a PO date, and a sequence value → `POL20261126001` or `FOM26112026-028` | BR3, BR4 |
| Preview text | From a series and a PO date → `POL20261126` or `FOM26112026-` (the fixed part) | `ui.md` |
| Parse a number | A stored number → prefix, format, date, sequence period, sequence value, suffix; or "no series form" | BR5, BR10, BR14 |
| Conforming check | A stored number, a series, and a PO date → true or false | BR12 |

The same file holds the request schema of `po_number_change` and the schema of `number_series`.
`ManualPurchaseOrderNumberSchema` and `purchaseOrderNumberYyyymm` of `po-date-rule.ts` have no
user after this change; the plan removes them. `PurchaseOrderNumberSchema` (any stored number,
1–20 characters) stays for the amend audit (BR16).

## Error cases (new and changed rows)

| Case | Status | Code | Field | Message |
|---|---|---|---|---|
| Request with `po_number`, or a `sequence` that is not 3 digits `001`–`999` | 400 | `VALIDATION_ERROR` | `po_number` or `po_number_change` | "Urutan nomor PO: 3 digit, 001–999" for the sequence |
| `AUTOMATIC` on a conforming number | 422 | `VALIDATION_ERROR` | `po_number_change` | "Nomor PO sudah sesuai format" |
| Manual value held by another PO (current or retired), same prefix and sequence period | 409 | `PURCHASE_ORDER_NUMBER_TAKEN` (existing) | `po_number_change` | "Nomor PO sudah dipakai" |
| No free value up to 999, `POI` or `POL` | 409 | `PURCHASE_ORDER_NUMBER_EXHAUSTED` | — | "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain." |
| No free value up to 999, fragrance | 409 | `PURCHASE_ORDER_NUMBER_EXHAUSTED` | — | "Urutan nomor PO fragrance tahun ini sudah habis (maksimal 999). Hubungi administrator sistem." |
| `FRAGRANCE` PO needs a number and the deployment has no fragrance prefix | 409 | `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` | — | "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." |
| Date or number change on a blocked PO | 422 | existing | `po_date` or `po_number_change` | The existing blocked text |
| Stale version; no amend key of the category | 409; 403 | existing | — | existing |

The old rows "Format nomor PO: PO-YYYYMM-NNNNNN", "Bulan nomor PO harus sama dengan bulan Tanggal
PO", and "Nomor dokumen bulan ini sudah melebihi batas (999999)" for PO numbers no longer occur.
The Purchase receipt number keeps its own exhausted message.

## Configuration

| Name | Value | Rule |
|---|---|---|
| `PURCHASE_FRAGRANCE_PO_PREFIX` (API environment, `apps/api/src/config/env.ts`) | Empty (default), or 3 uppercase letters other than `POI` and `POL` | BR7. Another value stops the API start (AC14). Empty means "no fragrance prefix" (BR8). The web app reads no such value; it gets `number_series` |

## Contract changes

- Breaking for the amend request: `po_number` is removed and `po_number_change` is added (H06).
  The web app changes in the same branch. An older web build that sends a manual `po_number` gets
  400; its other amend fields keep working. The start bundle tells the user.
- Additive for the detail response: `number_series`.
- The integration API v1 does not change.
- No permission key changes.
