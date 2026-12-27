# Review: CI shards restore — DESIGN round 1

- Stage: DESIGN (workflow-docs review)
- Reviewed commit: 2c5115f8e0 (change commit ed7a6a169c)
- Reviewer: codex:gpt-6-luna, effort high (CLI `codex exec -s read-only`, `CODEX_HOME=~/.codex`)
- Author: claude:sonnet-5-5 (T1), claude:opus-5-5 (plan)
- Diff: `git diff dd81b1b4e2..2c5115f8e0 -- .github docs/testing docs/plans/2026-12-28-ci-shards-restore.md`

## Verdict

REVISE — two references cite the wrong lesson, and the staging history claim cannot be verified without git.

## Findings

- F1 [low] `.github/workflows/sop-gate.yml:204` — `L386` concerns shell loops; the runner memory rule is `L385`. Fix: change to `L385`. → fixed in af391b9e7f.
- F2 [low] `docs/testing/ci.md:93` — the SOP gate row repeats `L386`. Fix: change to `L385`. → fixed in af391b9e7f.
- F3 [low] `docs/plans/2026-12-28-ci-shards-restore.md:14` — the claim that no later commit touches the files is not verifiable without git. → the plan Design 1 now names the `git log` evidence.
- F4 [low] `docs/plans/2026-12-28-ci-shards-restore.md:54` — the Lessons field is a template placeholder. → filled.

The reviewer confirmed: matrix legs, conditional steps, shard flags, timeouts, per-shard services, `ci-ok` aggregation, and the workflow header are consistent. The new Rules bullet meets the 25-word limit.

## Candidate lessons

None.
