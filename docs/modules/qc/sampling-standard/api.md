# QC sampling standard — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/qc/sampling-standard/`, and `packages/shared/src/qc/incoming/` for the
delta) and the route files in `apps/api/src/modules/application/qc/`. This file lists endpoints,
permissions, and error cases. It does not copy Zod fields. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`.

Base path: `/api/app/qc/sampling-standard`. Every endpoint answers 401 without a token and 403
without its key.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/qc/sampling-standard` | List of versions, paged (D10). The draft first, then published versions by number, newest first | `qc:incoming:read` | 200 | 401, 403, 422 | planned |
| POST | `/api/app/qc/sampling-standard` | Create the draft as a copy, or from the built-in template when no version is published (BR3, BR15). Body: `idempotency_key` | `qc:sampling-standard:manage` | 201; replay 200 | 401, 403, 409, 413, 422 | planned |
| GET | `/api/app/qc/sampling-standard/:slug` | One version with its ranges and cells. A draft is readable too (BR14) | `qc:incoming:read` | 200 | 401, 403, 404 | planned |
| PUT | `/api/app/qc/sampling-standard/:slug` | Replace the whole draft. Body: the fields of BR1, the ranges, the cells, `expected_version`, `idempotency_key` | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409, 413, 422 | planned |
| POST | `/api/app/qc/sampling-standard/:slug/publish` | Publish the stored draft. Body: `expected_version`, `idempotency_key` | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409, 413, 422 | planned |
| DELETE | `/api/app/qc/sampling-standard/:slug` | Delete the draft. Query: `expected_version`, `idempotency_key` | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409, 422 | planned |
| GET | `/api/app/qc/incoming/:slug` (existing) | Additive: the detail gets an optional `sampling_standard`, each lot and each decision gets an optional `sampling_plan` | `qc:incoming:read` + PO category grant (unchanged) | 200 | unchanged | planned |
| POST | `/api/app/qc/incoming/:slug/decisions` (existing) | Additive: the optional request field `sampling_standard_slug` (BR12). The server stores the plan of each decided lot in the same transaction (S10) | `qc:incoming:decide` + PO category grant (unchanged) | 201; replay 200 (unchanged) | unchanged, plus 409 `SAMPLING_STANDARD_CHANGED` | planned |

Consumers (`module-documentation` rule 2): every endpoint has an `Elements` row in `ui.md`. The
list header reads the list with `status=DRAFT&take=1` to know that a draft exists.

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1, take 1–100, and `page × take` ≤ 10,000 (`withListWindow`, `packages/shared/src/lib/boundary.ts:74`) | 1, 20 |
| `status` | `DRAFT`, `PUBLISHED` | all |

The answer is the canonical `PaginatedResponse` (D10). The order is fixed, with `id` as the last
tie-break. The list has no `sortBy` (D05: no dynamic sort column).

## Version response

The list row and the detail share the version fields. Both carry:

- `is_active`: the server computes it (BR6). A draft is never active. The page does not derive it.
- `version` (the row version for `expected_version`), `status`, `version_number` (empty on a draft).
- `created_at`, `created_by`, `published_at`, `published_by`. The actor fields are text, as
  `created_by` of the Incoming response (`packages/shared/src/qc/incoming/incoming.schema.ts:227`).

The detail adds the ranges. Each cell carries `sample_size`, `ac`, and `re` (the server sends
Re = Ac + 1). A write answer is the detail plus `replayed`.

## Request bounds (S06, S22)

| Part | Bound |
|---|---|
| Body of `POST` create, `PUT`, and publish | `bodyLimit` 64 KiB before validation → 413 `PAYLOAD_TOO_LARGE` |
| `ranges` | 1 to 50 rows |
| `cells` of a range | exactly seven, one per level, no level twice |
| `lot_min`, `lot_max` | whole, 1 to 1,000,000,000 |
| `sample_size`, `ac` | whole; 1 ≤ `sample_size` ≤ 1,000,000; 0 ≤ `ac` < `sample_size` (BR5) |
| `aql` | above 0, at most 1,000 |
| `full_inspection_limit` | whole, 0 to 1,000,000 |
| `document_code`, `revision`, `basis`, `notes` | at most 50, 20, 200, and 1,000 characters |

The request log keeps the validated body, as for every route
(`apps/api/src/middleware/request.logger.ts:38`). "Catatan" is a note about the standard. It holds
no personal data, so this change adds no log rule.

## Sampling plan in the Incoming detail

The detail field `sampling_standard` names the active version of this read (slug, number,
document code, revision). It is null when no version is active. The decision dialog sends its
slug back as `sampling_standard_slug`.

The lot field `sampling_plan` is a discriminated union on its state (G12):

| State | Carries | Rule |
|---|---|---|
| applicable | the version (slug, number, document code, revision), `level`, the range, `lot_qty`, the provisional mark, the cell values `cell_sample_size` and `cell_ac`, the result `sample_size`, `ac`, `re`, and `full_inspection` (empty, `LIMIT`, or `LOT_NOT_ABOVE_SAMPLE`) | BR8–BR11 |
| not applicable | one reason: `UNIT_NOT_PCS`, `QTY_NOT_WHOLE`, `QTY_ABOVE_LIMIT`, or `NO_ACTIVE_STANDARD` | BR7, BR13 |

The server decides the state of a lot in this fixed order. The first row that fits wins:

| # | Condition | `sampling_plan` |
|---|---|---|
| 1 | The lot has no HOLD quantity (decided, counted as 0, or its receipt corrected to 0) | the plan stored with its latest decision that is not corrected; absent when no such plan exists |
| 2 | The effective unit is empty or is not `PCS` (BR7) | not applicable, `UNIT_NOT_PCS` |
| 3 | The lot quantity is not a whole number | not applicable, `QTY_NOT_WHOLE` |
| 4 | The lot quantity is above 999,999,999,999 | not applicable, `QTY_ABOVE_LIMIT` |
| 5 | No version is active | not applicable, `NO_ACTIVE_STANDARD` |
| 6 | Otherwise | applicable, computed from the active version. The lot quantity is `accepted_qty` after the count; before it, `received_qty` with the provisional mark (BR8) |

The decision field `sampling_plan` always holds the stored plan, or is absent. A decision stores
a plan only when its lot is in row 6 at the decision. The Incoming list response omits all three
fields.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `SAMPLING_STANDARD_DRAFT_EXISTS` | Create while a draft exists (BR3, AB3) | planned |
| 409 | `SAMPLING_STANDARD_PUBLISHED` | Edit, publish, or delete of a published version (BR2, AB1) | planned |
| 409 | `STALE_VERSION` | `expected_version` differs from the stored row version, on edit, publish, and delete (D12, AB7, AB11) | planned |
| 409 | `IDEMPOTENCY_CONFLICT` | An `idempotency_key` sent again with another body (S11, AB8) | planned |
| 409 | `SAMPLING_STANDARD_CHANGED` | A decision whose `sampling_standard_slug` is not the active version (BR12, AB13) | planned |
| 404 | `NOT_FOUND` | Unknown slug, also a draft that is deleted | planned |
| 413 | `PAYLOAD_TOO_LARGE` | A body above 64 KiB (AB9) | planned |
| 422 | `VALIDATION_ERROR` | A field, a range, or a cell outside its bound (AC9, AC36, AB6). A decision request with a field that the strict schema does not have (AC20, AB5) | planned |
| 422 | `SAMPLING_STANDARD_INCOMPLETE` | Publish with an empty document code or revision, a gap, an overlap, or a closed last range (BR5). `details` names the first cause | planned |
| 422 | `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` | Publish with `effective_from` before today in Asia/Jakarta | planned |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-04 | New endpoints under `/api/app/qc/sampling-standard` | no | planned |
| 2026-12-04 | Optional `sampling_standard` on the Incoming detail response, optional `sampling_plan` on its lot and its decision. The three schemas are plain `z.object` (`packages/shared/src/qc/incoming/incoming.schema.ts:232`, `:255`, `:313`), so a deployed client ignores the new keys | no | planned |
| 2026-12-04 | Optional `sampling_standard_slug` on the decision request: a field of the strict `RequestQCIncomingSchema` (`incoming.schema.ts:126`), picked by the decide route (`apps/api/src/modules/application/qc/incoming/incoming.route.ts:57`). A deployed client does not send it, and the server then skips the version check | no | planned |
| 2026-12-04 | New permission key `qc:sampling-standard:manage` | no | planned |
