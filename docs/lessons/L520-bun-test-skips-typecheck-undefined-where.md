# L520 — Type-check a new test before its first green run

Date: 2026-12-10 · Area: backend · Source: execution · Status: active
Keywords: bun test, typecheck, tsc, undefined, prisma where, false green, fixture, DTO

## Symptom

The new test `incoming.direct-sampling.test.ts` passed under `bun test`. The API gate then failed with TS2339: `s.incoming.id` does not exist on the Incoming detail DTO.

## Cause

`bun test` strips types and does not type-check. The value was `undefined` at runtime. Prisma drops a `where` field whose value is `undefined`, so `updateMany` and `findFirstOrThrow` matched rows of any Incoming. The test passed only because the database held one Incoming.

## Rule

Run the API type check on a new test file before you count its first green run as evidence.

## Guard

The API gate (`bun run --cwd apps/api gate`) runs `tsc`. Run it, or `bun run --cwd apps/api typecheck`, right after a new test file passes.

## Evidence

Plan `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`, ledger row T28: the first commit ee9153283 used `s.incoming.id`; the fix reads the row id by slug (`incomingIdOf`).
