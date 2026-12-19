# L580 — seedSampledLot runs once per test

Date: 2026-12-19 · Area: backend · Source: execution · Status: active
Keywords: fixture, seedSampledLot, sampling-standard, publishNamedVersion, qc, 23505

## Symptom

Two tests of the BA number change called `seedSampledLot` twice in one test. Both failed with 23505 on `qc_sampling_standards_name_key` ("umum aql 4,0").

## Cause

`seedSampledLot` (`apps/api/src/test/qc/incoming/incoming.decision-lot.fixture.ts:14`) publishes the named sampling standard on every call, and the standard name is unique.

## Rule

Call seedSampledLot once per test; take a second lot with lots: n, or a second Incoming with seedPlanIncoming.

## Guard

A comment in `seedOlderHold` of `incoming.decision-photos.routes.test.ts`; none in the fixture yet. A fixture that reuses a published standard is the stronger guard.

## Evidence

`incoming.ba-number.test.ts` AB25 (second Incoming through `seedPlanIncoming`) and `incoming.decision-photos.routes.test.ts` D09 (`lots: 2`).
