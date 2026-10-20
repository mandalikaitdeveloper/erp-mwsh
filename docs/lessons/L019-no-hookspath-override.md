# L019 — Commit with plain git; no hooksPath override

Date: 2026-10-20 · Area: shell · Source: execution · Status: active
Keywords: git, commit, hooksPath, permission, denied, hooks

## Symptom

`git -c core.hooksPath=/dev/null commit -F -` was denied by the tool permission: "Permission to use Bash with command ... has been denied". The same commit without the override ran.

## Cause

The agent added the override by habit from repos with slow or failing hooks. This repo installs no Git hooks (`docs/ai-development-flow.md` §8.2), so the override has no effect and only trips the permission check.

## Rule

Run plain git commit; never pass -c core.hooksPath. The repo has no Git hooks.

## Guard

`start-feature` step 1 states the repo has no Git hooks and names the plain `git commit` form. This lesson is the grep target for `hooksPath`.

## Evidence

This session, 2026-10-20, before commit `afc42e39`.
