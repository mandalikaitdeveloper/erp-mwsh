# PO number format per PO category — API

Status: implemented ([plan](../../../plans/2026-12-02-po-number-format.md))

Base path: `/api/app/purchase/po`. Contract: `packages/shared/src/purchase/po/`. No new endpoint
and no new permission key.

## Changed endpoints

| Method | Path | Change | Permission (unchanged) | Consumer | Rules | Status |
|---|---|---|---|---|---|---|
| `POST` | `/:slug/approve` | The issued `po_number` has the format of the PO category. New 409 cases: no fragrance prefix, sequence exhausted | Category `approve` key. For a new attempt: the PO is `PENDING_APPROVAL` (`approval.service.ts:282`), and the creator and the submitter cannot approve (`:284-292`). A replay returns the first response whatever the status | `ui.md` → approve and submit controls | BR1–BR6, BR8 | implemented |
| `POST` | `/:slug/submit` | With the PO approval off, it issues the number in the same way | Category `order` key, checked before the replay (`approval.service.ts:131`). For a new attempt: the PO is `DRAFT` (`:138`), and with the PO approval off the `publish` key (`:147`). A replay returns the first response whatever the status and the `publish` key | `ui.md` → approve and submit controls | BR1–BR6, BR8 | implemented |
| `PATCH` | `/:slug/amend` | The request field `po_number` is removed. New optional field `po_number_change`, new required field `idempotency_key`. A date change gives the number of BR9 or BR10 | `purchase:po:<category>:amend` | `ui.md` → sheet "Ubah PO" | BR9–BR15, BR17 | implemented |
| `GET` | `/:slug` | The response adds `number_series` | Category `read` key | `ui.md` → header and sheet | BR2, BR7, BR8 | implemented |

## Unchanged endpoints that this change relies on

| Method | Path | Why it matters | Permission (unchanged) | Consumer | Status |
|---|---|---|---|---|---|
| `GET` | `/` (PO list) | `sort_by=po_number` keeps the stored sort key `po_number_sort` (ASSUMPTION A4). A new number is its own sort key. The list rows do not carry `number_series` | Category `read` key | Existing PO list table (`apps/web/src/features/purchase/po/components/po-list-table.tsx`) | unchanged |
| `GET` | `/api/integration/v1/purchase-orders/:po_number` | A new number and a retired number resolve as today (`integration/purchase-order/purchase-order.service.ts:125-136`); the v1 shape does not change | Integration scope `integration:purchase-order:<fragrance\|import\|local>:read` (`packages/shared/src/integration/scope.ts:20-22`) | QC app (external integration client; it reads `po_number` as text of up to 20 characters) | unchanged |

## Request: `PATCH /:slug/amend`

| Field | Type | Rule |
|---|---|---|
| `po_number` | removed | The request schema is strict (`packages/shared/src/purchase/po/amend/amend.schema.ts:68`), so a request with this key gets 400 (AC29, AB7). The server alone builds a number (S10) |
| `idempotency_key` | UUID, required | BR17. Scope: the PO, the action `amend`, and the actor. The hash covers every other field of the body |
| `po_number_change` | optional; one of two strict objects, told apart by `mode` | Counts as a change for "Minimal satu perubahan wajib diisi" |
| `po_number_change` = `{ mode: "AUTOMATIC" }` | no other field | BR12. Valid only without a PO date change (AC41). 422 when the stored number is a conforming number (AC26) |
| `po_number_change` = `{ mode: "MANUAL", sequence }` | `sequence`: text of exactly 3 digits, `001`–`999` | BR13. The server builds the number from the prefix of the PO, the new PO date, and `sequence` |

`po_date`, `expected_version`, and `reason` stay as they are. The UI reads `version` and
`category` from the existing detail response (`packages/shared/src/purchase/po/po.schema.ts:522-537`).

Validation paths (400 `VALIDATION_ERROR`; the route validates with status 400,
`amend/amend.route.ts:15`):

| Input | Issue path |
|---|---|
| Unknown root key, for example `po_number` | the root (`[]`, issue `unrecognized_keys`) |
| Unknown key inside `po_number_change` | `["po_number_change"]` |
| Unknown or missing `mode` (discriminated union) | `["po_number_change", "mode"]` |
| No `idempotency_key` | `["idempotency_key"]` |
| `sequence` not 3 digits `001`–`999` | `["po_number_change", "sequence"]` |

The service reads `po_date` and `expected_delivery_date` as their UTC day, the day that Postgres stores.
A timestamp on the stored day is no change (CODE be r1 BC-1).

The number that a valid request gives:

| `po_number_change` | PO date | Prefix kind | Result |
|---|---|---|---|
| `MANUAL` | same or new | any | The built number (BR13). 409 when another PO holds that value in the same prefix and sequence period, or when the built number is a retired number of this PO (BR14). The automatic sequence does not move (BR5). A built number equal to the current number is no number change (BR11) |
| `AUTOMATIC` | same | any | The next automatic number of the prefix and sequence period of the PO date (BR12) |
| `AUTOMATIC` | new | any | 422 (AC41) |
| not sent | same day | any | The number does not change (BR11) |
| not sent | another day | `POI`, `POL` | The next automatic number of the prefix on the new PO date (BR9) |
| not sent | another day, same year | fragrance | The stored sequence value with the new date, or the next automatic number of the year in the three cases of BR10 |
| not sent | another year | fragrance | The next automatic number of the prefix in the year of the new PO date (BR10) |

Every row that changes the number retires the old number (the registry trigger, unchanged). A
repeat with the same `idempotency_key` and body returns the first response and writes no second
activity log (BR17; the pattern of `approval.controller.ts:16-29`).

## Response addition: `GET /:slug`

| Field | Type | Meaning |
|---|---|---|
| `number_series` | `{ prefix, format } \| null` | The number prefix of this PO and its format name (`GENERAL` or `FRAGRANCE`). Null when the PO category is `FRAGRANCE` and the deployment has no fragrance prefix (BR8). The web app builds the previews of `ui.md` from it. UX only; the server builds the saved number |

The field stays optional (`nullable` and `optional`) for good. The same response schema parses
the list rows (`purchase/internal/purchase-order.mapper.shared.ts:428-431`) and the stored replay
snapshots of approve and submit (`purchase/internal/purchase-request-replay.shared.ts:79-88`). The list rows
never carry the field. Snapshots stored before the release do not carry it and must still parse
(H06, DESIGN r2 F1, AC69). Snapshots stored after the release carry it, because they are built
from the detail (`finishDecision`, `approval.service.ts:113-117`). The detail always fills it. The
app response schema is not strict, so the field is additive.
The fields `number_change_block`, `po_date_rule`, and `retired_po_numbers` already exist
([po-number-edit/api.md](../po-number-edit/api.md)).

## Shared functions (`@erp/shared`, one new file in `purchase/po/`)

Pure functions that the API and the web app both use (DRY; the pattern of `po-date-rule.ts`):

| Function | Purpose | Rule |
|---|---|---|
| Build a number | From a series (prefix, format), a PO date, and a sequence value → `POL20261126001` or `FOM26112026-028` | BR3, BR4 |
| Preview text | From a series and a PO date → `POL20261126` or `FOM26112026-` (the fixed part) | `ui.md` |
| Parse a number | A stored number → prefix, format, date, series key, sequence value, suffix; or "no series form". The grammar is in [data.md](data.md#number-grammar) | BR5, BR10, BR14, AC54 |
| Conforming check | A stored number, a series, and a PO date → true or false | BR12 |

The same file holds the request schema of `po_number_change` and the schema of `number_series`.
`ManualPurchaseOrderNumberSchema` and `purchaseOrderNumberYyyymm` of `po-date-rule.ts` have no
user after this change; the plan removes them. `PurchaseOrderNumberSchema` (any stored number,
1–20 characters) stays for the amend audit (BR16).

## Error cases (new and changed rows)

| Case | Status | Code | Field path | Message |
|---|---|---|---|---|
| A body that fails the request schema | 400 | `VALIDATION_ERROR` | see "Validation paths" | "Urutan nomor PO: 3 digit, 001–999" for `sequence` |
| `AUTOMATIC` on a conforming number | 422 | `VALIDATION_ERROR` | `po_number_change` | "Nomor PO sudah sesuai format" |
| `AUTOMATIC` with a changed PO date | 422 | `VALIDATION_ERROR` | `po_number_change` | "Format baru hanya bisa dipilih tanpa mengubah Tanggal PO" |
| Manual value held by another PO, or the built number is a retired number of this PO | 409 | `PURCHASE_ORDER_NUMBER_TAKEN` (existing) | `po_number_change.sequence` | "Nomor PO sudah dipakai" |
| An automatic number hits the guard (only a direct SQL writer that skips the sequence lock can cause it) | 409 | `PURCHASE_ORDER_NUMBER_TAKEN` | none | "Nomor PO sudah dipakai"; a retry takes the next value |
| No free value from the last automatic value plus 1 to 999, `POI` or `POL` (BR6) | 409 | `PURCHASE_ORDER_NUMBER_EXHAUSTED` | none | "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain." |
| No free value from the last automatic value plus 1 to 999, fragrance (BR6) | 409 | `PURCHASE_ORDER_NUMBER_EXHAUSTED` | none | "Urutan nomor PO fragrance tahun ini sudah habis (maksimal 999). Hubungi administrator sistem." |
| `FRAGRANCE` PO needs a number and the deployment has no fragrance prefix | 409 | `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` | none | "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." |
| The same `idempotency_key` with another body | 409 | `IDEMPOTENCY_CONFLICT` (existing) | none | existing message |
| Date or number change on a blocked PO | 422 | existing | `po_date` or `po_number_change` | The existing blocked text |
| A `po_date` or `expected_delivery_date` timestamp whose UTC day the date boundary cannot hold (a year below 100) | 422 | `VALIDATION_ERROR` | `po_date` or `expected_delivery_date` | "Tanggal tidak valid" |
| The sequence row disappears during the lock wait (only a direct SQL delete) | 409 | `CONFLICT` | none | "Urutan nomor PO berubah saat dikunci. Coba simpan lagi." |
| Stale version | 409 | `STALE_PURCHASE_ORDER_VERSION` (existing) | none | existing |
| No amend key of the category | 403 | existing | none | existing |

The rows "Format nomor PO: PO-YYYYMM-NNNNNN", "Bulan nomor PO harus sama dengan bulan Tanggal PO",
and "Nomor dokumen bulan ini sudah melebihi batas (999999)" no longer occur for PO numbers. The
Purchase receipt number keeps its own exhausted message.

## Configuration

| Name | Value | Rule |
|---|---|---|
| `PURCHASE_FRAGRANCE_PO_PREFIX` (API environment, `apps/api/src/config/env.ts`) | Empty (default), or 3 uppercase letters other than `POI` and `POL` | BR7. Another value stops the API start (AC14). Empty means "no fragrance prefix" (BR8). The web app reads no such value; it gets `number_series` |

## Contract changes

- Breaking for the amend request: `po_number` is removed; `po_number_change` and a required
  `idempotency_key` are added (H06). The web app changes in the same branch, and the API and the
  web app ship in one release. During the switch, an older web build gets 400 from the new API on
  every amend (no `idempotency_key`), and a new web build gets 400 from an older API (unknown
  `idempotency_key`). Each clears with the reload after the release. The start bundle tells the user.
- Approve and submit: no contract change. Their replay by `idempotency_key` stays as it is; their
  dialogs adopt the outcome layer (`ui.md`, user Q24).
- Additive for the detail response: `number_series`.
- The integration API v1 does not change.
- No permission key changes.
