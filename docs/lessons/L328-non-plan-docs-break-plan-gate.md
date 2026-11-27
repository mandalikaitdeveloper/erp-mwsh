# L328 — Keep non-plans out of plans

Date: 2026-11-27 · Area: process · Source: verify · Status: active
Keywords: check:plan-gate, docs/plans, impact, todo, draft, ADR 0018, false positive

## Symptom

`bun run check:plan-gate` failed at `branch-finish` §1 on 6 commits of `feature/items-fg-rm`, for example
`3a2dd7c feat(item): T3 contract lock … changed before the plan is approved`. Both real plans were approved before each
of those commits.

## Cause

`scripts/check-plan-gate.ts` treats every file under `docs/plans/` as a plan and needs all of them approved. The branch
also held `2026-11-26-item-master-v2-impact.md` (an impact map) and `2026-11-27-items-module-todo.md` (a task-order draft that
says "It is not a feature-plan plan"). Neither has an approval line, so the gate counted them as unapproved plans.

## Rule

Keep impact maps and task-order drafts out of docs/plans/; check:plan-gate reads every file there as a plan.

## Guard

`check-plan-gate.ts` now ignores a `docs/plans` file with none of four markers: a `- Plan approved:` line, a
`- Execution mode:` line, a `## Execution Context` heading, or a `## Discovery` heading
(`isPlanDocument`, T25 and T25b; tests in `scripts/__tests__/check-plan-gate.test.ts`; ADR 0018 D3). The two drafts moved to
`docs/modules/item/` (T26). The rule line is in `.agents/skills/feature-discovery/SKILL.md` → Where it writes. The
`scripts/` change needs a reviewer of another model family at branch finish.

## Evidence

`check:plan-gate` output and the per-commit plan map in the ledger row "finish plan-gate" of
`docs/plans/2026-11-27-item-fg-builder.md`; plan 1 approval `55232b68e`.
