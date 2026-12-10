# L506 — A plan note under-counted the callers of a changed service

Date: 2026-12-10 · Area: process · Source: execution · Status: active
Keywords: plan, callers, fixtures, receive, undercount

## Symptom

T9 failed: plan note N2 said 21 test callers of `receive` keep working through two fixtures; the scoped run had 166 failures in about 20 suites.

## Cause

The plan author counted the callers with one grep pattern and did not check how each suite creates its incomings (legacy `incomingService.create` and local helpers without an SJ file).

## Rule

Grep every caller of a changed service function before a plan note claims fixtures cover them.

## Guard

none yet. The plan gained T28 (fixture helper `attachSjFile`) and the corrected N2 text.

## Evidence

Plan ledger row `be | T9 | failed (plan gap)`; `/tmp` report T9; commit 94695d907 (T28).
