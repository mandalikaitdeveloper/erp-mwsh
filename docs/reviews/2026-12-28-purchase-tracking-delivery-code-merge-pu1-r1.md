# CODE review — purchase-tracking-delivery, staging merge after PU1 #1173

- Reviewed commit: `9fd1f3da13` (merge `575a5efb9c` of origin/staging `ff072e5303`, then the test fix `9fd1f3da13`; previous approved head `dccc5cba4f`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; detached review worktree; `git status --short` empty after the run
- Scope: the lessons index resolution (L673 and L674), the replaced ETA test, and semantic conflicts in the files that PU1 and PU4 both changed
- Verdict: APPROVED (0 findings)

## Cause of the fix

PU1 runs the completeness gate again at approve (`runPublishChecks`, PU1 BR6). The PU4 test "writes no PO ETA row when the PO has no ETA" cleared the ETA and approved, so it now got 422 PO_INCOMPLETE. The fix replaces it with two tests: approve without an ETA answers 422 PO_INCOMPLETE and writes no ETA row, and `insertInitialPoEta` writes nothing for a null ETA (PU4 BR19).

## Reply

Verdict: APPROVED  
Findings: none
