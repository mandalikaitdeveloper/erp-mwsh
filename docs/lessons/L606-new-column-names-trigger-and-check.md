# L606 — A new column or event type on a guarded table names its trigger and CHECK

Date: 2026-12-21 · Area: backend · Source: review · Status: active
Keywords: migration, trigger, frozen, CHECK, event type, sampling standard, design, data.md

## Symptom

`docs/reviews/2026-12-21-qc-special-test-design-r1.md` F1 and F2: the design added `is_special_default` to `qc_sampling_standards` and the
event `SPECIAL_DEFAULT_SET`. The published-frozen trigger compares every column except five. The event states CHECK lists each
event type. So the first mark would have failed the transaction.

## Cause

`schema.prisma` shows neither the trigger nor the CHECK; the design read only the Prisma model.

## Rule

For new columns or enum values, search table migrations for triggers and CHECKs. Document each required change in data.md.

## Guard

`docs/modules/qc/special-test/data.md` → Reference check lists both objects. L261 covers loosened validation rules; this lesson covers
additions. No script check.

## Evidence

The r1 reply, F1 and F2; fixed at `36260ca82`, confirmed by r2.
