# L348 — A widened shared union also breaks backend Record indexes

Date: 2026-11-29 · Area: contract · Source: verify · Status: active
Keywords: contract lock, union, enum, widen, Record index, TS7053, apps/api, status_group, L115

## Symptom

The slice 2 contract lock widened the transfer list `status_group` with `my_tasks`. `bunx turbo run typecheck`
failed with TS7053 at `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:79`. The
contract worker could not commit, because the plan let it write only `packages/shared/` and web callers.

## Cause

Plan note N2 applied L115 only to `apps/web`. The backend indexed `STATUS_GROUPS[query.status_group]`, a
`Record` keyed by the old union, so the new member had no key.

## Rule

Before a plan widens an `@erp/shared` union, grep `apps/api` and `apps/web` for its narrowings and Record indexes; list each caller in the contract task.

## Guard

The contract-lock Verification runs `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247).
It stopped the commit here; the worker reported the gap instead of editing outside its ownership.

## Evidence

Plan `docs/plans/2026-11-29-warehouse-ux-flow-slice-2.md`, ledger rows of T4; contract commit `cfd9e2d19` holds
the approved one-file ownership extension (a fail-closed `my_tasks` interim that T7 replaces).
