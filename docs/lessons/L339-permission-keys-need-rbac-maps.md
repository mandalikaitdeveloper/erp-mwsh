# L339 — New keys need the RBAC maps

Date: 2026-11-28 · Area: process · Source: execution · Status: active
Keywords: permission, keys, permission-dependencies, permission-levels, Record, typecheck, contract

## Symptom

The T3 contract worker stopped with a question. Ten new permission keys made tsc fail. Two map files were outside its ownership: `permission-dependencies.ts` and `permission-levels.ts` in `packages/shared/src/rbac/`.

## Cause

Both maps are `Record<PermissionKey, …>`, so they must list every key. The plan's contract row named only `permissions.ts`.

## Rule

When a plan adds permission keys, list permission-dependencies.ts and permission-levels.ts in the contract row.

## Guard

none yet: the plan ownership row now lists both files; `feature-plan` ownership rules do not name them.

## Evidence

Plan ledger row `T3`; coordinator reply msg_309e361874a7; commit fd2a31538.
