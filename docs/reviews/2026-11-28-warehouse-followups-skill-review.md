# Review: warehouse follow-ups, skill edit (T3, issue #502)

Plan: `docs/plans/2026-11-28-warehouse-followups.md` · Builder: claude:opus-5.5
Reviewer: codex:gpt-6-luna, effort `low` (user choice, 2026-11-28), `codex exec -s read-only` in an Orca terminal · Cap: 3 rounds
Stage: DESIGN, workflow-docs review (flow §2.0: a skill edit needs a reviewer of another model family)

## Round 1

Reviewed commit: `1754613e9` · Diff: `488f1c651..1754613e9` · Verdict: **REVISE** (1 medium, 1 low)

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | L329 Cause said the base `Card` carries `py-6 gap-6`; `apps/web/src/components/ui/card.tsx:10` has `py-5` and `gap-4` | Accepted. Fixed in `bd3727a67` (Cause names `py-5 gap-4`) and `04ce84a7d` (keyword `py-5` in the lesson and its index row) |
| F2 | low | The `frontend-ui` padding rule did not say which padding the `Card` reset applies to | Accepted. Fixed in `bd3727a67`: the rule says vertical padding and names the base `py-5 gap-4` |

Candidate lessons: none (both are one-step slips in a lesson text).

## Round 2 (delta only)

Reviewed commit: `04ce84a7d` · Delta: `1754613e9..04ce84a7d` · Verdict: **APPROVED**, no findings. The reviewer
confirmed both rules match the real classes, meet the writing limits, and that the L329 Guard points at the rule.

This approval covers the skill and lesson files of this plan. Later commits that only add review records, evidence,
or plan Record lines keep it valid (`.agents/prompt-review.md` rule 4).
