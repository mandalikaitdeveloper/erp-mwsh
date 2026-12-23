# QC full inspection: CODE review of the web track, round 2

- Reviewed commit: 4339d16a5 (`git diff 1ad37df2a..4339d16a5 -- apps/web docs/reviews`, the fixes of round 1 and T30)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, new session, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (2 high, 3 medium). F1 to F13 of round 1 are closed

The orchestrator checked each finding against the code before its disposition.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | Lot A is saved, and the refresh shows A as counted before the answer. The dialog then changes to lot B and keeps the entries of A, because both are a first check | Accepted. The dialog keeps the sent lot until the answer is sure, and entries never pass to another lot |
| F2 | high | A draft from before the change names no stage. The follow-up of a HOLD can return as a first check with a Total Issue of 0 that nobody typed. An old "Cek lagi" draft is always lost | Accepted. Such a draft returns only its typed data; QC chooses the outcome and types the total again |
| F3 | medium | A user who only opens and closes the follow-up of a HOLD deletes the waiting draft of the first check | Accepted. A draft that does not fit stays stored until the user types in the other stage or saves |
| F4 | medium | After a sure refusal the draft is read again, and its late answer removes the message | Accepted |
| F5 | medium | An open "Koreksi Hitung" still sends after the page shows the move of its HOLD (BR18) | Accepted. The dialog stops when the key is missing |
