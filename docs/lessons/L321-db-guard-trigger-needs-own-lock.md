# L321 — A guard trigger that reads other rows takes its own lock

Date: 2026-11-26 · Area: database · Source: review · Status: active
Keywords: trigger, guard, race, advisory, D13, lookup, check

## Symptom

The design of a BR8 guard trigger looked up equivalent PO numbers of other POs with no lock. The
DESIGN reviewer showed that two parallel inserts of `PO-202611-0123` and `PO-202611-000123` both pass.

## Cause

The design relied on the service lock of the sequence row. A database guard must hold on its own.
Under READ COMMITTED, a trigger lookup does not see a parallel uncommitted row. No unique index
covers a normalized key that one PO may hold twice.

## Rule

Take an advisory lock on the checked key inside a guard trigger before it reads other rows.

## Guard

The parallel SQL test of AB1 in `docs/modules/purchase/po-number-six-digits/README.md` (planned).
A rule line in `backend-database` is a fold candidate.

## Evidence

DESIGN review r1, finding F1 (`docs/reviews/2026-11-26-po-number-six-digits-design-r1.md`).
