# L118 — Parallel branches took the same lesson ids

Date: 2026-11-11 · Area: process · Source: execution · Status: active
Keywords: lessons, id, collision, merge, main, README, renumber, parallel, branch

## Symptom

`git merge origin/main` on `feature/forecast-discontinue` stopped with `CONFLICT (content): Merge conflict in docs/lessons/README.md`. PR #257 (`fg-trash-paired-rm`) had merged its own L112 and L113 while this branch also had L112, L113, and L114.

## Cause

`lessons.ts new` takes the next id from the local index. Two branches that run at the same time therefore take the same ids. Nothing checks the ids against `origin/main` before the merge.

## Rule

When a main merge conflicts in the lesson index, renumber this branch's lessons and every citation.

## Guard

`.agents/skills/branch-finish/SKILL.md` → 3. Docs and records: the line that ends with `(L118)`. The merge conflict in `docs/lessons/README.md` still shows the collision.

## Evidence

Merge commit `6b99a74b`: this branch's lessons became L115, L116, and L117, with every citation in the plan, the review records, and three skill lines.
