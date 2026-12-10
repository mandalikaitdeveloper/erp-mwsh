# L536 — Compare values before toMatchObject with a matcher

Date: 2026-12-09 · Area: backend · Source: execution · Status: active
Keywords: toMatchObject, stringMatching, asymmetric matcher, bun test, plan_key, not.toBe, mutation

## Symptom

In T11, a test ran `toMatchObject` with `expect.stringMatching` on a `plan_key`, then compared two plan keys with `not.toBe`. The compare passed although the keys were equal.

## Cause

In Bun 1.4.5, `toMatchObject` with an asymmetric matcher replaces the received property with the matcher object. A later compare reads the matcher, not the value.

## Rule

Compare a value before toMatchObject with an asymmetric matcher; Bun replaces the received property with the matcher.

## Guard

None yet. Follow-up: add the rule to the assertion notes of `.agents/skills/backend-testing/SKILL.md`.

## Evidence

Plan `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`, ledger row T11 ("toMatchObject with a matcher hid a plan key compare"). Probe in T21: after `toMatchObject({ plan_key: expect.stringMatching(...) })`, `typeof received.plan_key` was `object`. The next `toBe` failed with "serializes to the same string".
