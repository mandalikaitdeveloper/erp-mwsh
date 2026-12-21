# L616 — Compare back-merge lesson ids with folded index rows too

Date: 2026-12-21 · Area: process · Source: verify · Status: active
Keywords: back-merge, lesson, id, folded, index

## Symptom

`bun .agents/skills/lessons-learned/scripts/lessons.ts check` reported 17 errors at branch-finish: main's L538–L545 entry files existed next to staging's folded L538–L545 index rows, and the index order broke.

## Cause

At the T1 merge the collision check compared lesson entry files only. Staging's folded lessons have index rows but no entry files, so their ids looked free.

## Rule

At a back-merge, check main's lesson ids against every staging index row, folded rows included.

## Guard

Guard: `lessons.ts check` catches it at branch-finish. Run it right after the merge commit of a back-merge, before any other task.

## Evidence

Commit `40a6306b2` (renumbered L606–L613), plan ledger row of branch-finish §1.
