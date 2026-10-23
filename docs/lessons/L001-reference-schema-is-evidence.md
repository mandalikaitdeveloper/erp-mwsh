# L001 — Test a reference schema, do not copy it

Date: 2026-10-20 · Area: database · Source: user · Status: active
Keywords: reference, schema, normalization, copy, data.md

## Symptom

The first draft of a schema copied tables and columns from another repo. The user stopped it: a reference is not a spec.

## Cause

The agent treated working code from another project as proof that each element was needed. Nothing tested the elements against the feature.

## Rule

Keep a reference-schema element only when the feature reads it; record each decision in data.md.

## Guard

`.agents/skills/backend-database/references/schema-design.md` §7; the `Reference check` table in `.agents/skills/module-documentation/templates/data.md`; `docs/conventions/discovery.md` §1.

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson; ERP commit e48ef18d added the guard. The source incident came from an earlier project; its records are not in this repo.
