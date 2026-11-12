# L143 — A bug fix escalated over both tracks is Full tier

Date: 2026-11-12 · Area: process · Source: review · Status: active
Keywords: tier, standard, full, bugfix, escalate, plan

## Symptom

Codex PLAN review r1 F1: the plan said `Tier: Standard`, but its tasks had a `be` and an `fe` track; `docs/ai-development-flow.md` §2 sets Full for both tracks.

## Cause

The author read "one module" (issuance) as Standard and missed that Standard also needs one track.

## Rule

When an escalated bug fix touches apps/api and apps/web, plan it as Full, not Standard.

## Guard

none yet. The PLAN review caught it; `feature-plan` has no tier check.

## Evidence

`docs/reviews/2026-11-12-issuance-period-closed-month-plan-r1.md`; commit `e95faf4c`.
