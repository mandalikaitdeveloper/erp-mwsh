# Review — item S4-1 be track, CODE round 1

- Stage: CODE (be track), round 1, 8 parallel slices at high effort
- Reviewed range: `429d3d0ad..862c4eefb` (be work before T13; T13 `b8470815c` is reviewed as a delta after the merge `d708ac9f0`)
- Reviewer: codex gpt-6-luna high (Orca, detached review worktree)
- Verdicts: APPROVED b6, b8; REVISE b1, b2, b3, b4, b5, b7

## Findings and dispositions

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| BE1-b1-F1 | medium | `createItemsAndAllocationsBatch` maps every P2002 to 422; AC9 says a duplicate from a concurrent save is 409 | Accepted |
| BE1-b2-F1 | medium | The PO detail mapper omits `unit_locked` when false (BR24 needs the boolean on every item line) | Accepted |
| BE1-b3-F1 | medium | Kandidat WO shows the active PO of the current month (`candidates.service.ts:369-371,438-440`) while add-to-draft uses the Work Order month (`:565-589`) | Accepted |
| BE1-b4-F1 | medium | `item-options.routes.test.ts:171` spies on `pg` `Client.query` (T04) | Rejected. The spy calls through to the real database (no mock); it only counts statements, the repo pattern for N+1 checks (`src/test/prodev/options/options.service.test.ts:392`) |
| BE1-b5-F1 | high | Amend cut past the manual quantity converts the rest with `rest × n / d` and lowers allocations without a precision check (`amend.utils.ts:146`); with 100/3 a 0.01 PACK cut gives 1/3 KG | Accepted |
| BE1-b7-F1 | medium | `rm-open-po.shared.ts:86` converts the Decimal sum to number without a range check (D07) | Rejected. D07 forbids number arithmetic, not the DTO boundary conversion; the sum is bounded (line quantity max 1,000,000,000, `PurchaseQuantitySchema`), and the RM variant in the same file converts the same way |

T13 report items handled with the fixes: BR3 on shipment save, read, and journal of an old-row PO (ARC decision: hide, 404);
six `src/test/qc` tests red after T10 and T11; arch S1 new cross-feature import `candidates.service.ts` →
`forecast/rm/internal/rm-write-eligibility.shared.js`.

## Fix A (`4c8f3405d`)

- BE1-b5-F1: fixed (exact `quantityInItemUnit` on the cut; 422 before any write; tests with 100/3).
- BE1-b1-F1: fixed (409 `STALE_PURCHASE_ORDER_VERSION` on the unique-key P2002; the replace holds the PO row lock, so the
  test uses a real duplicate row).
- BE1-b2-F1: not reproducible; the detail already sends `unit_locked: false`. A guard test was added (green without a
  code change). Disposition changed to: rejected with evidence (`po.read-items.test.ts` guard).
- BE1-b3-F1: fixed (active PO of the Work Order month; tests for a future-month candidate).

## Round 2 (delta `862c4eefb..a2f8933bc`: T13 and fixes A, B, R003; 4 slices, high)

- d1 APPROVED (tracking, Delivery, BR22, N14), d2 APPROVED (auto-start, payment 404), d3 APPROVED (fix A and the R003 move).
- d4 REVISE: BE2-d4-F1 (medium) `incoming.coverage.test.ts:169` lost the amend refusal assertion. Accepted; fixed in
  `3a93030d6` (item-line test calls the real `amendPurchaseOrder`: 599 → 422 at `items.0.ordered_qty`, 600 passes).

## Round 3 (`3a93030d6`, slice d4)

- d4 APPROVED. No finding.

Closed: APPROVED (all slices) at `3a93030d6`.
