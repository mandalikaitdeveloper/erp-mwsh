# L276 — Store a revocation in the revoking transaction and order it with the database clock

Date: 2026-11-24 · Area: security · Source: review · Status: active
Keywords: revocation, clock, clock_timestamp, iat, created_at, outbox, reconciler, redis, S25, D14

## Symptom

Security review of `main` 4e966875 (finding F2): the access-token revocation lived only in Redis and was written after the database commit, so a crash or a Redis failure left the old token valid until it expired. DESIGN review r1 (F1, F2) then found that comparing an API-host `Date.now()` with a token `iat` or a Postgres `created_at` can refuse a token issued after the revocation, or keep one issued before it.

## Cause

Two systems (Postgres and Redis) cannot share one transaction, and the design relied on a client retry (L210) to repair the second write. The compared times came from two clocks: the API host and Postgres.

## Rule

Write a revocation time in the revoking transaction, and take it and every compared time from the Postgres clock.

## Guard

Tests `auth.revocation-time.test.ts` (same-millisecond login and refresh), `auth.access-revocation.test.ts` (revocation holds with Redis down), `session-revocation-time.migration.test.ts` (monotonic triggers), `sso-reconcile.test.ts` (lost end jobs). ADR 0010 supersedes the Redis part of L209 and L210. Owner skill line: none yet (the next lessons fold).

## Evidence

Plan `docs/plans/2026-11-24-auth-credential-hardening.md`; `docs/reviews/2026-11-24-auth-credential-hardening-design-r1.md`; commits `b56078d04` (T4), `807c167fb` (T8), `7e0fc0f43` (T9), `bdeaf1a52` (T12).
