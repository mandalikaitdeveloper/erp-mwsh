# L041 — Close Redis in service scripts

Date: 2026-10-26 · Area: tooling · Source: execution · Status: active
Keywords: script, hang, redis, closeRedisConnection, timeout, macOS, perl alarm

## Symptom

`bun scripts/integration-stock-preflight.ts` printed nothing and ran past the 120 s tool limit. An earlier try with `timeout 60` failed with "command not found: timeout".

## Cause

The script imports the integration-client service, which imports the auth registry and opens a Redis connection. The script closed only Prisma, so the open Redis socket kept the process alive. macOS has no `timeout` command.

## Rule

In a script that imports a service, close Redis and Prisma before exit, and run it with a time limit.

## Guard

`apps/api/scripts/integration-stock-preflight.ts` calls `closeRedisConnection()` with a comment, like `scripts/seed-integration-client.ts`. A time limit on macOS: `perl -e 'alarm 60; exec @ARGV' bun <script>`. A line in `docs/ai-development-flow.md` §8 follows at the next fold.

## Evidence

Plan 2 T5 ledger row; the fix commit after `cce7e274`.
