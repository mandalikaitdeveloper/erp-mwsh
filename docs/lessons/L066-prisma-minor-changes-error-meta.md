# L066 — Pin Prisma; a minor release changed the P2002 error meta

Date: 2026-11-02 · Area: database · Source: incident · Status: active
Keywords: prisma, upgrade, P2002, meta, driverAdapterError, constraint, isPrismaUniqueErrorOn, audit

## Symptom

A `bun audit` upgrade raised Prisma from 7.9.1 to 7.10.1 (`^7.8.0`). One API test failed: a duplicate
integration-client code returned the raw Prisma error, not 400 `DUPLICATE_CODE`.

## Cause

Prisma 7.10.1 moved the unique-violation detail: `meta.driverAdapterError.cause.constraint` became
`{ index: "<constraint name>" }` instead of `{ fields: ["code"] }`. `isPrismaUniqueErrorOn` in
`apps/api/src/lib/prisma-errors.ts` reads `fields` and `target`, so it no longer matched.

## Rule

Pin `prisma`, `@prisma/client`, and `@prisma/adapter-pg` to one exact version; upgrade them on their own.

## Guard

- `apps/api/package.json` pins the three Prisma packages to `7.9.1`.
- A Prisma upgrade runs the full API suite and adds a test for the P2002 meta shape.
- `deepmerge-ts` stays at the 7.1.5 that `@prisma/config` 7.9.1 pins; an override to 8.x crosses that major.
- Fold target: `backend-database` → upgrades.

## Evidence

Branch `chore/wosa-follow-ups`, 2026-11-02: `integration-client.service` "duplicate code is 400" failed on 7.10.1.
