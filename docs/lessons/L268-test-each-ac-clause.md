# L268 — Test each AC clause

Date: 2026-11-24 · Area: process · Source: review · Status: active
Keywords: acceptance, AC, clause, or, plan, QA, coverage

## Symptom

QA final review r1 (Codex) marked BB16 unsupported. AC16 says "approves ... or a PO allocates it"; the cited test covered the approval only. Plan review r1 F2 found AC8 mapped to the storing task only, not to the reading task.

## Cause

The plan mapped an AC id to one task. It did not split an AC with two clauses into one test per clause. So one clause had no test.

## Rule

Map each clause of a multi-clause acceptance criterion to its own test case in the plan.

## Guard

none yet. The next fold adds a line to `feature-plan` → Checklist (AC → task map per clause).

## Evidence

`docs/reviews/2026-11-23-wo-recommendation-signature-qa-final-r1.md` (F1), `docs/reviews/2026-11-23-wo-recommendation-signature-plan-r1.md` (F2); the missing test `apps/api/src/test/forecast/sign-off/sign-off-allocation.test.ts` (`8ccef36c1`).
