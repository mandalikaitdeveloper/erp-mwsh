# DESIGN review: team roles and flow sync

Branch: `docs/team-roles-flow-sync`. Stage: DESIGN (workflow-docs review, `.agents/prompt-review.md`).
Author: Claude Code (claude-opus-5-5). Reviewer: Codex CLI `gpt-6.1-sol`, effort `high`, `codex exec -s read-only`.
Reviewer choice: the user, 2026-11-15 (codex, effort high).

| Round | Reviewed commit | Scope | Verdict | Findings (high/medium/low) |
|---|---|---|---|---|
| 1 | `c76dab836` | Full diff `main..c76dab836`, 6 slices of at most 10 files | REVISE | 1 / 46 / 10 |
| 2 | `b6b9db696` | Delta, 5 slices | REVISE | 0 / 19 / 4 |
| 3 | `6850fac5d` | Delta, 3 slices | REVISE (1 slice APPROVED) | 0 / 4 / 4 |
| 4 | `be7ff14d7` | Delta, 7 files | REVISE | 0 / 1 / 1 |
| 5 | `7e7f99f2c` | Delta, 3 files | **APPROVED** | 0 / 0 / 1 |

Every finding of rounds 1–4 was accepted and fixed; none was rejected.

Open low finding (not fixed, so the approval stays bound to `7e7f99f2c`):

- R5-F1 (low): `.agents/skills/feature-execute/SKILL.md:176` — the "Order:" sentence has 27 words
  (limit 25). Fix in a later docs change.

Main fix themes: CI glob for the `check-workflow` test (round 1 high), Standard tier order and one
combined DESIGN+PLAN review, executor rule per track, the `ARC (records)` hand-off step, metadata
commits that keep an approval, peer CODE review per track on Full only, QA report replacing the
frontend UIT document.

Lesson L114 was restored as retired in `0a75780e5` (renumbered to L121 at the 2026-11-11 id collision).

Candidate lessons: none new. Slices of at most 10 files and delta rounds cut the findings from
57 to 1 in five rounds.
