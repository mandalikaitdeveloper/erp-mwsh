# Item stock S7e — DESIGN review r2

Reviewed commit: 250fcfc92 (delta ed3a79957..250fcfc92)
Reviewer: Codex CLI via Orca (dispatch ctx_255b8000088c), model gpt-6-luna, effort high
Author: Claude Code (claude-opus-5-5)

```text
Verdict: APPROVED
Summary: F1 is fixed by defining uploads as version-exempt and serializing them with document row locks. F2 is fixed by labeling the reservation behavior as planned and documenting the current GOOD-only guard.

Findings:
- None.

Coverage: Checked the Round 2 diff only, including the F1/F2 disposition notes, API request rules, disposal flow, ledger change description, and codebase finding delta.
Limitations: Did not re-read the full target or inspect runtime behavior; review was limited to the requested design delta.
```

Result: APPROVED at 250fcfc92. The DESIGN loop is closed.
