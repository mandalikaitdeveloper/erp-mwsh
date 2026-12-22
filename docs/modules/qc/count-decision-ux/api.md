# QC Incoming — count and decision entry, attachment preview — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/incoming/`,
`packages/shared/src/qc/attachment/`) and the route files in
`apps/api/src/modules/application/qc/` (`incoming/`, `attachment/`). This file lists the changed
endpoints, permissions, and error cases. It does not copy Zod fields. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`.

No new endpoint. No permission key change. No `schema.prisma` change. One migration relaxes the
database CHECK `qc_counts_reason_check` so it matches BR5 (README → SOP decisions).

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/qc/incoming/:slug/counts` | Refuses a lot with an active count (BR7). Requires a reason only when the actual quantity differs from the reference quantity (BR5) | `qc:incoming:count` + PO category receive (unchanged) | 201 | 409 `QC_LOT_ALREADY_COUNTED` (counted lot, new), 422 `VALIDATION_ERROR` (reason, moved to the service; same status as today), existing 400/401/403/404/409/422 | implemented |
| POST | `/api/app/qc/incoming/:slug/corrections` | Route gate `requireAnyPerm(qc:incoming:correct, qc:incoming:count)`; the service checks per kind (BR15): COUNT → `qc:incoming:count` + category receive; RECEIVE → `qc:incoming:correct` + category reverse; DECISION → `qc:incoming:correct`. A COUNT correction may carry `count_items` with exactly one replacement count for the lot of the source count (BR12). Reversal and replacement run in one transaction | `qc:incoming:correct` + PO category reverse (unchanged) | 201 | 422 `VALIDATION_ERROR` (replacement for another lot, more than one item, or with RECEIVE or DECISION; a replacement row breaks BR5 or BR14), existing 400/401/403/404/409 | implemented |
| GET | `/api/app/qc/attachment/:owner_type/:owner_slug/:attachment_slug/download` | New query `disposition` (BR11) | owner read key (`qc:incoming:read`, `qc:issue:read`, `qc:handover:read`) + Purchase category read of every PO behind the owner (unchanged) | 200 | 422 `VALIDATION_ERROR` (bad `disposition`, new), existing 401/403/404/422 | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## Count request rules

| Rule | Where | Change |
|---|---|---|
| `matches_sj = true` → no `actual_qty` | shared validator | unchanged |
| `matches_sj = false` → `actual_qty` required | shared validator | unchanged |
| `matches_sj = false` → `reason` required | shared validator → service | **moved**: the service requires `reason` only when `actual_qty` ≠ reference quantity (item `sj_qty` when the item has one lot, else lot `received_qty`). It throws a `ValidationError` (422 `VALIDATION_ERROR`) with details on the path `count_items.<n>.reason` and the message "Alasan selisih wajib diisi", the same status and path as today's validator issue |
| Lot has an active count (`counted_at` not null) → refuse | service, inside the transaction after the lot lock | **new**: 409 `QC_LOT_ALREADY_COUNTED` (D12), "Lot <lot_code> sudah dihitung. Koreksi hitung terakhir untuk menghitung ulang." |
| Downstream (decision, issue, loan, handover) → refuse | service | unchanged; with the new rule it applies only to a lot whose last count was corrected |

The recount check runs after the version checks and before the downstream check. A stale
request still gets 409 `STALE_VERSION` first; a fresh request for a counted lot gets
`QC_LOT_ALREADY_COUNTED`. Idempotent replay of an earlier accepted request still returns its
stored result (the replay check runs before the transaction).

## Over-receipt reason (BR14)

The over-receipt guard of a count keeps its 400 `QC_QUANTITY_MISMATCH` for "no remainder" and "over the
10% tolerance". A missing over-receipt reason becomes 422 `VALIDATION_ERROR` with one detail per required row
without a reason (BR16: the excess rows of the item, a row whose new quantity is above the lot quantity before
this count; when the item has none, its last row in the request with a positive coverage change): path `count_items.<n>.over_receipt_reason`, message "Alasan kelebihan terhadap sisa PO
wajib diisi". The same check runs for the replacement of a Koreksi Hitung.

## Koreksi Hitung request (BR12, BR13)

Body of `POST …/corrections` with `correction_kind: COUNT`: the existing fields (`expected_version`,
`expected_po_version`, `idempotency_key`, `source_event_slug`, `reason`) plus an optional `count_items` of
exactly one row in the shape of a count row (`lot_slug`, `expected_lot_version`, `matches_sj`, `actual_qty`,
`reason`, `over_receipt_reason`). The service: lock as today, reverse the source count, then run the count
checks and postings of `recordCounts` for the replacement on the unlocked-again lot, then one result. Any
refusal rolls back both steps. The idempotency request hash includes the replacement row (all its fields), so
the same key with another replacement gets 409 `IDEMPOTENCY_CONFLICT` (S11). The web app sends the replacement `reason` equal to the correction `reason`
when the result differs from the reference (BR13).

## Download query

| Param | Values | Default |
|---|---|---|
| `disposition` | `inline`, `attachment` | `inline` |

The service writes `Content-Disposition: <disposition>; filename*=UTF-8''<encoded original_name>`
into the signed URL. Only the enum value reaches the header (AB5). The response shape
(`url`, `expires_at`) does not change.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `QC_LOT_ALREADY_COUNTED` | A count names a lot with an active count | implemented |
| 422 | `VALIDATION_ERROR` | A count with `actual_qty` ≠ reference and no `reason` (details path `count_items.<n>.reason`) | implemented (moved from the shared validator; status unchanged) |
| 422 | `VALIDATION_ERROR` | `disposition` is not `inline` or `attachment` | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-23 | Correction request: optional `count_items` (one replacement) for `correction_kind` COUNT; refused with other kinds or another lot | no: optional and additive | [plan](../../../plans/2026-11-23-qc-count-decision-ux.md) (change 2) |
| 2026-11-23 | A missing over-receipt reason on a count: 400 `QC_QUANTITY_MISMATCH` → 422 `VALIDATION_ERROR` with details | behavior change of one error: the only in-repo caller is the web count dialog, which maps the details to the field | [plan](../../../plans/2026-11-23-qc-count-decision-ux.md) (change 2) |
| 2026-11-23 | `validateQCIncomingRequest` no longer requires `reason` on a count with `matches_sj = false`; the service checks it against the reference quantity | no: it accepts more requests; every request valid before stays valid | [plan](../../../plans/2026-11-23-qc-count-decision-ux.md) |
| 2026-11-23 | New `QueryQCAttachmentDownloadSchema` with optional `disposition` enum | no: optional, default keeps today's behavior | [plan](../../../plans/2026-11-23-qc-count-decision-ux.md) |
| 2026-11-23 | `POST …/counts` refuses a counted lot | behavior change, not a shape change: a recount request that passed before now gets 409 `QC_LOT_ALREADY_COUNTED`. The only in-repo caller is the web count dialog, which stops offering counted lots | [plan](../../../plans/2026-11-23-qc-count-decision-ux.md) |
