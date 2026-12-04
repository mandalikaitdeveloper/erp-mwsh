# L423 — A safe resend needs a stored attempt

Date: 2026-12-04 · Area: docs · Source: review · Status: active
Keywords: idempotency, resend, lost answer, postReplayCodes, use-command-outcome, DS-M07, S11, state guard, design

## Symptom

The DESIGN reviewer found F1 (high): four new writes had no `idempotency_key`. `flow.md` said that a 409 or a 404 answer to a resend proves that the first attempt landed.

## Cause

The author assumed that a state guard identifies the first attempt. It does not: another session can change the state between the two sends. The author also read `postReplayCodes` of `apps/web/src/hooks/use-command-outcome.ts:246` as a success list; the hook records such a code as a confirmed failure.

## Rule

Before a design calls a resend safe, name where the identity and result of the first attempt are stored.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-design/SKILL.md`, step 6 part B. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r1.md` finding F1. The fix adds `qc_sampling_standard_events` and an `idempotency_key` to each write (`docs/modules/qc/sampling-standard/flow.md` → Idempotency).
