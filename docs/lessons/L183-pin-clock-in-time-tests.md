# L183 — A fixed fixture date near today breaks a clock-reading test later

Date: 2026-11-17 · Area: frontend · Source: verify · Status: active
Keywords: clock, fake-timers, setSystemTime, fixture, date, expires_at, flaky, vitest

## Symptom

The O7 baseline `bun run --cwd apps/web test:logic` failed in `act-as-session.test.ts:275` ("expected null to be 'ACT-TOKEN'"). The fe worker had reported the same suite green several times earlier that day. Three isolated runs failed the same way.

## Cause

The fixture `EXPIRES_AT` was `2026-11-17T10:00:00Z`, and the resume test used the real clock. After 10:00Z the resumed session was already expired, so the lifecycle timer ended it at once. The test passed only before that hour. A bisect showed it failing at every commit since it was added (`66d6f19a4`) once the hour had passed.

## Rule

Pin the clock with vi.setSystemTime in every test whose code reads the current time.

## Guard

None yet as a check. The fe fix pins the clock in every act-as test that reads the time. A line in `frontend-testing` and `backend-testing` needs its own `docs/` branch and a reviewer.

## Evidence

`/tmp/act-as/o7-frontend-verify.txt` and the bisect runs of 2026-11-17 (orchestrator ledger, O7 baseline). The fix is the fe commit "test(web): pin the clock in act-as tests".
