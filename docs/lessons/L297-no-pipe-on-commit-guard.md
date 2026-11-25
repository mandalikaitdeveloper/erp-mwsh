# L297 — No pipe on commit guards

Date: 2026-11-25 · Area: shell · Source: execution · Status: active
Keywords: pipe, tail, exit-code, pipefail, lessons-check, commit, guard

## Symptom

The command `lessons.ts check 2>&1 | tail -1 && git add ... && git commit ...` printed `lessons: 1 error(s)`.
The commit `94711704e` still ran.

## Cause

A shell pipe returns the exit code of its last command. `tail` exited 0, so `&&` did not stop the commit.
The zsh session has no `pipefail`.

## Rule

Never pipe a check that guards a commit; a pipe returns the exit code of its last command.

## Guard

`.agents/skills/lessons-learned/SKILL.md` → step 5 says not to pipe the check into `tail` or `grep` (L297).
Redirect the output to a file, then test the exit code before `git commit`.

## Evidence

Branch `chore/calc-purity-arch-test`: commit `94711704e` with a long L274 sentence, fixed in the next commit after a redirected check.
