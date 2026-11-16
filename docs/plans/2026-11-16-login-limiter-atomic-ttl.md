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
| task | T1 | claude:sonnet | `81306fb1e` → `2126a2277` | `bun --cwd apps/api test src/test/auth/auth.login-limiter.test.ts`; `src/test/auth/` + `rate-counter.test.ts`; `typecheck:heap` | RED 1 pass 4 fail → GREEN 5 pass; 98 pass; 0 | `/tmp/login-limiter/out.txt` |
| verify | T1 recheck | claude:claude-opus-5-5 | `2126a2277` | `src/test/auth/` + `rate-counter.test.ts`; the new test against the service of `81306fb1e` | 98 pass 0 fail; old service: 1 pass 4 fail | session output; the probe swapped `auth.service.ts` in the checkout and restored it (`git status` clean); next time in a `/tmp` worktree (flow §8.1) |
| security | T1 | claude:claude-opus-5-5 | `2126a2277` → `6cb1ab2fb` | `backend-security-review`; `check:security` (merge base `5ac20974f`) twice | 0 findings; PASS (4 files, 1 scope), same line on rerun | `docs/reviews/2026-11-16-login-limiter-atomic-ttl-be-security.md` |
| review-CODE branch | r1 | agy:gemini-3.8-flash-high (high) | `30eecde75` | `.agents/prompt-review.md` stage CODE (Bug tier) | APPROVED, `30eecde75`, 0 high/medium | `docs/reviews/2026-11-16-login-limiter-atomic-ttl-code-branch-r1.md` |
| verify | branch-finish §2 | claude:claude-opus-5-5 | `951f6a8d0` | `backend-verify.ts` (all default steps); arch without env files (L065); `test:migration`; `check:bun` | 0: 5706 pass 0 fail, parity 0 error, `check:security` PASS (5 files, 1 scope); arch 23 pass; 255 pass 3 old skips; pin ok | `/tmp/login-limiter/verify.log` |

## Record

Bug: a login counter `login_attempts:*` can exist without a TTL; past its limit, every login of that account and IP pair (10) or IP (30) gets 429 with no end.
Root cause: `assertLoginRateLimit` ran `INCR` and `EXPIRE` as two commands and called `EXPIRE` only at count 1, so a failed `EXPIRE` or a key without a TTL was never repaired — evidence: `apps/api/src/modules/auth/auth.service.ts:69-75` at `5ac20974f`; RED test output (4× `Received: -1`).
Fix: `assertLoginRateLimit` counts with `countWithinWindow(key, LOGIN_ATTEMPT_WINDOW_SEC)`, one Lua script that also repairs a missing TTL (`2126a2277`).
Test: `apps/api/src/test/auth/auth.login-limiter.test.ts` — 1 pass 4 fail before, 5 pass after.
Verification: `src/test/auth/` + `src/test/lib/rate-counter.test.ts` 98 pass 0 fail; `typecheck:heap` 0; `check:security` PASS (4 changed files, 1 security scope). `branch-finish` §2 at `951f6a8d0`: `backend-verify` exit 0 (5706 pass, 0 fail; `check:security` PASS, 5 files); arch without env files 23 pass; `test:migration` 255 pass, 3 old skips.
Security: none — checked: the 4 auth routes, the Lua script inputs (sha256 key, constant window), the limits, the 429 message, the check order, the reset after a successful login, and every OWASP row (`docs/reviews/2026-11-16-login-limiter-atomic-ttl-be-security.md`).
Review: `docs/reviews/2026-11-16-login-limiter-atomic-ttl-code-branch-r1.md` — APPROVED at `30eecde75` (`agy:gemini-3.8-flash-high` high), 0 findings
Related risks: a key that is stuck today in a deployment heals on its next login attempt, then expires 900 s later; no manual Redis cleanup is needed.

QA report: n/a — solo mode, and the fix adds no endpoint, screen, or form.

Lessons: none — the one incident (a RED probe that swapped `auth.service.ts` in the checkout and restored it) breaks a rule that flow §8.1 already states; a one-step slip, restored at once
