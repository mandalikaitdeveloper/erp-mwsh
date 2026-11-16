# Plan: login limiter atomic TTL

Date: 2026-11-16 · Branch: `bugfix/login-limiter-atomic-ttl` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [auth](../modules/auth/README.md)

## Brief

- Goal: a login counter in Redis can exist without a TTL. Once it passes its limit, every login of that account and IP pair, or of that IP, gets 429 until someone deletes the key by hand (issue #340).
- Expected result: every login counter has a TTL of at most 900 s after each attempt. A counter that already exists without a TTL gets one on the next attempt. The limits (10 per account and IP, 30 per IP, 15 min), the messages, and the reset after a successful login stay the same.
- Non-goals: no change to the limits, the window, the key names, or the refresh limiter; no Redis cleanup of keys in production (a stuck key heals on its next attempt).

## Design

- Symptom: `TTL login_attempts:<hash>` returns `-1`; after 10 (pair) or 30 (IP) attempts, `login()` throws `TooManyRequestsError` "Too many login attempts. Try again later." with no end.
- Trigger: a crash or a Redis error between `INCR` and `EXPIRE`, or a key that already lacks a TTL.
- Expected result, source: issue #340 (Fix and Verification sections) and the contract of `countWithinWindow` (`apps/api/src/lib/rate-counter.ts:3-4`: "A key that already lacks a TTL (TTL -1) gets one on the next call").
- Root cause: `assertLoginRateLimit` (`apps/api/src/modules/auth/auth.service.ts:69-75`) runs `INCR` and `EXPIRE` as two commands, and calls `EXPIRE` only when the count is 1. A failed `EXPIRE`, or a key without a TTL, is never repaired.
- Failing test (scratch worktree `/tmp/login-limiter/repro`, 2026-11-16): `apps/api/src/test/auth/auth.login-limiter.test.ts` — 1 pass, 4 fail, each `Expected: > 0, Received: -1` (pre-existing pair key, pre-existing IP key, counter over the limit, failed `EXPIRE`).
- Fix: replace the two calls with `countWithinWindow(key, LOGIN_ATTEMPT_WINDOW_SEC)` (one Lua script; the SSO limiters use it). Probe in the scratch worktree: 5 pass, 0 fail.
- Tier: Bug. No migration, contract, permission key, or token or session change [Likely: not an auth change in the sense of §6].
- Coverage: Clear — symptom, trigger, expected result, and root cause have sources above.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | service | `apps/api/src/test/auth/auth.login-limiter.test.ts`, `apps/api/src/modules/auth/auth.service.ts` | `backend-testing`, `backend-auth` | From `apps/api`: `NODE_ENV=test bun test --serial src/test/auth/auth.login-limiter.test.ts` fails first (4 fail), then passes; `NODE_ENV=test bun test --serial src/test/auth/ src/test/lib/rate-counter.test.ts` green; `bun run typecheck:heap` | – |

## Execution Context

- Plan approved: user, 2026-11-16 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: `claude:sonnet` (user, Plan stop); headless `claude -p --model sonnet` in this worktree with `Edit(//<absolute path>)` rules (L172), `--max-budget-usd 5`
- Code reviewer: `agy:gemini-3.8-flash-high`, effort `high` (user, Plan stop)
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — solo mode, and the fix adds no endpoint, screen, or form.

Lessons: PENDING
