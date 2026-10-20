# L014 — Declare every index in schema.prisma

Date: 2026-10-20 · Area: database · Source: verify · Status: active
Keywords: DROP INDEX, migrate dev, drift, partial unique, trigram, schema.prisma

## Symptom

In the flow trial, `prisma migrate dev` proposed `DROP INDEX` for `units_name_trgm_idx` and `supplier_materials_one_preferred_per_rm`.

## Cause

Both indexes existed only in migration SQL. Prisma compares the schema with the database and drops what the schema lacks.

## Rule

Declare every index that Prisma can express in schema.prisma, and read each migration.sql for DROP INDEX.

## Guard

`.agents/skills/backend-database/SKILL.md` → Done checklist (read every `migration.sql`; no unintended `DROP INDEX`); `migrate dev --create-only` before apply.

## Evidence

Commit 6cc58d29 on `bugfix/main-baseline-gaps` declares both indexes; `prisma migrate diff` is then empty. This branch does not hold that commit yet. An expression index or a `CHECK` stays in migration SQL only (`.agents/skills/backend-database/references/schema-design.md` §2).
