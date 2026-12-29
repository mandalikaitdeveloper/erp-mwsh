# L679 — Use one lock poller in a held-lock test

Date: 2026-12-29 · Area: backend · Source: execution · Status: active
Keywords: held lock, whileHeld, waitUntilBlocked, poller, race, flaky, parallel load, pg_blocking_pids

## Symptom

The PU2 T72 full gate failed `(c) held lock` in `recommendation-approval.approve.key-drop.test.ts` twice in the parallel API run
(about 5.3 s, `result.status` rejected). The test passed every time alone.

## Cause

The test polled for the blocked approve twice. `whileHeld` releases the lock as soon as its own `waitUntilBlocked` sees the
wait. The second poller inside `start` could miss that short window under load, so it timed out after 100 × 50 ms and rejected.

## Rule

In a held-lock test, let whileHeld be the only poller of the blocked wait; read the state while held in the holder's change step.

## Guard

None yet. Fold candidate: `.agents/skills/backend-testing/` (held-lock pattern: one poller, read the held state in `change`).

## Evidence

Fix `aaa445d3f4` (test only). A second mistake in the same check: several `bun test` processes on one test database at once
collide in cleanup; prove a load fix with the parallel runner (`bun run --cwd apps/api test`), which clones one database per worker.
