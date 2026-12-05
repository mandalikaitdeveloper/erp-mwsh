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
| GET | `/api/app/qc/sampling-standard` | List of versions, paged (D10). The draft first, then published versions by number, newest first | `qc:incoming:read` | 200 | 401, 403, 422 | implemented |
| POST | `/api/app/qc/sampling-standard` | Create the draft as a copy, or from the built-in template when no version is published (BR3, BR15). Body: `idempotency_key` | `qc:sampling-standard:manage` | 201; replay 200 | 401, 403, 409, 413, 422 | implemented |
| GET | `/api/app/qc/sampling-standard/:slug` | One version with its ranges and cells. A draft is readable too (BR14) | `qc:incoming:read` | 200 | 401, 403, 404 | implemented |
| PUT | `/api/app/qc/sampling-standard/:slug` | Replace the whole draft. Body: the fields of BR1, the ranges, the cells, `expected_version`, `idempotency_key` | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409, 413, 422 | implemented |
| POST | `/api/app/qc/sampling-standard/:slug/publish` | Publish the stored draft. Body: `expected_version`, `idempotency_key` | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409, 413, 422 | implemented |
| DELETE | `/api/app/qc/sampling-standard/:slug` | Delete the draft. Query: `expected_version`, `idempotency_key` | `qc:sampling-standard:manage` | 200 | 401, 403, 404, 409, 422 | implemented |
| GET | `/api/app/qc/incoming/:slug` (existing) | Additive: each lot and each decision gets an optional `sampling_plan` | `qc:incoming:read` + PO category grant (unchanged) | 200 | unchanged | implemented |
| POST | `/api/app/qc/incoming/:slug/decisions` (existing) | Additive: the optional field `sampling_plan_key` on each decision item (BR12). The server stores the plan of each decided lot in the same transaction (S10) | `qc:incoming:decide` + PO category grant (unchanged) | 201; replay 200 (unchanged) | unchanged, plus 409 `SAMPLING_PLAN_CHANGED` | implemented |

Consumers (`module-documentation` rule 2): every endpoint has an `Elements` row in `ui.md`. The
list header reads the list with `status=DRAFT&take=1` to know that a draft exists.

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1, take 1–500 (`zListTake`, `packages/shared/src/lib/boundary.ts:75`, ADR 0026), and `page × take` ≤ 10,000 (`withListWindow`, `packages/shared/src/lib/boundary.ts:117`; the bound is `MAX_LIST_WINDOW` at `:90`) | 1, 25 |
| `status` | `DRAFT`, `PUBLISHED` | all |

The answer is the canonical `PaginatedResponse` (D10). The order is fixed, with `id` as the last
tie-break. The list has no `sortBy` (D05: no dynamic sort column).

## Version response

The list row and the detail share the version fields. Both carry:

- `is_active`: the server computes it (BR6). A draft is never active. The page does not derive it.
- `version` (the row version for `expected_version`), `status`, `version_number` (empty on a draft).
- `created_at`, `created_by`, `published_at`, `published_by`. An actor field is the account
  email of the actor at the write. The Incoming response shows the same label
  (`packages/shared/src/qc/incoming/incoming.schema.ts:311`, written at
  `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1620`). Every reader with
  `qc:incoming:read` sees it. It is the one identity field of this module.
- "Catatan" (`notes`) is free text. The module cannot keep personal data out of it. Its value
  shows to every reader with `qc:incoming:read`, and the event rows keep it without an end date
  (`data.md`). The form says so under the field (`ui.md`).

The detail adds the ranges. Each cell carries `sample_size`, `ac`, and `re` (the server sends
Re = Ac + 1). A write answer is the detail plus `replayed`.

## Request bounds (S06, S22)

| Part | Bound |
|---|---|
| Body of `POST` create, `PUT`, and publish | `bodyLimit` 64 KiB before validation → 413 `PAYLOAD_TOO_LARGE` |
| `ranges` | 1 to 50 rows; no `lot_min` twice |
| `cells` of a range | exactly seven, one per level, no level twice |
| `lot_min`, `lot_max` | whole, 1 to 1,000,000,000. `lot_max` is at least `lot_min`, or the JSON value `null` for the open range. A request must send the key; a response sends the same form |
| `sample_size`, `ac` | whole; 1 ≤ `sample_size` ≤ 1,000,000; 0 ≤ `ac` < `sample_size` (BR5) |
| `aql` | above 0, at most 1,000, with at most three decimals (`data.md` → Column decisions) |
| `full_inspection_limit` | whole, 0 to 1,000,000 |
| `document_code`, `revision`, `basis`, `notes` | at most 50, 20, 200, and 1,000 characters. An empty value is `""`, never `null`; a draft replacement request (`PUT`) must send each key |

Request log (S03): the log keeps no body of a sampling standard request. This change adds one
`omitBody` row for `/api/app/qc/sampling-standard` to `OMIT_BODY` (`apps/api/src/app.ts:77`). The
row holds for an accepted and for a refused request. Without it the logger keeps a validated
body, and reads a refused JSON body again up to 64 KiB
(`apps/api/src/middleware/request.logger.ts:38-47`). "Catatan" is free text, and the key filter
does not mask it (`apps/api/src/lib/logger.ts:6-9`). The event row keeps the content of each
accepted write (`data.md`). The decision request keeps its log rule: its new field holds a hash.

## Sampling plan in the Incoming detail

The lot field `sampling_plan` is a discriminated union on its state (G12). The field names are
in `packages/shared/src/qc/incoming/incoming.schema.ts` (`QCSamplingPlanSchema`): `state` is
`APPLICABLE` or `NOT_APPLICABLE`, and the provisional mark is `is_provisional`.

| State | Carries | Rule |
|---|---|---|
| applicable | the version (slug, number, document code, revision), `level`, the range, `lot_qty`, the provisional mark, the cell values `cell_sample_size` and `cell_ac`, the result `sample_size`, `ac`, `re`, `full_inspection` (empty, `LIMIT`, or `LOT_NOT_ABOVE_SAMPLE`), and `plan_key` | BR8–BR12 |
| not applicable | one reason: `UNIT_NOT_PCS`, `QTY_NOT_WHOLE`, `QTY_ABOVE_LIMIT`, or `NO_ACTIVE_STANDARD`. With `UNIT_NOT_PCS`: `unit`, the effective unit text that the reason shows (empty for a lot without a unit). And `plan_key` | BR7, BR12, BR13 |

- `lot_qty` is a JSON whole number from 1 to 999,999,999,999. It is below 2^53, so a JSON number
  holds it exactly. The stored column is a decimal with two places (`data.md`).
- `full_inspection`: when both conditions of BR10 hold, the value is `LIMIT`.
  `LOT_NOT_ABOVE_SAMPLE` shows only for a lot above the full-inspection limit.

The server decides the state of a lot in this fixed order. The first row that fits wins:

| # | Condition | `sampling_plan` |
|---|---|---|
| 1 | The lot has no HOLD quantity (decided, counted as 0, or its receipt corrected to 0) | the plan stored with its latest decision that is not corrected; absent when no such plan exists |
| 2 | The effective unit is empty or is not `PCS` (BR7) | not applicable, `UNIT_NOT_PCS` |
| 3 | The lot quantity is not a whole number | not applicable, `QTY_NOT_WHOLE` |
| 4 | The lot quantity is above 999,999,999,999 | not applicable, `QTY_ABOVE_LIMIT` |
| 5 | No version is active | not applicable, `NO_ACTIVE_STANDARD` |
| 6 | Otherwise | applicable, computed from the active version. The lot quantity is `accepted_qty` after the count; before it, `received_qty` with the provisional mark (BR8) |

The decision field `sampling_plan` always holds the stored plan, or is absent. A stored plan has
the applicable fields with `is_provisional` as `false`: a decision needs a counted lot
(`apps/api/src/modules/application/qc/incoming/incoming.service.ts:1580`). A decision stores
a plan only when its lot is in row 6 at the decision. The Incoming list response omits both
fields.

## Plan key (BR12)

`plan_key` names the plan that a reader saw. Rows 2 to 6 carry it; a stored plan (row 1) does not.

- The server builds it: SHA-256 of one JSON tuple. JSON keeps an empty value apart from a text
  (L267). The source is `samplingPlanKey`
  (`apps/api/src/modules/application/qc/internal/sampling-plan.calc.utils.ts:52-67`).
- Tuple of an applicable plan, in this order (`:54-64`):
  1. `state`
  2. the version: `[slug, version_number, document_code, revision]`
  3. `level`
  4. the range: `[lot_min, lot_max]`
  5. `lot_qty`
  6. `is_provisional`
  7. the cell values: `[cell_sample_size, cell_ac]`
  8. the result: `[sample_size, ac, re]`
  9. `full_inspection`
- Tuple of the other state (`:66`): `state`, `reason`, and `unit`. For the three other reasons
  the third value is the JSON value `null`.
- Wire form: 64 hexadecimal characters in lower case, for `plan_key` and for
  `sampling_plan_key`. A `sampling_plan_key` in another form answers 422. A key in the right
  form that differs from the server key answers 409.
- The decision dialog sends the key of the plan it showed as `sampling_plan_key` of that lot.
- The decision write computes the plan of each locked lot and its key. An item whose key differs
  answers 409 `SAMPLING_PLAN_CHANGED`. Nothing is stored for any item of the request.
- The cause does not matter: another active version, a changed unit, or a changed quantity.
- The server never stores from the key. A wrong or forged key only refuses the request (AB5).
- An item without the field skips the check of its lot. The web app always sends the field.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `SAMPLING_STANDARD_DRAFT_EXISTS` | Create while a draft exists (BR3, AB3) | implemented |
| 409 | `SAMPLING_STANDARD_PUBLISHED` | Edit, publish, or delete of a published version (BR2, AB1) | implemented |
| 409 | `STALE_VERSION` | `expected_version` differs from the stored row version, on edit, publish, and delete (D12, AB7, AB11) | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` | An `idempotency_key` sent again with another body, another slug, or another delete query (S11, AB8) | implemented |
| 409 | `SAMPLING_PLAN_CHANGED` | A decision item whose `sampling_plan_key` is not the key of the plan that the server computes on the locked lot (BR12, AB13) | implemented |
| 404 | `SAMPLING_STANDARD_NOT_FOUND` | Unknown slug on a sampling standard endpoint, also a draft that is deleted. The code is apart from the generic `NOT_FOUND` of a path without a route (`apps/api/src/app.ts:155-168`), so a resend can trust it (`flow.md` → Idempotency) | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | A body above 64 KiB (AB9) | implemented |
| 422 | `VALIDATION_ERROR` | A field, a range, or a cell outside its bound (AC9, AC36, AB6). A decision request with a field that the strict schema does not have (AC20, AB5), or with a `sampling_plan_key` in a wrong form (AB13) | implemented |
| 422 | `SAMPLING_STANDARD_INCOMPLETE` | Publish with a blank document code or revision (empty, or white space only), a gap, an overlap, or a closed last range (BR5). `details` names the first cause | implemented |
| 422 | `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` | Publish with `effective_from` before today in Asia/Jakarta | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-04 | New endpoints under `/api/app/qc/sampling-standard` | no | [plan](../../../plans/2026-12-04-qc-sampling-standard.md) |
| 2026-12-04 | Optional `sampling_plan` on the lot and on the decision of the Incoming detail response. Both schemas are plain `z.object` (`packages/shared/src/qc/incoming/incoming.schema.ts:316`, `:341`), so a deployed client ignores the new key | no | [plan](../../../plans/2026-12-04-qc-sampling-standard.md) |
| 2026-12-04 | Optional `sampling_plan_key` on the decision item: a field of the strict `QCIncomingDecisionItemInputSchema` (`incoming.schema.ts:195`). A deployed client does not send it, and the server then skips the plan check of that lot | no | [plan](../../../plans/2026-12-04-qc-sampling-standard.md) |
| 2026-12-04 | New permission key `qc:sampling-standard:manage` | no | [plan](../../../plans/2026-12-04-qc-sampling-standard.md) |
