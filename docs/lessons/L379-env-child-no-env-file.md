# L379 — An env child test reloads the deleted variable from .env

Date: 2026-12-02 · Area: backend · Source: review · Status: active
Keywords: env, no-env-file, Bun.spawn, child, env.test, default, envalid

## Symptom

CODE be r1 finding BA-1 (medium): `env.test.ts` deleted `PURCHASE_FRAGRANCE_PO_PREFIX` from the child env.
The child Bun process could load it again from `apps/api/.env`.
The default case then tested the developer's file, not `{ default: "" }`.

## Cause

Bun loads `.env` files from its working directory unless `--no-env-file` is passed.
The same defect was fixed before in `settings.routes.test.ts` (CODE be r3 F4).
No shared rule carried that fix to the next env test.

## Rule

Spawn every env.ts child test with --no-env-file; give it safe values for unrelated required variables.

## Guard

The mutation proof of BA-1: without `{ default: "" }` the default case fails.
A line in `backend-testing` for env child tests is a fold candidate.

## Evidence

`docs/reviews/2026-12-02-po-number-format-code-be-r1-a.md` (BA-1); fix commit `8d13d19c2` on `feature/po-number-format-be`.
