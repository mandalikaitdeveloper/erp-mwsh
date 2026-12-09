# L523 — Check a "pre-existing" failure on the PR base, not the Fork SHA

Date: 2026-12-09 · Area: process · Source: orchestrator · Status: active
Keywords: pre-existing, failure, base, fork, contract, lock, verify

## Symptom

During item S3b-1 the orchestrator called a failing `navigation-target.test.ts` case pre-existing from `staging`
because it also failed on the Fork SHA `179dacf52`. The bug-fix dispatch found the cause in this branch. The contract
lock `96c433cd0` renamed the RM `sortBy` value `code` to `sku`, and the test still sent `code`.

## Cause

The Fork SHA already holds the contract lock. A failure there can come from the lock, not from the base.

## Rule

Call a failure pre-existing only when it also fails on the PR base commit, not on the Fork SHA.

## Guard

Run the failing test on `git merge-base <PR base> HEAD` (a detached checkout in the session scratchpad) before the
label goes into a ledger row.

## Evidence

Plan ledger rows "finding pre-existing" and T21-pre of `docs/plans/2026-12-09-item-s3b1-rm-recommendation.md`; fix
`b11989ad7`.
