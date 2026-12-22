# QC form templates — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/incoming/`) and the route files in
`apps/api/src/modules/application/qc/incoming/`. Error envelope: `apps/api/docs/ERROR_HANDLING.md`.

An empty text is `null` in a response. In a request, a blank string becomes `null` after the trim.

- `hold_action` of a check: each text is nullable and optional. An object with three empty texts equals no `hold_action`.
- Change request: all three keys are required, and each value is nullable. A missing key gets 422, so it never clears a text.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/qc/incoming/:slug/decisions` (existing) | A quality Hold may carry `hold_action` | as today | as today | as today; 422 for `hold_action` with another result | planned |
| POST | `/api/app/qc/incoming/:slug/counts` (existing) | A quantity Hold may carry `hold_action` | as today | as today | as today; 422 for `hold_action` with another outcome | planned |
| POST | `/api/app/qc/incoming/:slug/corrections` (existing, kind COUNT) | The new count may be a Hold with `hold_action` | as today | as today | as for `/counts` | planned |
| PATCH | `/api/app/qc/incoming/:slug/decisions/:decisionSlug/hold-action` | Change the three texts of an open quality Hold | `qc:incoming:decide`; the service checks the PO category `read` key | 200 | 400, 401, 403, 404, 409, 422 | planned |
| PATCH | `/api/app/qc/incoming/:slug/counts/:countSlug/hold-action` | Change the three texts of an open quantity Hold | `qc:incoming:count`; the service checks the PO category `read` and `receive` keys | 200 | 400, 401, 403, 404, 409, 422 | planned |
| GET | `/api/app/qc/incoming/:slug` (existing) | Adds `hold_action` to each count and decision, and `hold_action_changes` to each lot | as today | 200 | as today | planned |

## Change request

`idempotency_key`, `expected_lot_version`, and the three texts. It replaces the current texts.
The object is strict. The server sets the revision, the account, and the time (S10). The answer is the Incoming with `replayed`.

## Response fields

- `hold_action`: null, or the newest revision with its three texts. Optional in the schema, because a stored result from before this
  change does not have it (L376).
- `hold_action_changes`: the 20 newest changes of the lot, oldest first. Each has the BA number, the changed texts (old and new), the
  account, and the time. Revision 1 has null as its old texts. Only the detail has it; a stored answer does not (S22).

## Error cases of the change

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `QC_STATE_INVALID` | the Hold is not the newest active check, it was corrected, or its receive was corrected | planned |
| 400 | `QC_HOLD_ACTION_UNCHANGED` | the three texts equal the current ones | planned |
| 403 | `FORBIDDEN` | a missing permission or PO category key | planned |
| 404 | `QC_DOCUMENT_NOT_FOUND` | no Hold with this slug in this Incoming | planned |
| 409 | `QC_HOLD_ACTION_LOCKED` | the Hold has an active signed BA file | planned |
| 409 | `STALE_VERSION` | the lot has another version | planned |
| 409 | `IDEMPOTENCY_CONFLICT` | the same key with another request | planned |
| 422 | `VALIDATION_ERROR` | a text above 2.000 characters, a NUL character, or an unknown key | planned |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-22 | optional `hold_action` in two requests, two response fields, two endpoints | no. The hash of a decision, a count, and a count correction has `hold_action` only when the request has it, so an old key still replays (L464), and other texts give 409 | [plan](../../../plans/2026-12-22-qc-form-templates.md) |

The inspection form needs no endpoint and no new field.
