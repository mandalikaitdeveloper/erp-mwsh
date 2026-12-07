# PLAN review — item recipe line unit (F1)

Reviewer: Codex `gpt-6-luna`, effort high (user choice, 2026-12-07), Orca worker, run `run_8c7ad092fe71`, detached review worktree.
Author: Claude Code `claude-opus-5-5`. Target: `docs/plans/2026-12-07-item-recipe-line-unit.md` with the F1 module docs (DESIGN approved at `f04bad846`).

| Round | Commit | Verdict | Findings | Disposition |
|---|---|---|---|---|
| 1 | `d743bd942` | REVISE | F1 medium: the FE preview would need the helper that T7 adds. F2 low: the held-lock race cases are not explicit per write path | F1 rejected with evidence: T4 creates `packages/shared/src/lib/unit-ratio.ts` (Files cell, N2); T7 only rewires the API wrapper. Text clarified in T13 and N2 (`018ce5b75`). F2 accepted: T10 names AB21a, AB21b, AB22a, AB22b |
| 2 | `018ce5b75` | APPROVED | none | – |

Candidate lessons: none. F1 came from a misread of a dense task row; the clarified text names the source task inline.
