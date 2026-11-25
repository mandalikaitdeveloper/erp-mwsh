# L288 — An override pinned seroval but not its companion seroval-plugins

Date: 2026-11-25 · Area: tooling · Source: user · Status: active
Keywords: override, seroval, seroval-plugins, bun.lock, frozen-lockfile, build, companion, peer

## Symptom

The server build of `apps/web` failed in `rolldown:vite-resolve`: `"./shared" is not exported ... from package seroval`. The server had `seroval-plugins@1.8.0` next to the overridden `seroval@1.7.7`.

## Cause

Commit `7eac66eb6` pinned `seroval` in root `package.json` → `overrides` for an audit advisory. `seroval-plugins` stayed free (`^1.6.7` from `@tanstack/router-core`). A resolve without the lock picked 1.8.0, which needs `seroval ^1.8.0` and imports `seroval/shared`.

## Rule

When you override a package that has a companion package, pin the companion to the same version.

## Guard

none yet; a candidate is a check that each `overrides` entry with a `<name>-plugins` or `@<name>/*` companion also pins the companion.

## Evidence

Branch `hotfix/pin-seroval-plugins`, commit `12590d13b`; `npm view seroval-plugins@1.8.0 peerDependencies` → `{ seroval: '^1.8.0' }`.
