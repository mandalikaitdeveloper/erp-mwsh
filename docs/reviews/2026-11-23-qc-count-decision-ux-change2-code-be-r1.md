# CODE review r1 — qc-count-decision-ux change 2, be track

- Stage: CODE (track) · Reviewed commit: `e856ebe75` (`d891e10bb..e856ebe75`, worktree `qccdux-be`) · Round 1
- Reviewer: Codex 0.171.0 `gpt-6-luna` high, `codex exec -s read-only` (builder Claude Sonnet)
- Verdict: REVISE (1 medium), accepted. The reviewer confirmed: one transaction for reversal and replacement, the shared count function on both paths, the over-receipt bound after the reversal, the replacement inside the idempotency hash, per-kind authorization (BR15) with 401/403 tests, 422 detail paths, no N+1.

| ID | Severity | Disposition |
|---|---|---|
| F1 | medium | accepted: parallel race tests (same key; two different corrections of one source count) with a held lock |
