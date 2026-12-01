# L386 — Check the directory before a git command in a shell loop

Date: 2026-12-01 · Area: tooling · Source: incident · Status: active
Keywords: zsh, word splitting, loop, cd, worktree, git merge, main checkout, shell

## Symptom

A loop `for pair in "eagleray 380" "ci-drift 385"; do set -- $pair; cd .../$1; git merge ...; git add -A docs; done` ran in zsh. Both `cd` calls failed. The `git merge --no-commit origin/staging` and `git add -A docs` then ran in the main checkout on `staging`.

## Cause

zsh does not split an unquoted `$pair` into words, so `$1` held "eagleray 380" and `cd` failed. The loop did not stop after the failed `cd`, so the git commands ran in the shell's start directory.

## Rule

In a shell loop, run git only after `cd <dir>` succeeds and `pwd` equals the target.

## Guard

The fix used a shell function that returns on a failed `cd` and compares `pwd` with the target before any git command. Recovery: the staged files matched the merge file list exactly, so `git merge --abort` restored the main checkout to its clean state (50e9675ed).

## Evidence

Session 2026-12-01 of `chore/ci-drift-repair`: `git status` in the main checkout showed a merge in progress with 212 staged files; after the abort it showed 0 changes.
