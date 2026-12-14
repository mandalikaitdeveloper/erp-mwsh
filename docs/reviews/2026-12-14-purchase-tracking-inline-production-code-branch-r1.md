# CODE review round 1: inline production status (Codex gpt-6-luna medium)

Reviewed commit: 015a9045a. Verdict: REVISE. Raw output: /tmp/purchase-tracking-inline/out-code-r1.md

## Dispositions

- **F1 (medium, FF08, DS-M07): a rejected `Batalkan Selesai` closes the confirm dialog.** Rejected. The error channel of this change is the `Alert` above the item table (ui.md → Save and errors). The confirm dialog holds no message area. Keeping it open would hide the notice under the overlay and keep a stale confirm for an item that may have changed. The dialog closes, and the notice explains the state.
- **F2 (medium, FS12, DS-M07): the button stays enabled after an uncertain answer.** Accepted. `TrackingStatusButton` has a `blocked` prop. The items table sets it while a notice with `Muat ulang` is open and clears it after a successful reload (IP-BR7). Tests: `tracking-status-button.test.tsx` (blocked sends nothing), `tracking-items-table.test.tsx` (disabled until `Muat ulang` succeeds). A stale memo dependency (`notice?.reload`) was found by that test and fixed.
- **F3 (medium, FQ07): tests mock the hook, so the rendered row and the key reuse are not proved.** Accepted in part. Added `tracking-detail.test.tsx` cases for the refreshed row after `Tandai Selesai` (`Siap kirim`, `Tepat waktu`, `Batalkan Selesai`) and the rendered 422 message with an unchanged row. The key reuse across a retry is already proved at the hook boundary by `use.tracking.test.tsx` ("reuses the key for a retry of the same payload after a network error") and the request shape by `tracking.service.test.ts` (`setProduction` PUT).
- **F4 (medium, FS12): a 4xx without a body is treated as a confirmed refusal.** Accepted. A refusal is certain only for a 4xx with a body; a bodyless 4xx is uncertain. Test added.
