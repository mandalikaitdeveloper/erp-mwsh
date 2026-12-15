# Review — item S4-2a fe track (main Warehouse), CODE rounds 1–2

- Reviewer: codex gpt-6-luna high (Orca, detached review worktree). Range: `73be20515..9ab8eac67` (branch `feature/item-s4-2-qc-a-fe`).
- Round 1 (`ef0519654`, 4 slices): f2 APPROVED (header, main dialog, badge, list column); f3 APPROVED (network section, supply
  dialog, form dialog); f1 REVISE; f4 REVISE.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| FA1-f1-F1 | medium | The update mutation (`use.warehouse.ts:112`) does not map 409 WAREHOUSE_MAIN_LOCKED to "Pindahkan gudang utama dulu" | Rejected. The edit path maps it in `warehouse-form-dialog.tsx:102-103`, tested in `warehouse-form-dialog.test.tsx:51`; delete maps it in `use.warehouse.ts:143-144` (`detail.test.tsx:181`). Round 2 reviewer agreed: the only other update caller (supply dialog) sends supplies only and cannot hit the lock |
| FA1-f4-F1 | medium | A new shipment keeps a stale destination when the main RM holder changes while the sheet is open (`tracking-shipment-documents.tsx:118-122`) | Accepted. Fixed in `9ab8eac67` (create mode follows the current holder; a stored shipment keeps its destination; tests on the rendered value and the request) |

- Round 2 (`9ab8eac67`): f4 APPROVED, f1 APPROVED.

Closed: APPROVED (all slices) at `9ab8eac67`.
