# L598 — A coverage rule is not a stock location; read `stock_place`

Date: 2026-12-21 · Area: backend · Source: review · Status: active
Keywords: DIRECT, coverage_rule, stock_place, Gudang QC, lot, design, question, qc

## Symptom

`docs/reviews/2026-12-21-qc-special-test-design-r2.md` F10: the design question told the user that a `DIRECT` lot has its goods in the
destination warehouse as GOOD. The user refused destructive tests on every `DIRECT` lot. Every new Incoming is `DIRECT`
(`incoming-arrival.shared.ts:374`), and its lots wait in Gudang QC as HOLD (`incoming.receive.service.ts:294`), so the rule would have
disabled the feature for every new lot.

## Cause

The question read the meaning of `DIRECT` from a code comment and an old doc, and did not read where `Terima Fisik` puts the stock.

## Rule

Before a design question names where a lot's goods are, read its `stock_place`; `coverage_rule` says how the Incoming was created.

## Guard

The qc special-test docs refuse destructive tests by `stock_place = DESTINATION`, with an API test for a `DIRECT` lot in Gudang QC. No
script check.

## Evidence

The r2 reply, F10; the user answer of 2026-12-21 in `docs/modules/qc/special-test/README.md` → Clarifications.
