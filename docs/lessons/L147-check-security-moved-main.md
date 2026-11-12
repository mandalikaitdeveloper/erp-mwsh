# L147 — check:security reads main's new files

Date: 2026-11-12 · Area: tooling · Source: verify · Status: active
Keywords: check:security, merge-base, two-dot, main, evidence, frontend-security-review

## Symptom

`backend-verify` step `security` on a backend-only branch failed with `EVIDENCE Evidence is missing frontend-security-review`. The same check passed one hour earlier on the same branch.

## Cause

`scripts/check-security-quality.ts:276` runs `git diff --name-only main HEAD`, a two-dot diff. After a fetch, `main` held PR #299 with `apps/web` files. The diff listed those files as changes of this branch, so the script asked for frontend evidence.

## Rule

When main moved past the fork, run check:security with --base set to the merge-base.

## Guard

none yet. Follow-up: default the base to `git merge-base main HEAD` in `scripts/check-security-quality.ts` (needs a `chore/` branch and a reviewer).

## Evidence

`bun scripts/check-security-quality.ts --base $(git merge-base origin/main HEAD) --head HEAD` → `security-quality: PASS (14 changed files, 1 security scope(s))` on branch `bugfix/fg-import-revive-paired-rm`.
