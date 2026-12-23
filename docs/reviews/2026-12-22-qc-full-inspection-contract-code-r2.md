# QC full inspection: CODE review of the contract track, round 2

- Reviewed commit: a16adf447 (delta `git diff 0e9b5c5c1..a16adf447`)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (1 medium). F2 to F10 closed; the reasons for the rejected F3 and F8 accepted

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | A lot that another transaction has not committed cannot be locked, and the I5 guards go on without the lock | Accepted. Both guards refuse a lot that they cannot lock (`qc_full_inspections_lot_visible`), before they read the history. Probe: one case for each kind |
