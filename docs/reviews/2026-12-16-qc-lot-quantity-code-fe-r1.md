# CODE review round 1: quantity count, web

Reviewer: Codex CLI 0.172.0, `gpt-6.1-sol`, effort high, read-only, one new session per slice.
Reviewed commit: `73f48690130c448f165af41594123c145fb18948`. Base: `0fc278f2e83fdc8ee0f054ee6ab26a96426c22c6`.
Plan: `docs/plans/2026-12-16-qc-lot-quantity.md`.

| Slice | Content | Verdict | Findings |
|---|---|---|---|
| fe1 | Count form schema, hooks, recovery | REVISE | fe1-1 |
| fe2 | Count dialogs | REVISE | fe2-1, fe2-2, fe2-3, fe2-4 |
| fe3 | Incoming page and its parts | APPROVED | none |
| fe4 | PO Tracking screens and the bell | APPROVED | fe4-1 (low) |
| fe5 | Count tests | REVISE | fe5-1, fe5-2, fe5-3 |
| fe6 | Decision and receive tests | APPROVED | none |
| fe7 | Decision hooks and services | APPROVED | none |
| fe8 | PO Tracking and bell tests | APPROVED | none |

No finding is high. The author checked each finding against the code before the fix.

## Findings

- **fe1-1 (medium, FD05, BR32): PO Delivery kept its old shipment data after a count or a Koreksi Hitung.**
  Accepted. `INCOMING_PURCHASE_KEYS` now holds `purchaseTrackingKeys.all`. Create, edit, Terima Fisik, and corrections of an Incoming use the same list, so they refresh PO Tracking too.
  Test: `use.incoming-count.test.tsx` → "makes the shipments of PO Delivery stale, so they show the new result". It failed before the fix.
- **fe2-1 (medium, FF06, DS-O04): a second box sisa stopped the save without a message at its field.**
  Accepted. "Jenis box" shows the error, links it with `aria-describedby`, and takes the focus. A new choice clears it.
  Test: `incoming-count-weights.test.tsx` → "a second box sisa shows its error at the choice and takes the focus; another choice clears it".
- **fe2-2 (medium, FU05): a removal at the limit of 20 lines or 500 findings lost the focus.**
  Accepted. `use.focus-after-render.ts` moves the focus after the render that brings the add button back.
  Test: `incoming-count-limits.test.tsx`. The test of the findings uses a limit of 2 instead of 500, because 500 rows are too slow in jsdom.
- **fe2-3 (medium, FU05): the message "Semua lot sudah dihitung." did not give the focus back.**
  Accepted. The owner of both dialogs keeps the opener (`useReturnFocusToPage`). The page title is the fallback, also for an opener that is disabled by then.
  Test: `incoming-count-dialog.test.tsx` → "the last message gives the focus back to the button that opened the count, or to the page title".
- **fe2-4 (medium, FU05): the select "Temuan pada box isi" was 36 px high with 14 px text on a phone.**
  Accepted. `SelectForm` has a new optional prop `triggerClassName`. This select uses the same phone size as the other count fields (44 px, 16 px).
  Presentation only, so it has no new test. The browser check T29 covers the phone layout.
- **fe4-1 (low, DRY): the bell had its own formatter of a signed quantity.**
  Accepted. It now uses `formatSignedQuantity`.
- **fe5-1 (medium, AC57): no dialog test used a KG lot of one box that holds only the remainder.**
  Accepted. `incoming-count-weights.test.tsx` → "one box that holds only the remainder compares its weight with the box sisa (AC57)". The code needed no change.
- **fe5-2 (medium, FS10): the test of a reason that the server asks for stopped before the retry.**
  Accepted. The test now types the reason, saves again, and compares both requests and their keys. The code needed no change.
- **fe5-3 (medium, FQ08): no test covered a save that waits offline while another user signs in.**
  Accepted. `use.lot-command-recovery.test.tsx` → "a save queued offline is not sent for another user after the connection returns". The code needed no change.

Round 2 reviews only the changed slices: fe1, fe2, fe4, and fe5. The reviewer gets only the changes since the reviewed commit.
