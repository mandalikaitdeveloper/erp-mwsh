# QC full inspection: CODE review of the web track, round 1

- Reviewed commit: 1ad37df2a (`git diff e6cc723b0..1ad37df2a -- apps/web docs/reviews`, tasks T17 to T21 and T8)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (6 high, 5 medium, 2 low)

The orchestrator checked each finding against the code before its disposition. No fix changes an approved rule.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | The answer to "above tolerance" reads the form again with the newest facts. A move behind the open question turns a Release into a full count that QC did not confirm | Accepted. The question keeps the checked request; a changed lot ends the question |
| F2 | high | A count draft of the first check returns under the follow-up of a HOLD. "Release" then sends the hidden HOLD choice and quantity of the draft | Accepted. The entries belong to their stage and HOLD |
| F3 | high | "Cek lagi" copies the issues of the sample. After a move they become issues of the sort result, so 9 units count twice | Accepted. The sort result starts without a total and without issue lines |
| F4 | high | An open move dialog moves the HOLD that replaced the one it opened on | Accepted. The dialog keeps the HOLD it opened on |
| F5 | medium | The correction of a Release without a result offers choices that the server refuses, because the order is open again after the reversal | Accepted. The replacement is a full count (api.md → Cases while a HOLD is open). This replaces the note of T19 that kept it |
| F6 | medium | A chosen standard without a reason blocks the sort result while its field is hidden | Accepted. The chosen standard counts only in the stage that sends it |
| F7 | medium | While a Release has an unknown result, a move makes the locked dialog show other entries than the ones sent | Accepted. The locked dialog shows the sent attempt |
| F8 | high | "Mulai dari awal" stays on while a restored draft has an unknown save | Accepted. Older than this change, in a changed file; `incoming-final-dialog.tsx` already hides it |
| F9 | high | No test proves the account change on a resend, or a new key after a first refusal that ends the command, with the same input | Accepted. New hook tests |
| F10 | medium | `incoming-detail.tsx` has 411 lines (F003) | Accepted. Split |
| F11 | medium | The Hold panel has its own copy of the rule "destructive test at its Re" | Accepted. It calls the shared rule |
| F12 | low | The first error focus of the count dialog can land on a disabled radio | Accepted |
| F13 | low | A typed Total Issue of 0 goes away when a sort draft returns without "Jumlah diperiksa" | Accepted, with the stage of F2 and F3 |

Point (c) of the request, weights equal to those of the HOLD, needs no fix. The server points wait for the merge.
