# L148 — Grep exact-match tests before a plan adds a constant member

Date: 2026-11-12 · Area: process · Source: verify · Status: active
Keywords: constant, error code, toEqual, plan, ownership, contract

## Symptom

The contract worker of `po-draft-idempotency` T1 stopped with `Outcome: failed` before RED: adding `WORK_ORDER_ALLOCATION_OVERFLOW` to `PURCHASE_ORDER_ERROR_CODE` breaks `packages/shared/src/purchase/po/po.discount.schema.test.ts:145`, which was not in the T1 write set.

## Cause

The plan author grepped the callers of the request schema (L121) but not the tests that compare the whole error-code object with `toEqual`.

## Rule

Before a plan adds a member to a shared constant object, grep its tests and list each toEqual file.

## Guard

none yet. L115 covers unions and enums in apps/web only; this lesson covers constant objects and their tests in packages/shared.

## Evidence

`/tmp/po-draft-idempotency/contract.out`; ledger row `build-contract T1` of `docs/plans/2026-11-12-po-draft-idempotency.md`.
