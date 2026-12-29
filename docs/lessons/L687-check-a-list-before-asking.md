# L687 — Check a list before asking

Date: 2026-12-28 · Area: docs · Source: review · Status: active
Keywords: question, list, count, option, evidence, SKU, discontinue, cross-check, AskUserQuestion, discovery

## Symptom

A question asked the user about "61 old materials that ERP does not have". The review showed that 25 of them stood in an import file already, and that 12 were in use. A second question named seven materials with the type FG. The mapping file of the item release has an eighth, `PB15-HS`.

## Cause

The lists came from one source each: a tab with the name "DISCONTINUE", and a recipe list compared with itself. The name of the tab was taken as proof.

## Rule

Before a question names a list or a count, cross it with each source that can contradict it.

## Guard

none yet. A line in `feature-discovery` step 6 is a follow-up.

## Evidence

The review of 2026-12-28 on `feature/production-go-live`. `docs/modules/production/go-live/README.md`, Workbook findings, and the notes at Q11 and Q12.
