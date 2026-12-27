# Review: CI shards restore — DESIGN round 2

- Stage: DESIGN (workflow-docs review, delta round)
- Reviewed commit: 1080eb850d
- Reviewer: codex:gpt-6-luna, effort high (CLI `codex exec -s read-only`, `CODEX_HOME=~/.codex`)
- Author: claude:opus-5-5
- Delta: `git diff 2c5115f8e0..1080eb850d -- .github docs/testing docs/plans/2026-12-28-ci-shards-restore.md`
- Earlier round: `docs/reviews/2026-12-28-ci-shards-restore-design-r1.md`

## Verdict

REVISE — F1, F2, and F4 fixed; F3 still open.

## Findings

- F3 [low] `docs/plans/2026-12-28-ci-shards-restore.md:14` — the recorded `git log` command omits the two file paths. Fix: name both paths in the command. → fixed in the next commit.

## Candidate lessons

None.
