# DESIGN review r2 — production recipe (item slice S3a-1)

- Reviewed commit: 39022b742 (delta `git diff 3256c9cac..39022b742`, 110 lines)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker, detached review worktree, `git status` clean before and after
- Previous round: docs/reviews/2026-11-30-production-recipe-design-r1.md
- Verdict: APPROVED

Summary: [Certain] The README change removes the same-version replay claim, and AC22 now tests the default columns without DESCRIPTION. No new defect in the delta, lesson L355, the lesson index, or the r1 record.

Findings: none

Coverage (reviewer): the r1 record, the README delta, lesson L355 and its index line, the added r1 record; both ACCEPTED findings fixed.
Limitations (reviewer): no tests or gates (docs only); review limited to the delta.

DESIGN loop closed at round 2. The user approves the docs in the start bundle (review-loop.md → What a passing loop closes).
