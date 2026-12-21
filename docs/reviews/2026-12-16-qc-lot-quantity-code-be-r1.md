# CODE review round 1: quantity count, backend and contract

Reviewer: Codex CLI 0.172.0, `gpt-6.1-sol`, effort high, read-only, one new session per slice.
Reviewed commit: `73f48690130c448f165af41594123c145fb18948`. Base: `0fc278f2e83fdc8ee0f054ee6ab26a96426c22c6`.
Plan: `docs/plans/2026-12-16-qc-lot-quantity.md`.

| Slice | Content | Verdict | Findings |
|---|---|---|---|
| be1 | Migration, calculation, golden cases | APPROVED | none |
| be2 | Count service, count posting, arrival, locks, read | REVISE | be2-1, be2-2 |
| be3 | Receive, decision, and correction services | REVISE | be3-1 |
| be4 | Notification, coverage, tracking | REVISE | be4-1, be4-2 |
| be5 | Count tests | REVISE | be5-1, be5-2 |
| be6 | Receive, decision, and route tests | APPROVED | none |
| be7 | Tracking, forecast, and notification tests | APPROVED | none |

No finding is high. The author checked each finding against the code before the fix.

## Findings

- **be2-1 (medium, BR26, AC55): `incoming-arrival.shared.ts` refused an edit of a shipment on its way after a surplus completed the PO.**
  Accepted. `syncShipmentIncoming` now accepts a PO in `RECEIVED`, as Terima Fisik does. A new arrival still needs an open PO.
  Test: `tracking.shippable.test.ts` → "AC55: after a surplus completed the PO, the shipment on the way keeps its Incoming in step with an edit". It failed before the fix.
- **be2-2 and be3-1 (medium, S11, BR43): the replay of a result from before the release gave a `ZodError`.**
  Accepted. `incoming-stored-result.shared.ts` fills the missing fields of a stored result. A stored field always wins.
  Tests: `incoming.legacy-replay.test.ts` replays an old result of Terima Fisik, of a decision, and of a count correction. All three failed before the fix.
- **be4-1 (medium, S11, BR32): the replay of a shipment response without `count_result` gave a `ZodError`.**
  Accepted. `tracking-stored-result.shared.ts` sets a missing `count_result` to null at the three shipment parsers.
  Test: `tracking.routes.test.ts` → "a retry over the release: a first response without count_result still replays".
- **be4-2 (low, BR34): the notification contract accepted a payment row with a count difference.**
  Accepted. The contract now requires the source of its own type, and null for the other one.
  Test: `notification.schema.test.ts` → "each type has its own source and not the other one".
- **be5-1 (medium, T08): no test proved that an idempotency key belongs to one actor.**
  Accepted. `incoming.count.test.ts` → "two actors use the same key for a count and for its correction; each one gets its own effect and its own replay". The code needed no change.
- **be5-2 (low, T06): BR16 also refused the request of the case "findings for 3 of 2 opened boxes".**
  Accepted. `incoming.count.routes.test.ts` now uses a PCS lot, checks the path `count_items.0.opened_box_count`, and counts 2 of 2 as the control.

Lesson: L607. Round 2 reviews only the changed slices: be2, be3, be4, and be5.
