# L085 — Generate migrations with migrate diff

Date: 2026-11-06 · Area: tooling · Source: execution · Status: active
Keywords: migrate dev, create-only, non-interactive, migrate diff, from-config-datasource, orchestrator, O4

## Symptom

In the Prodev O4 phase A, `bunx prisma migrate dev --create-only` stopped with "Prisma Migrate has detected that the
environment is non-interactive, which is not supported."

## Cause

The orchestrator runs inside Claude Code, which gives the command no TTY. The O4 step assumed an interactive shell.

## Rule

In a non-interactive session, write migration.sql with prisma migrate diff against the fully migrated track database.

## Guard

`.agents/skills/orchestrator/SKILL.md` O4 step 2 names the `migrate diff --from-config-datasource` form.

## Evidence

Plan `docs/plans/2026-11-05-prodev-new-launching.md`, T1; migration `20261106100000_prodev_new_launching_tables`.
