# L692 — Know what a number holds

Date: 2026-12-30 · Area: docs · Source: review · Status: active
Keywords: forecast, safety stock, comparison, report, column, FC, sales, evidence, claim, discovery

## Symptom

The SA told the user that the product forecast of November was 39% above the sales. Without its safety stock, it was 0.3% above them. The user had already chosen the source of P7.

## Cause

The column of the first forecast month adds the safety stock of the shops and the Warehouses. The module docs say so, and nobody read them before the comparison.

## Rule

Before you compare a number of a report with a real value, read which parts the report adds to it.

## Guard

none yet. A second month of the same column would have shown the jump.

## Evidence

P7 Q9 on `feature/production-need`. `docs/modules/forecast/fg-safety-stock/README.md`.
