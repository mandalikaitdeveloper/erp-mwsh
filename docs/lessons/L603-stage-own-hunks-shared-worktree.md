# L603 — Stage only your own hunks in a shared worktree

Date: 2026-12-19 · Area: process · Source: execution · Status: active
Keywords: git add, stage, hunk, worktree, concurrent, session, docs, commit

## Symptom

T3 of `docs/plans/2026-12-19-qc-print-form-templates.md` edited `docs/modules/qc/final-decision/ui.md`. Before the commit, `git diff --stat` showed eight more changed docs files, and the same `ui.md` held hunks of another session ("planned" became "implemented").

## Cause

Two agent sessions worked in one worktree on one branch (also L573). The other session had uncommitted edits in the files of this task. A plain `git add <file>` stages every hunk of the file, so it would commit the other session's work under this task.

## Rule

Read git diff of each file before you stage it; stage only your hunks. Another session may edit the worktree.

## Guard

None yet (no script check). The agent read `git diff` per file and staged only its own hunks with `git hash-object -w` and `git update-index --cacheinfo`, because `git add -p` is interactive.

## Evidence

Commit `3d588ece3` holds only the Prints hunk of `final-decision/ui.md`; `git status` after it still lists the other session's eight files as modified.
