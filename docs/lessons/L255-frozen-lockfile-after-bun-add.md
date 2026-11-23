# L255 — A bun add left bun.lock failing the frozen install

Date: 2026-11-23 · Area: tooling · Source: verify · Status: active
Keywords: bun, lockfile, frozen, bun-add, ci, dependency

## Symptom

The integrated branch ran `bun install --frozen-lockfile` and failed with "lockfile had changes, but lockfile is frozen". The fe worker had added two pinned Radix packages with `bun add --cwd apps/web`.

## Cause

`bun add` in the workspace wrote a lock that a full install resolves differently (`@radix-ui/react-slot` ^1.2.4 hoisted from 1.3.3 to 1.5.0). No step ran the frozen install before the commit, and the track gates do not run it.

## Rule

After bun add, run bun install --frozen-lockfile before the commit; regenerate the lock when it fails.

## Guard

None yet in a skill. Follow-up: add `bun install --frozen-lockfile` to `frontend-verify` and `backend-verify` when `bun.lock` changed.

## Evidence

Orchestrator check on `e65cb544e`; fix dispatch `ctx_8c6a9578c086`.
