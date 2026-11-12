# L138 — Keep an unreleased migration last after a main merge

Date: 2026-11-12 · Area: database · Source: execution · Status: active
Keywords: migration, timestamp, order, merge, main, rename, prisma

## Symptom

After a merge of `main`, the unreleased migration `20261111120000_fg_rm_pair_invariant` sorted before `20261111160000_rm_planning_notes` from `main`. A database with the `main` migration would apply the branch migration out of order.

## Cause

The branch created its migration folder before `main` merged a migration with a later timestamp.

## Rule

After merging main, rename an unreleased migration that sorts before main's newest migration.

## Guard

None yet. Follow-up for the next fold: add a check to `branch-finish` §1 that the branch's new migrations sort after every migration on `origin/main`.

## Evidence

Commit ee7dac6b (rename to `20261112090000_fg_rm_pair_invariant`; both worktree databases updated in `_prisma_migrations`).
