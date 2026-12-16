# L560 — An integration verify on chosen folders missed a red middleware test

Date: 2026-12-16 · Area: process · Source: verify · Status: active
Keywords: integration, verify, suite, middleware, forbid-act-as, folders

## Symptom

`forbid-act-as.routes.test.ts` → "exactly the routes" stayed red from plan S4-2a T10 until a worker ran the full API suite during S4-2b T17.

## Cause

The S4-2a integration verify ran a chosen folder list (warehouse, lib, purchase, qc, inventory, forecast, integration, migration) and skipped `src/test/middleware`, which guards a list of every act-as route.

## Rule

Run the full API suite in an integration verify; a folder list misses cross-cutting tests such as middleware route lists.

## Guard

Every later integration verify of S4-2 ran `bun run --cwd apps/api test` (full); the fix `d34909627` added the route to the list.

## Evidence

Plan b ledger row "plan a gap fix" (`d34909627`).
