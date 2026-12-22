# CODE review of the QA r1 test delta, round 2 — QC batch per box line

- Reviewed commit: `31ac94a08` (delta `e6549f752..31ac94a08 -- apps/`, test-only commit `5eeec65e6`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) be worker
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-delta-qa1-r1.md`

## Reply

Verdict: APPROVED
Summary: [Certain] The AC84 test fixes F1 and F2, and I found no new defect in the delta.

Findings:
None

Coverage: I checked e6549f752..31ac94a08 against T06, L235, AC84, BR58 and BR61 in incoming.internal-batch-suggestion.routes.test.ts:170-204. The pinned January 15, 2027 clock keeps the December 18 receipt within the six-month window and resets in finally. The November SJ and January clock would yield 2611-IMP-001 and 2701-IMP-005 respectively. Only the December receipt yields SJ-2612-IMP-002 after SJ-2612-IMP-001 on another Incoming. I traced the unmarked open lot, GET without received_on, PATCH, stored number, lot mark, single history change and stored reread.
Limitations: Static review only. Per instructions, I did not rerun tests, gates or the two reported mutations.

## Dispositions (QA, 2026-12-22)

- Verdict APPROVED. `31ac94a08` is the approved commit for POLICY.md → Manual merge rule item 3; later commits add only review records, QA report edits, and ledger rows.
