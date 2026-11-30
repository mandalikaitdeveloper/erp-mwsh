# L366 — Change docs/product-context.md only after the plan approval

Date: 2026-11-30 · Area: process · Source: verify · Status: active
Keywords: check:plan-gate, product-context, design, vocabulary, planning paths, plan gate, branch-finish

## Symptom

The branch-finish gate of production recipe ran `bun run check:plan-gate`. It failed on the design commit `757ed92`. That commit changed `docs/product-context.md` before the plan was approved.

## Cause

The design worker added three domain terms and a target-domain note to `docs/product-context.md` in the design commit. That file is not a planning path of flow §5 → Plan gate. Nobody ran `check:plan-gate` before the finish, so the order error stayed hidden for 90 commits.

## Rule

Before the plan approval, write a new domain term in the module docs; change docs/product-context.md in a plan task.

## Guard

`bun run check:plan-gate` names the commit. Run it after the start bundle commit, not only at branch-finish. A candidate owner line is the vocabulary step of `.agents/skills/feature-design/SKILL.md`. It is a follow-up for a fold branch.

## Evidence

`check:plan-gate` output on `519bdfd43`: "757ed92 docs(production): design recipe: docs/product-context.md changed before the plan is approved". The history stays: a rewrite of 93 commits with track merges costs more than the recorded deviation. Plan ledger row "branch-finish gate".
