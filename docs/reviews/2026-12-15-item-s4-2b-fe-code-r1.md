# Review — item S4-2b fe track (QC Warehouse flow, Penyerahan, ship date input), CODE rounds 1–2

- Reviewer: codex gpt-6-luna high (Orca, detached review worktree). Range: `9b78b7a49..0404021b3` (branch `feature/item-s4-2-qc-b-fe`).
- Round 1 (`946767765`, 5 slices): f2 QC Issue APPROVED; f4 tracking and ship date (BR39) APPROVED; f5 PO receipt APPROVED;
  f1 QC Incoming REVISE (first reply lost its shell; finished after a nudge); f3 Penyerahan REVISE.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| FB1-f1-F1 | medium | `incoming-receive-dialog.tsx:131`: a 422 `QC_DESTINATION_NOT_ALLOWED` without a details path is not mapped to a Tujuan field; `isQcDestinationNotAllowedError` unused | Accepted. Fixed in `0404021b3` (path → item field; no path → every sent Tujuan field; 2 tests, the no-path case RED first) |
| f3 | should-fix | The Penyerahan list lacks the PO column | Rejected: `penyerahan-columns.tsx:37-38` had the column at `946767765` and the list test asserted it; the reviewer withdrew it in round 2. `0404021b3` changes the null text to "-" (ui.md) with a test |

- Round 2 (`0404021b3`): f1 APPROVED, f3 APPROVED.
- Lesson: no lesson.

Closed: APPROVED (all slices) at `0404021b3`.
