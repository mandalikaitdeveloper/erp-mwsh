# L280 — Two branches took the same ADR number

Date: 2026-11-24 · Area: process · Source: verify · Status: active
Keywords: adr, number, collision, merge, main, architecture, renumber, parallel

## Symptom

`git merge origin/main` conflicted in `docs/architecture/README.md`: this branch and `chore/api-test-speed` (#422) both added ADR 0011 on the same day.

## Cause

Each branch took the next free ADR number from its own base. Nothing compares the number with `origin/main` before the merge, so the second branch finds the collision only at the merge conflict.

## Rule

Before you merge main, compare new ADR numbers with origin/main; renumber this branch's ADR and its citations on a collision.

## Guard

`.agents/skills/branch-finish/SKILL.md` §3 has the rule line with `(L280)`, next to the AC and AB id check (L141).

## Evidence

Merge commit `ef572e7a7` (`0011-data-retention.md` renamed to `0012-data-retention.md`, citations changed).
