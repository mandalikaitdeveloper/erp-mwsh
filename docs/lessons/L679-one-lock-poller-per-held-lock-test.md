# L679 — Use one lock poller in a held-lock test

Date: 2026-12-29 · Area: backend · Source: execution · Status: active
Keywords: held lock, whileHeld, waitUntilBlocked, poller, race, flaky, parallel load, pg_blocking_pids

## Symptom

The PU2 T72 full gate failed `(c) held lock` of `recommendation-approval.approve.key-drop.test.ts` twice.
Each parallel run failed after about 5.3 s with `result.status` rejected. The test passed every time alone.

## Cause

The test polled for the blocked approve twice. `whileHeld` releases the lock as soon as its own `waitUntilBlocked` sees the
wait. Under load, the second poller in `start` missed that short window. It timed out after 100 × 50 ms and rejected.

## Rule

In a held-lock test, whileHeld is the only poller; read the held state in the holder's change step.

## Guard

None yet. Fold candidate: `.agents/skills/backend-testing/` (held-lock pattern: one poller, read the held state in `change`).

## Evidence

Fix `aaa445d3f4` (test only). A second mistake came in the same check. Several `bun test` processes on one test database
collide in cleanup. Prove a load fix with the parallel runner (`bun run --cwd apps/api test`); it clones one database per worker.
