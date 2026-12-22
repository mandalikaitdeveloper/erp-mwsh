# DESIGN review: the SA hand-off opens a draft PR

Date: 2026-12-22
Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only`
Plan: docs/plans/2026-12-22-team-sa-handoff-draft-pr.md
Scope: `docs/team.md` (Onboarding per position, Hand-offs), `.agents/skills/feature-design/SKILL.md`, `.agents/skills/feature-discovery/SKILL.md`
Prompts and replies: /tmp/team-sa-handoff-draft-pr/review/ (not committed)

Result: APPROVED in round 2 on `c1f020537`. No finding is open.

## Round 1 on `c794e3edf`: REVISE

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | `QA` marking the SA's draft PR ready conflicts with `branch-finish` §5. | Accepted and widened: the CI `positions` job needs a final PR author who holds `QA` (`scripts/check-positions.ts:110`, `:134`). The rule now says: `QA` runs `branch-finish` §5; when the draft PR author holds `QA`, `QA` marks it ready; otherwise `QA` opens the final PR and closes the draft PR with a link. Lesson L638. |
| F2 | low | The PR body has no update rule. | Fixed: the body names the modules and `Next: ARC` at the hand-off; the PRD row stays the source of the current status. |
| F3 | low | The `feature-discovery` clause has no subject. | Fixed: "Then `SA` opens the draft PR". |

## Round 2 on `c1f020537`: APPROVED

"VERDICT: APPROVED. No findings."
