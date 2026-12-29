# L686 — Share one producer-owned fixture across tracks

Date: 2026-12-29 · Area: backend · Source: review · Status: active
Keywords: cross-track, key set, fixture, producer, consumer, literal, f1-s2-F1

## Symptom

Review finding f1-s2-F1: a cross-track test compared the key set of the producer with a literal list in the consumer test.
Both literals could drift together or apart and the test stayed green.

## Cause

Two literals that are written by hand prove only that the author typed the same words twice. Neither side owns the truth.

## Rule

Assert a cross-track key set from one producer-owned fixture that the consumer test imports; never compare two literals.

## Guard

The producer test asserts its output against the fixture. The consumer test imports the same fixture. A change of the
producer needs a change of the fixture, which breaks the consumer test. Skill row (follow-up): `backend-testing`.

## Evidence

Review finding f1-s2-F1 of the PU3 build (2026-12-29); plan T81 carried record 8c.
