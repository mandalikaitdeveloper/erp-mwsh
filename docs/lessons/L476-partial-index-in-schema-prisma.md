# L476 — A partial unique index belongs in schema.prisma

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: partialIndexes, partial unique, where raw, schema.prisma, migration, hand-written, D13, plan

## Symptom

The PLAN reviewer found F14 (medium). Plan note N1 said that Prisma cannot declare a partial unique index and planned it as hand-written SQL. `migrate dev` would then propose to drop it on every later migration.

## Cause

The author wrote the note from memory of older Prisma versions. `schema.prisma:4` enables `partialIndexes`, and `backend-database/SKILL.md:60-64` lists the indexes that have this defect.

## Rule

Before a plan calls an index hand-written SQL, check previewFeatures and a neighbor partial index in schema.prisma.

## Guard

The skill line exists: `.agents/skills/backend-database/SKILL.md` → the table of indexes outside `schema.prisma`. The plan author did not read it before the note.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md` finding F14. The fix is plan note N1.
