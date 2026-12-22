# QC sampling standard simplified — API

Status of every item in this file: implemented, unless its row says `removed` (plan: [`docs/plans/2026-12-09-qc-sampling-standard-simplify.md`](../../../plans/2026-12-09-qc-sampling-standard-simplify.md)).

After the contract lock, the source is `@erp/shared` (`packages/shared/src/qc/sampling-standard/`,
`packages/shared/src/qc/incoming/`, `packages/shared/src/rbac/`) and the route files. This file
names endpoints, permissions, and error cases. It changes `../sampling-standard/api.md`; the
parts it does not name stay (request bounds, idempotency, request log, plan states).

Every endpoint answers 401 without a token and 403 without its key. `read`, `write`, and
`publish` mean `qc:sampling-standard:read`, `:write`, and `:publish`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/qc/sampling-standard` | List, paged. Filter `status`: `DRAFT`, `PUBLISHED`, `ARCHIVED`; `search`: part of the name, case ignored, at most 100 characters; with `search` the exact name match (case and outer spaces ignored) comes first, so every version is reachable inside the list window (`withListWindow`). Order: the draft, then the default, then published by number newest first, then archived | `read` (was `qc:incoming:read`) | 200 | 401, 403, 422 | implemented |
| POST | `/api/app/qc/sampling-standard` | Create the draft from `name`, `aql`, `default_level`. The server fills the ISO matrix (BR4) | `write` | 201; replay 200 | 401, 403, 409, 413, 422 | implemented |
| GET | `/api/app/qc/sampling-standard/iso-matrix?aql` | The ISO ranges and cells of one AQL value, for the edit form (BR6). Pure; no row read | `write` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/qc/sampling-standard/:slug` | One version with its matrix and the ISO values per cell | `read` (was `qc:incoming:read`) | 200 | 401, 403, 404 | implemented |
| PUT | `/api/app/qc/sampling-standard/:slug` | Replace the whole draft. The ranges must be the 15 ISO ranges | `write` | 200 | 401, 403, 404, 409, 413, 422 | implemented |
| POST | `/api/app/qc/sampling-standard/:slug/publish` | Publish the draft. The first publish sets the default (BR9) | `publish` | 200 | 401, 403, 404, 409, 422 | implemented |
| DELETE | `/api/app/qc/sampling-standard/:slug` | Delete the draft | `write` | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/qc/sampling-standard/:slug/set-default` | Move the default to this `PUBLISHED` version. Body: `expected_version`, `idempotency_key` | `publish` | 200; replay 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/qc/sampling-standard/:slug/archive` | `PUBLISHED` → `ARCHIVED`; refused on the default. Same body | `publish` | 200; replay 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/qc/sampling-standard/:slug/restore` | `ARCHIVED` → `PUBLISHED`. Same body | `publish` | 200; replay 200 | 401, 403, 404, 409, 422 | implemented |
| GET | `/api/app/qc/incoming/:slug` (existing) | The lot plan uses the default version (BR11). The plan carries the version `name` and `is_default`; a stored plan carries `chosen_reason` | `qc:incoming:read` + PO category grant (unchanged) | 200 | unchanged | implemented |
| GET | `/api/app/qc/incoming/:slug/sampling-plans?standard` | The plan and `plan_key` of each decidable lot for one `PUBLISHED` version. Consumer: the version choice of "Keputusan Kualitas" | `qc:incoming:sampling-choose` + `qc:incoming:read` + PO category grant | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/api/app/qc/incoming/:slug/decisions` (existing) | Additive: optional `sampling_standard_slug` and `sampling_reason` per item (BR12, BR13) | `qc:incoming:decide` + PO category grant; an item with `sampling_standard_slug` also needs `qc:incoming:sampling-choose` | 201; replay 200 (unchanged) | unchanged, plus 403 and 409 below | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

Consumers (`module-documentation` rule 2): every endpoint has an `Elements` row in `ui.md`.

## Version response

Added to the list row and the detail: `name`, `is_default`, `iso_based`. `is_active` is
removed: the default replaces it (H06 → Contract changes). `effective_from` stays; on a new version it is the creation date and no logic reads it. The
detail adds per cell `iso_sample_size`, `iso_ac`, and `is_corrected`: the server compares the
cell with the ISO table of the version's AQL value. On a legacy version (`iso_based` false,
BR19) the three are empty.

## Sampling plan in the Incoming detail

- A live plan (a lot with HOLD) adds the version `name` and `is_default` (the current default).
- A stored plan adds the version `name`, `was_default` (the default at the decision; empty on a
  plan from before this change), and `chosen_reason` (empty for the default).
- Every new field is optional in the response schema, so a decision result stored before this
  change still parses at its replay (`incoming.service.ts:558` parses the stored result).

## Decision item

| Field | Rule |
|---|---|
| `sampling_standard_slug` | Absent: the lot uses the default version. Present: the version that the user chose; it needs `qc:incoming:sampling-choose` (else 403), a `PUBLISHED` version, and a lot whose plan is applicable (else 409 `SAMPLING_PLAN_CHANGED`, BR12) |
| `sampling_reason` | Required with `sampling_standard_slug` (1–500 characters, not only spaces); refused without it (422). A reason with a NUL character answers 422 `VALIDATION_ERROR` (`packages/shared/src/qc/incoming/incoming.schema.ts:227`, CODE be r2 F1) |
| `sampling_plan_key` | The key of the plan that the dialog showed. It now also changes with the version name and the default mark. Required with `sampling_standard_slug` (422 on `sampling_plan_key` without it, BR14, CODE branch r1 s01-F1); still optional on an item without a chosen version (H06) |

The request hash (S11) adds the two fields only when the item has them, as the plan key does
(`../sampling-standard/flow.md` → Main flow). An old retry keeps its hash.

Request log (S03): the decision route now logs the request metadata without the body.
`OMIT_BODY` holds its row (`apps/api/src/app.ts:86`), because `sampling_reason` is free text
that the key filter does not mask. The row holds for an accepted and for a refused request. This
replaces the sentence "The decision request keeps its log rule" of `../sampling-standard/api.md`
→ Request bounds (CODE be r2 F1).

## Plan key

The version part of the tuple becomes `[slug, version_number, name, is_default]`. The
`document_code` and the `revision` leave the tuple: they no longer name a version. A move of the
default changes the key of each lot on the default (BR14, AC19).

## Old request shape (BR20)

Create and save accept their request shape from before this change (only `idempotency_key` for
create; the old draft body without `name` for save), through a second schema of the same route.
With an old shape, the service only reads the event by scope and key: a `result_version` 1
event answers 409 `IDEMPOTENCY_REPLAY_UNAVAILABLE`; any other case answers 422
`VALIDATION_ERROR`. An old shape never writes. Publish and delete keep their body, so they reach
the replay check as usual.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `SAMPLING_STANDARD_NAME_TAKEN` | Create or save with a name that another version has, case and outer spaces ignored (BR2) | implemented |
| 409 | `SAMPLING_STANDARD_IS_DEFAULT` | Archive of the default (BR10, AB7) | implemented |
| 409 | `SAMPLING_STANDARD_NOT_PUBLISHED` | Set default or archive of a version that is not `PUBLISHED`; plans read for such a version | implemented |
| 409 | `SAMPLING_STANDARD_NOT_ARCHIVED` | Restore of a version that is not `ARCHIVED` | implemented |
| 409 | `SAMPLING_PLAN_CHANGED` | Existing, plus: the chosen version is not `PUBLISHED` (BR14, AC18, AC20) | implemented |
| 403 | `FORBIDDEN` | A decision item with `sampling_standard_slug` from a user without `qc:incoming:sampling-choose` (AB1) | implemented |
| 422 | `VALIDATION_ERROR` | An AQL value outside the six (BR3), ranges that are not the ISO ranges (also the save of a legacy draft that was not refilled, or whose cells differ from the ISO cells of its AQL value, BR19), a reason without a slug or a slug without a reason, a reason above 500 characters or with a NUL character | implemented |
| 409 | `IDEMPOTENCY_REPLAY_UNAVAILABLE` | A resend of a standard write whose event was stored before this change (`result_version` 1, BR20), also in the old request shape (below) | implemented |
| 422 | `SAMPLING_STANDARD_INCOMPLETE` | Changed: publish with a blank name or an incomplete matrix; the document code and the revision are no longer causes | implemented |
| 422 | `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` | Removed: publish takes no date | removed |
| 404 | `SAMPLING_STANDARD_NOT_FOUND` | Unknown slug on a standard endpoint, and on `sampling-plans` | implemented |

The other codes of `../sampling-standard/api.md` stay.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-09 | `qc:sampling-standard:manage` replaced by `read`, `write`, `publish`; new `qc:incoming:sampling-choose` | yes for roles; the data migration keeps every role's actions (BR16) | this change |
| 2026-12-09 | Create body: `name`, `aql`, `default_level` (was `idempotency_key` only) | yes; web and API ship together, no other client | this change |
| 2026-12-09 | Version response: `name`, `is_default`, `iso_based` added; `is_active` removed; cell ISO fields added | yes; same reason | this change |
| 2026-12-09 | Draft replacement body: `name` added, `effective_from` removed (the server keeps the creation date) | yes; same reason | this change |
| 2026-12-09 | New endpoints `iso-matrix`, `set-default`, `archive`, `restore`, `incoming/:slug/sampling-plans` | no | this change |
| 2026-12-09 | Decision item: optional `sampling_standard_slug`, `sampling_reason` | no | this change |
| 2026-12-09 | Incoming plan: version `name` and `is_default` added, `document_code` and `revision` kept for display | no | this change |
