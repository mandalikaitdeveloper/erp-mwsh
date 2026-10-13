# User Signatures — FE Review, Round 2 (Codex cross-review)

- Reviewed commit: `0bad3327` (changes since round 1: `c605a652`, `6a2e8e78`, `dd49e0b5`, `0bad3327`)
- Reviewer: Codex CLI, read-only (pasted reply). Fixes: Claude Code (cc/claude-opus-5-5)

## Verdict

REVISE. FE1 and FE3 are resolved, and the failure-path tests and gate results are recorded. FE2 is still open because browser verification and evidence consistency are unfinished. The reviewer found no new code bug.

## Findings

### FE2 — medium (carried over)
- Path: `docs/superpowers/plans/2026-10-13-user-signatures.md` (Evidence Log rows "9 browser" and "10.2 acceptance")
- Evidence: the "9 browser" row is NOT PERFORMED and requires verification or a skip decision before Task 10. Even so, Task 10 is recorded as done, and the acceptance row claims all criteria were verified automatically. Automated tests do not prove responsive layout, keyboard/focus, or the visual preview flow.
- Fix proposed: record the browser result or an explicit skip decision with its limitations, and correct the acceptance mapping to separate automated evidence from unchecked visual behavior.
- Disposition: **PARTIALLY FIXED**.
  - The "10.2 acceptance" row is rewritten. Each spec §9 criterion now maps to named tests, and the unchecked visual halves of criteria 1–5 (plus responsive layout, keyboard/focus, dark mode) are listed separately.
  - "9 browser" stays OPEN and blocks Task 10 closure until it has a result or an explicit user skip decision.
  - The "10.1 web" rows are annotated. They are counts inconsistent with `dd49e0b5`: a fresh rerun on `0bad3327` gives 1197 and 994 passes, not 1194 and 993.

### FE4 — medium
- Path: `docs/superpowers/reviews/2026-10-13-user-signatures-fe-security-evidence.md`
- Evidence: the artifact says "None required", says the initial review was CLEAN, and records APPROVED on `06f85a6f`. It omits FE1–FE3 and the `c605a652` fix.
- Fix proposed: update the artifact with the findings, their dispositions, the fix commit, the latest test results, and the real re-review status. Keep the security checklist separate from the code/testing review.
- Disposition: **FIXED** (the artifact is rewritten to do exactly that).

## Coverage (reviewer)

All changes since round 1: the ConfirmDialog `catch`, the refetch callback type, the failed-DELETE test, the mutation-error and failed-refetch recovery tests, and the review, security, and evidence-log documents.

## Limitations (reviewer)

Read-only: the reviewer did not rerun tests or gates and did not open a browser. Runner results come from the author's evidence. Integration and merge readiness are not approved.
