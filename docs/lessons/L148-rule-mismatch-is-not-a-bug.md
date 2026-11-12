# L148 — Ask before a fix changes a rule

Date: 2026-11-12 · Area: process · Source: user · Status: active
Keywords: bug-fix, business rule, period_month, carry-forward, ST-09, stock, revert

## Symptom

The Recommendation showed "Stok fisik: 0" for an RM that the RM stock list showed as 3119. PR #301 changed the forecast read to the latest balance at or before the month. The user answered: "kita kembalikan ke semula", and moved the RM stock list to the exact month instead (PR #306).

## Cause

The fix assumed the RM stock list held the correct rule. Both reads followed a documented rule (handover-to-fg BR9, ST-09). The mismatch was a business rule decision, and `bug-fix` §6 stops for that.

## Rule

When two screens disagree on a value, ask the user which rule is correct before you change either.

## Guard

`bug-fix` §6 (a business rule decision stops the fix) and `docs/modules/inventory/rm-stock/README.md` BR1–BR5, which now state one month rule for both reads. No machine guard yet.

## Evidence

PR #301 (`e235767e`), reverted by PR #306 (`76f3fd1e`) on the same day; `stock.service.test.ts` "summary reads every condition from the rows of each exact month".
