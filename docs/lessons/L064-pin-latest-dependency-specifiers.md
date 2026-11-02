# L064 — Pin every dependency specifier; never use `latest`

Date: 2026-11-02 · Area: tooling · Source: incident · Status: active
Keywords: bun.lock, frozen-lockfile, latest, CI, sop-gate, drift, dependency, pin

## Symptom

PR #191: `sop-gate`, `SECURITY QUALITY`, `frontend-ui`, and `backend-integration` failed in `bun install
--frozen-lockfile` with "lockfile had changes, but lockfile is frozen". `origin/main` failed the same way.
A 2026-10-26 note had seen "bun.lock drift in new worktrees" and undid it with `git checkout -- bun.lock`.

## Cause

Seven `package.json` specifiers were `latest` (`@types/bun` ×3, four `@tanstack/*` devtools and router
packages). Each new upstream release changes what `latest` resolves to, so the committed `bun.lock` no
longer matches and a frozen install fails.

## Rule

Pin every dependency specifier in `package.json` to a version; never commit `latest`.

## Guard

- `grep -rn '"latest"' package.json apps/*/package.json packages/*/package.json` returns nothing.
- On drift, run `bun install --frozen-lockfile`. Fix the specifier; do not discard the `bun.lock` change.
- Take each pin from `git show origin/main:bun.lock`, not from the working lockfile. A `bun install` before
  the pin resolves `latest` again; review r4 F2 caught `@types/bun` 1.4.3 → 1.4.4.
- Fold target: `backend-verify` and `frontend-verify` dependency step.

## Evidence

Commit after `b6afba5f` on `feature/wo-single-approval`; CI job 125214251000 log line 182.
