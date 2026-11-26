# L322 — Query the real data of a column before a format rule

Date: 2026-11-26 · Area: process · Source: browser · Status: active
Keywords: format, legacy, data, distribution, schema, discovery, live-qa, regex

## Symptom

Live QA on a clone of the development database: an amend of a PO with the legacy number `POI20261003001` saved the
change, answered 500, and every later detail read of that PO answered 500 (ZodError on the amend audit).

## Cause

Discovery read the code and the tests, which hold only `PO-YYYYMM-NNNN` numbers. It never queried the stored values.
The real column held 81 of 107 numbers in legacy import formats, so a format schema on stored history rejected them.

## Rule

Before a design sets a format rule on a stored column, query its value shapes in a dev database clone.

## Guard

AC21 route test of `docs/modules/purchase/po-number-six-digits/README.md` (amend of a legacy number, then a detail read).
A `feature-discovery` step 2 line is a fold candidate.

## Evidence

QA report `docs/qa/2026-11-26-po-number-six-digits.md`, finding Q2; screenshots in `.design-board/qa/po-number-six-digits/`.
