# PLAN review r3 — act-as

Reviewed commit: c84c5bd9fdb91a7f6a97b7cd6bfad17ac0c17a7a
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only` (new session)
Author: Claude Code (claude-opus-5-5)
Target: delta `git diff e7373a031..c84c5bd9f -- docs/plans docs/modules/act-as docs/architecture`; previous round `docs/reviews/2026-11-17-act-as-plan-r2.md`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] The delta adds the post-TTL case required by r2 F1 and matches Q21. T13 still leaves its “after `expires_at`” case ambiguous, so it can conflict with the new post-TTL expectation.

Findings:
- id: F1
  severity: medium
  rule: BR11, D14
  path: docs/plans/2026-11-17-act-as.md:60
  evidence: T13 says “an end after `expires_at`” writes exactly one end entry, then says an end “after the key TTL” writes no entry. Since the key TTL occurs after `expires_at`, the first case can include the second.
  fix: Specify that the one-entry case occurs after `expires_at` but before the key TTL.

Coverage: Read the r2 review first. Checked the delta for `api.md`, `flow.md`, and T13 plus the ledger; checked README Q21.  
Limitations: Did not reread the full target or run tests and gates, as instructed.
## Dispositions

- F1 (medium): accepted. T13 now bounds the one-entry case: after `expires_at` but before the key TTL, while the key still exists. The post-TTL case stays as r2 defined it.

Candidate lessons: none. A wording gap in one Verification cell.
