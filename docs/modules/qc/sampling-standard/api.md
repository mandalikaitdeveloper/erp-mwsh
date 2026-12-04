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
| GET | `/api/app/qc/sampling-standard` | List of versions, page and take (D10). The draft first, then published versions by number, newest first. Each row carries the active mark | `qc:incoming:read` | 200 | 401, 403, 422 | planned |
| POST | `/api/app/qc/sampling-standard` | Create the draft as a copy, or from the built-in template when no version is published (BR3, BR15). No body field | `qc:sampling-standard:manage` | 201 | 401, 403, 409 | planned |
| GET | `/api/app/qc/sampling-standard/:slug` | One version with its ranges and cells | `qc:incoming:read` | 200 | 401, 403, 404 | planned |
| PUT | `/api/app/qc/sampling-standard/:slug` | Replace the whole draft: the fields of BR1, the ranges, the cells, and `expected_version` | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409, 422 | planned |
| POST | `/api/app/qc/sampling-standard/:slug/publish` | Publish the stored draft. Body: `expected_version` | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409, 422 | planned |
| DELETE | `/api/app/qc/sampling-standard/:slug` | Delete the draft | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409 | planned |
| GET | `/api/app/qc/incoming/:slug` (existing) | Additive: each lot gets an optional `sampling_plan`, each decision gets an optional `sampling_plan` | `qc:incoming:read` + PO category grant (unchanged) | 200 | unchanged | planned |
| POST | `/api/app/qc/incoming/:slug/decisions` (existing) | No request change. The server stores the plan of each decided lot in the same transaction (BR12, S10) | `qc:incoming:decide` + PO category grant (unchanged) | unchanged | unchanged | planned |

Consumers (`module-documentation` rule 2): every endpoint has an `Elements` row in `ui.md`. The
list header reads the list with `status=DRAFT&take=1` to know that a draft exists.

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1, take 1–100 | 1, 20 |
| `status` | `DRAFT`, `PUBLISHED` | all |

The order is fixed. The list has no `sortBy` (D05: no dynamic sort column).

## Sampling plan in the Incoming detail

The lot field `sampling_plan` is a discriminated union on its state (G12):

| State | Carries | Rule |
|---|---|---|
| applicable | the version (slug, number, document code, revision), `level`, the range, `lot_qty`, `sample_size`, `ac`, `re`, the full-inspection mark, the provisional mark | BR8–BR11 |
| not applicable | one reason: unit not `PCS`, `PCS` quantity not whole, no active version, quantity above the calculation limit | BR7, BR13 |

A lot with HOLD carries the plan computed from the active version. A lot without HOLD carries the
plan stored with its latest decision that is not corrected. The decision field `sampling_plan`
always holds the stored plan, or is absent. The Incoming list response omits both fields.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `SAMPLING_STANDARD_DRAFT_EXISTS` | Create while a draft exists (BR3, AB3) | planned |
| 409 | `SAMPLING_STANDARD_PUBLISHED` | Edit, publish, or delete of a published version (BR2, AB1) | planned |
| 409 | `STALE_VERSION` | `expected_version` differs from the stored row version (D12, AB7) | planned |
| 404 | `NOT_FOUND` | Unknown slug, also a draft that is deleted | planned |
| 422 | `VALIDATION_ERROR` | A field or a cell outside its bound (AC9). More than 50 ranges (AB6) | planned |
| 422 | `SAMPLING_STANDARD_INCOMPLETE` | Publish with an empty document code or revision, a gap, an overlap, a closed last range, or a level without a cell (BR5). `details` names the first cause | planned |
| 422 | `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` | Publish with `effective_from` before today in Asia/Jakarta | planned |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-04 | New endpoints under `/api/app/qc/sampling-standard` | no | planned |
| 2026-12-04 | Optional `sampling_plan` on the lot and the decision of the Incoming detail response. Both schemas are plain `z.object` (`packages/shared/src/qc/incoming/incoming.schema.ts:232`, `:255`), so a deployed client ignores the new keys | no | planned |
| 2026-12-04 | New permission key `qc:sampling-standard:manage` | no | planned |
