# Review: CI frontend-ui timeout and more shards — DESIGN round 3

- Stage: DESIGN (workflow-docs review, whole branch after the scope change)
- Reviewed commit: a34a0cb737
- Reviewer: codex:gpt-6-luna, effort high (CLI `codex exec -s read-only`, `CODEX_HOME=~/.codex`)
- Author: claude:sonnet-5-5 (T1, T2), claude:opus-5-5 (plan)
- Diff: `git diff staging..a34a0cb737`
- Earlier rounds: `docs/reviews/2026-12-28-ci-fe-ui-timeout-design-r1.md`, `docs/reviews/2026-12-28-ci-fe-ui-timeout-design-r2.md`

## Verdict

REVISE — one T1 Verification still has the old scope, and the ledger has no ARC self-review row.

## Findings

- F1 [medium] `docs/plans/2026-12-28-ci-fe-ui-timeout.md:25` — the T1 Verification does not name the shard matrices, the divisors, or the `docs/testing/ci.md` update. Fix: name the matrices 6 and 3, the divisors `/6` and `/3`, and the `ci.md` update. → fixed in the next commit.
- F2 [medium] `docs/plans/2026-12-28-ci-fe-ui-timeout.md:50-56` — the ledger has no `self-review <code>` row before the hand-off. Fix: add the `self-review ARC` row (flow §7). → fixed in the next commit.

The reviewer found no defect in the workflow, `docs/testing/ci.md`, or lesson L669.

## Candidate lessons

None.
