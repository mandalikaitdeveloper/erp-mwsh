# QC form templates — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/incoming/`) and the route files in
`apps/api/src/modules/application/qc/incoming/`. Error envelope: `apps/api/docs/ERROR_HANDLING.md`. Every change is additive (H06).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| PATCH | `/api/app/qc/incoming/:slug/decisions/:decisionSlug/hold-action` | Replace the four texts of a quality Hold | `qc:incoming:decide`; the service checks the PO category `read` key | 200, also for a replay | 400, 401, 403, 404, 409, 413, 422 | implemented |
| PATCH | `/api/app/qc/incoming/:slug/counts/:countSlug/hold-action` | Replace the four texts of a quantity Hold | `qc:incoming:count`; the service checks the PO category `read` and `receive` keys | 200, also for a replay | 400, 401, 403, 404, 409, 413, 422 | implemented |
| GET | `/api/app/qc/incoming/:slug` (existing) | Adds `hold_action` to each count and decision, and `hold_action_changes` and `inspection_form` to each lot | as today | 200 | as today | implemented |

The signed BA upload gets one optional field (Signed BA upload, below). The check endpoints and the correction endpoint keep their contract. The inspection form needs no endpoint: it
prints from the detail. Existing detail fields that the screens use: `items[].rm`, `lots[]` (`lot_code`, `version`, `received_qty`,
`supplier_batch`, `supplier_batch_internal`, `corrections`), `counts[]` and `decisions[]` (`ba_number`, `ba_files`, `reversed`),
`counts[].actual_qty`, `decisions[].held_qty`, `po`, `supplier`, `delivery_note_number`, `delivery_note_date`, and `received_on`. The held quantity of a quantity
Hold is the `received_qty` of its lot.

## Change request

- Fields: `idempotency_key`, `expected_lot_version`, `root_cause`, `corrective_action`, `preventive_action`, `conclusion`.
- The four texts are required keys with a nullable value. A missing key answers 422, so it never clears a text.
- The service stores a trimmed text. A blank text becomes `null`. Line breaks inside a text stay.
- A text has at most 2.000 characters after the trim, and no NUL character, because PostgreSQL refuses it.
- The object is strict. The server sets the revision, the account, and the time (S10).
- The answer is the Incoming with `replayed`, as for the supplier batch.
- Replay (S11): the scope is the operation and the account. The hash covers the Incoming, the kind and slug of the Hold, the expected
  version, and the trimmed texts. Both replay lookups check the PO category again and answer the first result at once, before the lock,
  version, and correction rules. The first write alone writes the activity log.
- The web client treats `STALE_VERSION`, `QC_STATE_INVALID`, `QC_HOLD_ACTION_LOCKED`, and `QC_HOLD_ACTION_UNCHANGED` as definite refusals
  of a resend, because the server gives them only after its replay lookup.

## Signed BA upload (existing, delta)

- `keeps_opening_version` (optional, `true` or `false`): the client keeps the lot version of its opening. The web client always sends
  `true` for "Unggah BA".
- Without `true`, an upload on a Hold with at least one saved revision answers 409 `STALE_VERSION`: "Halaman ini versi lama. Muat ulang
  halaman, lalu cocokkan BA terbaru sebelum mengunggah." A browser tab from before this change raises its version by itself, so its
  version does not prove which texts the user saw (AB7).
- A Hold without a saved revision and every other owner type ignore the field. It is not in the request hash, so a resend of a stored
  upload replays.
- Release order: the API first, then the web app. The API before this change refuses the new field.

## Response fields

- `hold_action`: the current texts of a Hold. It is null for a Hold that was never edited and for a check that is not a Hold. A Hold
  whose texts were all cleared has the object with four nulls, and prints like a Hold without texts.
- `hold_action_changes`: the 20 newest changes of the lot, oldest first. Each has a slug, the `ba_number`, the old and new value of each
  changed text, `changed_by`, and `changed_at`.
- `inspection_form`: the result of the lot for FRM-QC-02, or null when the form does not exist (BR13). Its values: `flow.md` → Results of
  the inspection form.
- Only the detail read returns these three fields, so only an account with `qc:incoming:read` reads the texts. The answer of a write, its
  replay, and its stored result have none of them. All three are optional in the schema.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `QC_STATE_INVALID` | the Hold, or the receipt of its lot, was corrected (BR8) | implemented |
| 400 | `QC_HOLD_ACTION_UNCHANGED` | the four texts equal the current ones | implemented |
| 403 | `FORBIDDEN` | a missing permission or PO category key (BR9) | implemented |
| 404 | `QC_DOCUMENT_NOT_FOUND` | this Incoming has no Hold with this slug | implemented |
| 409 | `QC_HOLD_ACTION_LOCKED` | the Hold has an active signed BA file (BR6) | implemented |
| 409 | `STALE_VERSION` | the lot has another version | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` | the same key with another request | implemented |
| 413 | as the other Incoming writes | the body is above 2 MB | implemented |
| 422 | `VALIDATION_ERROR` | a long text, a NUL character, a missing key, or an unknown key | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-22 | two endpoints, three optional response fields, one optional upload field | no | [2026-12-22-qc-hold-texts-and-inspection-form](../../../plans/2026-12-22-qc-hold-texts-and-inspection-form.md) |
