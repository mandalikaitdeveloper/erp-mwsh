# Workflow DESIGN review r1 — committed security scan

Reviewed commit: 9b383f2c843c753036ae610ce089297fd1903d67
Reviewer: Claude Code 2.1.311, Claude Opus, high; read-only tool allowlist.
Verdict: REVISE

## Findings and dispositions

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | Medium | The lesson cause blamed default refs, but the script defaults to main and HEAD; the actual cause is that git diff ignores the working tree. | Corrected the cause and made commit order the guard. |
| F2 | Medium | Frontend verification and security-review instructions also allowed scans before commit. | Added committed-only scan order to bug-fix, frontend-verify, and frontend-security-review skills. |
| F3 | Low | A local main ref may be stale; a two-ref diff could include changes from another merged branch. | The instructions now fetch origin/main and use its merge base with HEAD. |
| F4 | Low | The evidence file must be committed for the scan to find it; the output also needs a clear destination. | The instructions now require committed source and evidence, record the last line in Re-review and the bug report, commit the evidence update, then rerun the scan. |
| F5 | Low | The lesson used “reviewed commit” before code review and its command used HEAD. | Changed the rule to commit source and evidence, scan the branch range, and commit the recorded result. |
