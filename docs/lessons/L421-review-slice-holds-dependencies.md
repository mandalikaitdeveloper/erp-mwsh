# L421 — Review slices hold dependent files

Date: 2026-12-04 · Area: review · Source: review · Status: active
Keywords: review, slice, CHECK, migration, lock, claim, CODE, test

## Symptom

CODE fe r1 finding S3-F1 claimed a missing test. The test sat in another slice (`transfer-form.test.tsx:34`). CODE be r1 findings B2-F1 and B9-F1 guessed a CHECK target and a lock behavior.

## Cause

Each slice held only its own files. The claims needed the migration file and `lockItemStockItems` in `item-stock-ledger.ts`, which the slice did not hold.

## Rule

Put each source with its tests and the lock or constraint file it depends on in one review slice.

## Guard

Orchestrator review-loop slicing: slice each source with its tests and its lock or constraint file. No skill line exists yet.

## Evidence

[fe r1](../reviews/2026-12-04-item-stock-s7c1-code-fe-r1.md) (S3-F1 rejected as medium). [be r1](../reviews/2026-12-04-item-stock-s7c1-code-be-r1.md) (B2-F1 rejected, B9-F1 accepted as a low test gap).
