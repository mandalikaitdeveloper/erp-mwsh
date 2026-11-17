# PLAN review r2 — act-as

Reviewed commit: e7373a031696f9dc7207592555edd04238135675
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only` (new session)
Author: Claude Code (claude-opus-5-5)
Target: delta `git diff 068906bd4..e7373a031 -- docs/plans docs/modules/act-as docs/architecture`; previous round `docs/reviews/2026-11-17-act-as-plan-r1.md`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] F2 is fixed: T7, T8, T12, and T13 specify bounded query shapes and record the D09 review. F1 remains open because the planned end test covers `expires_at`, but not the Redis key’s later TTL expiry.

Findings:
- id: F1
  severity: medium
  rule: BR11, D14
  path: docs/plans/2026-11-17-act-as.md:60
  evidence: T13 tests “an end after `expires_at`.” The key TTL extends 86,400 seconds beyond `expires_at` (`docs/modules/act-as/data.md`), so this does not test an end after TTL. Once TTL removes the key, compare-and-delete cannot succeed, and the described rule writes no end entry.
  fix: Add a post-TTL case to T13 and define its expected response and log behavior. If BR11 requires an end entry, retain enough state to write it once after key expiry.

Coverage: Read the prior review; checked the delta for the ADR, `data.md`, `flow.md`, and plan; checked rules D09, D14, T07, and T09.  
Limitations: Did not reread the full target or run tests and gates, as instructed.
## Dispositions

- F1 (medium): accepted as a missing definition, not as a reason to keep more state. Q21 (user, 2026-11-17) already says a closed app writes no end entry and the start entry holds the end time. `api.md` (DELETE row) and `flow.md` (expiry row) now define the post-TTL end: 200 with `ended: false`, no entry, safe to repeat. Plan T13 Verification names the case.

Candidate lessons: none. The gap was a missing edge case in a definition that r1 changed.
