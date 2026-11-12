# L141 — Module README AC and AB ids collide on a main merge

Date: 2026-11-12 · Area: docs · Source: execution · Status: active
Keywords: merge, main, acceptance, abuse, AC, AB, id, collision, module README, renumber

## Symptom

`git merge origin/main` stopped with a content conflict in `docs/modules/inventory/fg/README.md`. Both sides had added rows `AC17`, `AC18`, and `AB23` with different meanings.

## Cause

Two branches designed changes to the same module in parallel. Each took the next free AC and AB ids from the same base, so the ids collided. Git shows this only when the rows touch; ids that land apart merge silently as duplicates.

## Rule

Before merging main, compare module README AC and AB ids; renumber this branch's colliding ids and update every citation.

## Guard

none yet. Follow-up: add the rule to `orchestrator` O7 and `branch-finish` §3 next to L118, on a `docs/` branch with a reviewer.

## Evidence

Merge commit `16c31bc1` (`feature/rm-paired-fg-stock` with PR #289). Plan `docs/plans/2026-11-12-rm-paired-fg-stock.md` amendment A2 renumbered AC17 to AC21, AC18 to AC22, and AB23 to AB27. The merge commit also renamed the ids in the comments of `paired-fg-stock-setting.routes.test.ts`. The security evidence files keep the old ids as history.
