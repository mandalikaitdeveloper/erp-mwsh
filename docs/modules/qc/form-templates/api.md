# QC form templates — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/incoming/`) and the route files in
`apps/api/src/modules/application/qc/incoming/`. Error envelope: `apps/api/docs/ERROR_HANDLING.md`. Every change is additive (H06).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| PATCH | `/api/app/qc/incoming/:slug/decisions/:decisionSlug/hold-action` | Replace the four texts of a quality Hold | `qc:incoming:decide`; the service checks the PO category `read` key | 200, also for a replay | 400, 401, 403, 404, 409, 413, 422 | planned |
| PATCH | `/api/app/qc/incoming/:slug/counts/:countSlug/hold-action` | Replace the four texts of a quantity Hold | `qc:incoming:count`; the service checks the PO category `read` and `receive` keys | 200, also for a replay | 400, 401, 403, 404, 409, 413, 422 | planned |
| GET | `/api/app/qc/incoming/:slug` (existing) | Adds `hold_action` to each count and decision, and `hold_action_changes` to each lot | as today | 200 | as today | planned |

The signed BA upload, the check endpoints, and the correction endpoint keep their contract. The inspection form needs no endpoint: it
prints from the detail.

## Change request

- Fields: `idempotency_key`, `expected_lot_version`, `root_cause`, `corrective_action`, `preventive_action`, `conclusion`.
- The four texts are required keys with a nullable value. A missing key answers 422, so it never clears a text.
- The service stores a trimmed text. A blank text becomes `null`. Line breaks inside a text stay.
- A text has at most 2.000 characters after the trim, and no NUL character, because PostgreSQL refuses it.
- The object is strict. The server sets the revision, the account, and the time (S10).
- The answer is the Incoming with `replayed`, as for the supplier batch.

## Response fields

- `hold_action`: the current texts of a Hold, or null for a Hold without texts. A check that is not a Hold has null.
- `hold_action_changes`: the 20 newest changes of the lot, oldest first. Each has a slug, the `ba_number`, the old and new value of each
  changed text, `changed_by`, and `changed_at`. Only the detail read returns it.
- Both are optional in the schema. A stored result from before this change has neither, and a stored result never holds the changes.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `QC_STATE_INVALID` | the Hold, or the receipt of its lot, was corrected (BR8) | planned |
| 400 | `QC_HOLD_ACTION_UNCHANGED` | the four texts equal the current ones | planned |
| 403 | `FORBIDDEN` | a missing permission or PO category key (BR9) | planned |
| 404 | `QC_DOCUMENT_NOT_FOUND` | this Incoming has no Hold with this slug | planned |
| 409 | `QC_HOLD_ACTION_LOCKED` | the Hold has an active signed BA file (BR6) | planned |
| 409 | `STALE_VERSION` | the lot has another version | planned |
| 409 | `IDEMPOTENCY_CONFLICT` | the same key with another request | planned |
| 413 | as the other Incoming writes | the body is above 2 MB | planned |
| 422 | `VALIDATION_ERROR` | a long text, a NUL character, a missing key, or an unknown key | planned |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-22 | two endpoints, two optional response fields | no | not written yet |
