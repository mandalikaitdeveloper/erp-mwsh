# L318 — Ask the roster before discovery when the user starts with feature-discovery

Date: 2026-11-26 · Area: process · Source: self-check · Status: active
Keywords: start-feature, step 4, roster, run shape, reviewer, executor, feature-discovery, entry skill

## Symptom

The user started the job with `/feature-discovery <issue>`. The session renamed the branch and
ran discovery and design. It asked the run shape and the roster (`start-feature` step 4) only
when `feature-plan` needed the `Execution Context`.

## Cause

The user named the phase skill directly. The session loaded that skill and skipped the
`start-feature` boot steps that the skill only names as its gate ("the roster, `start-feature`
steps 0–4").

## Rule

A user can start a Standard or Full job with a phase skill. Then run `start-feature` steps 0–4
first. Ask the roster in step 4. Then load the phase skill.

## Guard

`feature-discovery` → Gate names `start-feature` steps 0–4. Check the gate line before step 1 of
any phase skill. Review: the start bundle shows the roster answers with their date.

## Evidence

Plan `docs/plans/2026-11-26-golden-fixtures-forecast-safety-stock.md`, Execution Context (roster
asked after the design commit `f3c82f0b3`).
