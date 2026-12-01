# L389 — A RESTRICT foreign key fails with P2039, not P2003

Date: 2026-12-01 · Area: database · Source: execution · Status: active
Keywords: P2039, P2003, restrict, foreign-key, adapter-pg, 23001, isPrismaForeignKeyError

## Symptom

T11 of the unit conversion plan made a unit delete fail inside its FK. The test saw `PrismaClientKnownRequestError` P2039 on `items_unit_id_fkey`, not P2003. The design docs had named P2003.

## Cause

An `ON DELETE RESTRICT` foreign key raises SQLSTATE 23001 (`restrict_violation`), not 23503. Prisma 7 with `@prisma/adapter-pg` reports it as P2039. `isPrismaForeignKeyError` (`apps/api/src/lib/prisma-errors.ts:36`) still matches it by the message text.

## Rule

Map a foreign key error with isPrismaForeignKeyError; never match only P2003, because RESTRICT raises P2039.

## Guard

The T11 race test in `apps/api/src/test/master/unit/unit.service.test.ts` forces the FK error. The records task T21 adds the rule line to `.agents/skills/backend-database/references/queries.md` (Plan gate: no skill edit inside a track).

## Evidence

Commit e128cfafb (branch `feature/uom-conversion-be`); the be-1 worker report in the plan ledger.
