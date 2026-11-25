# DESIGN review r2 — po-number-edit

- Reviewed SHA: bfe2a443c (delta b96671efd..5ccbf4f49, docs/modules)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_78e9c80abb3f, follow-up of ctx_5d58d6662a56)
- Author: claude:claude-opus-5-5
- Verdict: REVISE (0 high, 2 medium, 0 low)
- Fix commit: 6d2fbe3a4

## Reply

```text
Verdict: REVISE
Summary: [Certain] Round-one F2, F3, and F4 are addressed, but F1 remains incomplete because the registry FK permits a PO to point to its retired number; the new cyclic FK also leaves test reset order unresolved.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/purchase/po-number-edit/data.md:40-43
  evidence: The composite FK verifies ownership by the same PO, but it references all registry rows, including retired rows; after renumbering, `UPDATE purchase_orders SET po_number = <that same PO's retired number>` satisfies the FK, so BR11's never-reuse invariant remains service-only, contrary to D13.
  fix: Enforce current-row membership in the database, for example with a trigger or a separate current-number relation that the PO FK targets, while retaining the service check.
- id: F5
  severity: medium
  rule: -
  path: docs/modules/purchase/po-number-edit/data.md:18-19,46-48; apps/api/src/test/setup.ts:66
  evidence: The registry FK restricts deleting a PO while its registry row exists, while the composite PO FK restricts deleting its current registry row; therefore adding `purchaseOrderNumber.deleteMany()` before the existing PO delete also fails, and the stated delete order cannot reset fixtures as written.
  fix: Specify a test-only reset sequence that first nulls `purchase_orders.po_number`, then deletes registry rows, then deletes POs, or use an equivalent guarded test-database reset.

Coverage: Checked the r1 dispositions and full supplied delta only; AC29–AC31 address legacy submit/repair and the discriminating WIB boundary, while the v1 integration response remains unchanged; the composite FK to the unique pair is valid with nullable `po_number` under Prisma 7 and PostgreSQL `MATCH SIMPLE`; Limitations: Did not run tests, gates, or Prisma validation as instructed.
```

## Dispositions

- F1 accepted. Fix: registry column `current_po_id` (= `po_id` while current, null when retired)
  with two named CHECKs, unique `current_po_id`, unique (`current_po_id`, `po_number`), and the PO
  FK now targets (`current_po_id`, `po_number`). A retired number has `current_po_id` null, so the
  FK refuses it. Write order for a change: PO number null → retire old → insert new → set PO number.
- F5 accepted. Reset order in `data.md`: `po_number` to null, registry `deleteMany`, then PO deletes.
- Author correction: r1 text said "the repo has no trigger"; migrations `20261111083831` and
  `20261124092525` create triggers. The r2 text drops the claim; the design needs no trigger.

## Candidate lessons

- Verify a "the repo has no X" claim with a grep before writing it in a design doc.
