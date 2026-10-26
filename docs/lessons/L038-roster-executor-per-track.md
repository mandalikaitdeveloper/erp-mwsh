# L038 — Ask the executor per track in the roster

Date: 2026-10-26 · Area: process · Source: user · Status: active
Keywords: roster, executor, inline, pipeline, agy, budget, start-feature

## Symptom

The user asked for an inline run with one reviewer. After the plan approval and the mode
choice the user added: "Executor BE: Sonnet dan FE: AGY saja gemini 3.8 flash high". The run
shape changed from inline to pipeline after the plan was committed with `Transport: inline`.

## Cause

`start-feature` step 4.4 asks the inline roster for reviewers, cap, and finish only. It does not
offer an executor per track, a Claude cost cap, or the AGY permission flag. The user had no
place to name worker models before the plan. The pipeline questions came as a second batch
after the mode question: budget, flag, and the `ask`-list approvals.

## Rule

In the roster question, offer an executor per track with model, cost cap, and permission flag before the plan.

## Guard

`start-feature` SKILL.md step 4.4 lists the executor per track with its model, the Claude
`--max-budget-usd` cap, and the AGY flag approval in the inline roster question (L038).

## Evidence

Session 2026-10-26, plan `docs/plans/2026-10-26-stock-summary-period.md`: Execution Context
rewritten from `Transport: inline` to the pipeline roster after approval.
