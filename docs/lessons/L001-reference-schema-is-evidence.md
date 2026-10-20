# L001 — Test a reference schema, do not copy it

Date: 2026-10-20 · Area: database · Source: user · Status: active
Keywords: reference, schema, normalization, copy, data.md

## Symptom

In RUST-TURBO, the first draft of a schema copied tables and columns from another repo. The user stopped it: a reference is not a spec.

## Cause

The agent treated working code from another project as proof that each element was needed. Nothing tested the elements against the feature.

## Rule

Keep an element of a reference schema only when the feature reads it, normalize what you keep, and record each decision in data.md.

## Guard

`backend-database/references/schema-design.md` §7; the `Reference check` table in `module-documentation/templates/data.md`; `docs/conventions/discovery.md` §1.

## Evidence

Ported from RUST-TURBO L001 (2026-10-20). ERP commit e48ef18d added the guard.
