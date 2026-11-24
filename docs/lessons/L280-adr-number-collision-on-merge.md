# L280 — Two branches took the same ADR or lesson number

Date: 2026-11-24 · Area: process · Source: verify · Status: active
Keywords: adr, lesson, number, collision, merge, main, architecture, renumber, parallel

## Symptom

`git merge origin/main` conflicted in `docs/architecture/README.md`: this branch and `chore/api-test-speed` (#422) both added ADR 0011 on the same day. The next main merge conflicted in `docs/lessons/README.md`: `bugfix/forecast-group-load-timeout` (#428) and this branch both added L279.

## Cause

Each branch took the next free ADR or lesson number from its own base. Nothing compares the number with `origin/main` before the merge, so the second branch finds the collision only at the merge conflict.

## Rule

Before you merge main, compare new ADR and lesson numbers with origin/main; renumber this branch's file and citations on a collision.

## Guard

`.agents/skills/branch-finish/SKILL.md` §3 has the rule line with `(L280)`, next to the AC and AB id check (L141).

## Evidence

Merge commit `ef572e7a7` (`0011-data-retention.md` renamed to `0012-data-retention.md`, citations changed). Merge after `b13b738f1`: this branch's L279 renamed to L281, its guard citation changed.
