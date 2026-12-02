# CODE review r2 — item stock FG reject, track fe (S7b)

- Stage: CODE (Full tier), track fe, round 2 (delta only).
- Reviewed commit: `3fbf663af`; delta `b25522da6..3fbf663af` (fix commits `60018adb4`, `dcc148561`, `27ac4de9d`, `4fc3c15b4`, `3fbf663af`; 31 files).
- Reviewer: AGY (agy:gemini-4-neon-high), two slices in the detached review worktree. No file written.
- Round 1 record: `docs/reviews/2026-12-02-item-stock-fg-reject-code-fe-r1.md`.

| Slice | Round 1 findings | Dispatch | Verdict |
|---|---|---|---|
| R2A | FA-F1 to FA-F6, O-F1, FB-F1 to FB-F9 | `ctx_558a6333970f` | REVISE: 13 fixed; O-F1, FB-F1, FB-F7 partly; 1 new high, 2 new low |
| R2B | FC-F1 to FC-F5, FD-F1 to FD-F9 | `ctx_be76afd0c5cd` | REVISE: 11 fixed; FC-F2, FC-F4, FD-F7 partly (code fixed, no test); 1 new medium, 2 new low |

The shared hook change (`apps/web/src/hooks/use-command-outcome.ts`: `execute` gets the attempt target as a fourth argument) breaks no caller (both slices checked `use.tracking.ts`, `use.stock.ts`, `use.reject.ts`, `use.command-outcome.test.tsx`).

## New findings and dispositions

The orchestrator read `reject-panel.tsx:120-127` and `reject-detail-screen.tsx:28-52` before the dispositions. Every finding is accepted.

| ID | Severity | Path | Finding (short) | Disposition |
|---|---|---|---|---|
| R2A-R2-F1 | high | `reject/components/reject-panel.tsx:124` | The uncertain notice shows `error.message` of every `ApiClientError`, so a 5xx loses the DS-M07 text and a 429 on resend shows the English limiter text instead of the ui.md:471 toast | accepted |
| R2A-R2-F2 | low | `reject/reject-form.schema.ts:8-15` | A decimal quantity gets "Qty harus berupa angka"; the integer message is unreachable; the test asserts no messages | accepted (the user word is "Jumlah", ui.md:96) |
| R2A-R2-F3 | low | `reject-panel.tsx:155`, `reject-form.tsx`, `reject-file-field.tsx` | Dead `onInvalidFile` and `onInvalidChange` props | accepted |
| R2B-R2-F1 | medium | `reject/components/reject-detail-screen.tsx:29-50` | `checkError` stays as a red page Alert after the dialog closes or a resend succeeds | accepted |
| R2B-R2-F2 | low | `reject-detail-screen.tsx:44`, `reject-history-screen.tsx:28` | "Coba Lagi" outside `AlertDescription`; error-view h1 without its class | accepted |
| R2B-R2-F3 | low | `reverse-reject-dialog.test.tsx` | `as unknown as` casts without a reason comment | accepted |
| O-F1 (partly) | low | `reject/reject.service.ts:6-9,24` | Five service functions are still long one-line functions | accepted |
| FB-F7 (partly) | low | see R2A-R2-F2 | – | accepted with R2A-R2-F2 |
| FC-F2, FC-F4, FD-F7 (partly) | low | `stock-list.test.tsx`, `reject-history-screen.test.tsx` | Code fixed, tests missing: unmount during an upload, the file of another row hidden, "Coba Lagi" on Riwayat Reject | accepted |

## Fix plan

One continuation to the fe executor (batch R2). Round 3 reviews the delta `3fbf663af..<fix head>`.
