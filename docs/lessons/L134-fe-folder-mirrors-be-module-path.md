# L134 — FE feature folder mirrors the BE module path

Date: 2026-11-12 · Area: process · Source: verify · Status: active
Keywords: parity, orphan, feature folder, check-parity, strict, naming, plan

## Symptom

Before the whole-branch CODE review of the RM notes branch, `bun scripts/check-parity.ts --strict`
failed: `ERROR orphan features/forecast/rm-note — no BE module`. Two track reviews had approved the
code, and the web gate was green.

## Cause

The plan (N7) named the new web folder `features/forecast/rm-note/`. The backend module is
`forecast/rm/note/`. The parity check pairs folders by path. The `fe` tasks ran only the
non-strict check, as the plan template says for a track worktree before the merge. The inline run had
no merge step, so the strict check came late.

## Rule

Name a new FE feature folder by the BE module path; run check-parity --strict in the plan's FE task.

## Guard

`check-parity --strict` in `branch-finish` and before the whole-branch review. The folder is now
`apps/web/src/features/forecast/rm/note/`. Follow-up: a `feature-plan` ownership line: an inline run
adds the strict parity check to the last `fe` task's Verification.

## Evidence

`docs/plans/2026-11-11-rm-notes.md` ledger row "verify parity"; `/tmp/rm-notes/parity-strict.txt`.
