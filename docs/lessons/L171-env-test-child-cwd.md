# L171 — Spawn env tests in apps/api

Date: 2026-11-16 · Area: tooling · Source: execution · Status: active
Keywords: env.test, Bun.spawn, cwd, child, envalid, env.ts, positiveInt

## Symptom

The first RED run of `refresh-token-retention.env.test.ts` did not fail for the expected reason. The child `bun -e` process ran from the repo root, so it did not load `apps/api/.env.test`. The env validation then failed on other missing settings.

## Cause

Bun loads `.env` files from the working directory of the process. A child started from the repo root sees no `apps/api/.env` or `.env.test`, so `src/config/env.ts` validates a different environment than the test runner.

## Rule

In an env validation test, spawn the child bun with cwd apps/api so Bun loads apps/api/.env.test.

## Guard

`apps/api/src/test/auth/refresh-token-retention.env.test.ts:14` spawns the child with `cwd: API_DIR`; a copy of that test keeps the pattern. Skill line: none yet (follow-up: `backend-testing`).

## Evidence

Worker report `/tmp/refresh-token-retention/be-out.txt` (T6 RED → GREEN); commit `40dfb8733` (`feat(auth): T6 add refresh token cleanup service`).
