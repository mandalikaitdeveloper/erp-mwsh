# L234 — A rework names a new test for each removed test

Date: 2026-11-22 · Area: process · Source: review · Status: active
Keywords: rework, removed test, Verification, limits, BR9, L007, plan

## Symptom

Rework review r1 of `arrival-sj-document` (F2): the limit tests of BR9 went away with the old create path. No rework task named them.

## Cause

The plan listed the removed test files, but mapped only the changed AC rows to tasks.

## Rule

When a rework removes tests, list each rule they proved. Name its new test in a task Verification.

## Guard

T26 and T31 Verification name the limit tests. Candidate line for `feature-plan` at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-rework-r1.md`.
