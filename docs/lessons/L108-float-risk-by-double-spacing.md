# L108 — Judge float money by spacing

Date: 2026-11-11 · Area: security · Source: security · Status: active
Keywords: float, number, Decimal, S12, ulp, 2^53, money, rounding, security review

## Symptom

A security review called a JS-number subtraction of money "no rounding error today". The fix test showed `0.01` where `0.02` is correct at 8 × 10^13.

## Cause

The reviewer compared the cents with 2^53. Amounts are stored with two decimals as doubles. Above 2^46 the spacing of doubles is larger than 0.01.

## Rule

Judge a float money risk by the spacing of doubles at the maximum amount, not by 2^53.

## Guard

Test `landed_cost subtracts the discount as a Decimal, exact at amounts where a JS number loses cents (S12)` in `apps/api/src/test/purchase/po/po.discount.calc.test.ts`. Skill line: none yet (fold into `backend-security-review`).

## Evidence

Commit `56a09f4a`; `docs/reviews/2026-11-11-po-discount-be-security.md` F1.
