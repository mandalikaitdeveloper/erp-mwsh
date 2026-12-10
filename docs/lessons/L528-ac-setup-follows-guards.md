# L528 — An acceptance example used a setup that the domain guards forbid

Date: 2026-12-10 · Area: docs · Source: execution · Status: active
Keywords: acceptance, example, setup, guard, qc

## Symptom

T33 failed on AC36 and AB9: the examples reduced stock with a QC goods issue before the QC decision and rejected an uncounted lot, which the code guards refuse.

## Cause

The examples were written from the business story without checking the lot state guards (`qc_lots` balance CHECK, decision after count, goods issue of decided GOOD only).

## Rule

Check each AC setup against the state guards of the code before Ready.

## Guard

none yet. AC36 and AB9 were rewritten (counted lot, non-QC stock movement); the plan review does not check AC setups against code guards.

## Evidence

Commit be522324a; `docs/reviews/2026-12-10-po-arrival-document-open-po-code-be-partb-r1.md`; tests `incoming.direct-qc.test.ts` AC36, AB9.
