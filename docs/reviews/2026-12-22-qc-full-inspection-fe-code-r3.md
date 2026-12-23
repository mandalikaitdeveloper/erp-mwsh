# QC full inspection: CODE review of the web track, round 3

- Reviewed commit: 05fb45089 (`git diff 4339d16a5..05fb45089 -- apps/web docs/reviews`, the fixes of round 2)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, new session, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (5 medium, 1 low). F1 to F5 of round 2 are closed in their own scenarios

The orchestrator checked each finding against the code before its disposition.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | Entries that are sent before the first read of the storage ends are never written. A lost answer and a lost session then lose them | Accepted |
| F2 | medium | Lot A, then B, then A again: the state of the first visit counts for the second one, so a close before its read deletes the draft of A | Accepted |
| F3 | medium | The final dialog does not tell the draft hook that a save runs, so a late read replaces the refusal and the values | Accepted |
| F4 | medium | A refused lot that left the Incoming goes away without a message, and the next lot opens | Accepted. The dialog says that the lot is not in the list and that its entries are not saved |
| F5 | medium | The text that stops a staff correction replaces the refusal of the correction that was sent | Accepted. The dialog shows both |
| F6 | low | Three regression tests do not prove their rule | Accepted |
