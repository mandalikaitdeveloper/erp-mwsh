# L123 — Separate REDIS_DB for .env and .env.test

Date: 2026-11-11 · Area: tooling · Source: execution · Status: active
Keywords: REDIS_DB, env, env.test, worktree, slot, guard, orchestrator

## Symptom

The be worker's first test run stopped on the test-environment guard; the worker changed `apps/api/.env` REDIS_DB from 9 to 14 to proceed.

## Cause

The orchestrator set the same REDIS_DB in `.env` and `.env.test` of each track worktree (contract 8/8, be 9/9). The guard in `apps/api/src/test/test-environment.ts` refuses a test Redis index equal to the development one.

## Rule

Give a worktree .env and .env.test different REDIS_DB indexes; the test guard refuses equal ones.

## Guard

none yet. Follow-up: add the rule to `orchestrator` O5 "Worktree environment" step 3 in the next lessons fold.

## Evidence

Plan ledger row `env` (be); the contract worktree `.env` moved to REDIS_DB 13.
