# L700 — A fixed future day in a test became today

Date: 2026-12-31 · Area: backend · Source: verify · Status: active
Keywords: clock, now, future, fixed date, flaky, CI, today, scheduled_on, test

## Symptom

From 2026-12-31 on, "keeps the date rule and the PJ rule of BR7" failed in every CI run of `staging`. The promise resolved instead of a 409.

## Cause

The test planned the opname on the fixed day `2026-12-31` as a future day. It called `start` without the test clock, so the service compared that day with the real day.

## Rule

Pass a fixed clock to every date rule test; never compare a fixed future day with the real clock.

## Guard

The test passes a fixed `now`. `backend-dev-flow/references/rules/testing.md` → T rules on wall-clock time names the rule. No machine check exists.

## Evidence

CI runs 52796659778 and 52902242142 of `staging`. Fixed in `bd73d6728`.
