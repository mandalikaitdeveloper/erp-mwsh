# Review: hotfix covers an urgent change (workflow docs, DESIGN)

Branch: `docs/hotfix-urgent-change` · Plan: `docs/plans/2026-11-28-hotfix-urgent-change.md`
Author: claude:opus-5-5 · Reviewer: codex:gpt-6-luna, effort high (user choice at the Plan stop,
2026-11-28) · Transport: Orca worker in `../ERP-FLAMBOYAN-review-urgent`, run `run_553af44dd21d` · Cap: 3

## Round 1 — reviewed commit `c114e4ec6` (base `0071c9e61`)

Dispatch `ctx_8db3ca1c05c4`. Verdict: REVISE.

| ID | Sev | Path | Finding | Disposition |
|---|---|---|---|---|
| F1 | low | `.agents/skills/branch-finish/SKILL.md:43` | `grep -cxFf` prints 0 but exits 1, so the pass result reads as a failed step | Accepted. `comm … \| wc -l` and `git cherry … \| awk`, both exit 0. Fixed in `261027096` |
| F2 | medium | `docs/ai-development-flow.md:145-148` | The SHA check misses a cherry-picked `staging` commit, and an early `<old base>` can rewrite `staging` commits | Accepted. Added the same-patch check (`git cherry`), defined `<old base>`, and a log check before the rebase. Probe: main + cherry-pick of `5f49a2b2a` → same-patch `1`; both hotfix branches → `0`. Fixed in `261027096` |

Candidate lessons: none yet (caught in review of new text).

## Round 2 — reviewed commit `d5d3af3b2` (delta from `c114e4ec6`)

Dispatch `ctx_08481da7c285`. Verdict: REVISE. F1 and F2 fixed.

| ID | Sev | Path | Finding | Disposition |
|---|---|---|---|---|
| R2-F3 | medium | flow `:145-147`; `branch-finish/SKILL.md:41-43` | Checks read possibly stale `origin/*` refs; `wc`/`awk` can mask a failed git query | Accepted. Fetch both refs and `rev-parse --verify` first, then `set -o pipefail`. Probe: a bad ref now exits non-zero |
