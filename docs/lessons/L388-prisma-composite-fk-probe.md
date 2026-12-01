# L388 — Probe Prisma before a design plans a hand-written FK

Date: 2026-12-01 · Area: database · Source: review · Status: active
Keywords: composite, foreign-key, prisma, validate, hand-written, drift, design

## Symptom

The DESIGN review r1 of the unit conversion (F4) flagged `data.md`. It planned a hand-written composite FK beside a single-column Prisma relation. It did not say how the migration and the client avoid two FKs or later drift.

## Cause

The author assumed from memory that Prisma refuses an optional composite relation that shares a required column. A scratch `prisma validate` with Prisma CLI 7.9.1 accepted it. Prisma does not know an FK that only SQL declares. A later `migrate diff` can then propose to drop it, as L014 saw for indexes.

## Rule

Before a design plans a hand-written FK, validate the relation in a scratch Prisma schema first.

## Guard

None yet. The Plan gate blocks a skill edit before the start bundle. The plan of this job adds the rule line to `.agents/skills/feature-design/SKILL.md` step 1. That step is read before a design adds a database invariant.

## Evidence

`docs/reviews/2026-12-01-uom-conversion-design-r1.md` (F4); the probe schema `/tmp/uom-conversion/prisma-probe/a.prisma` (not committed).
