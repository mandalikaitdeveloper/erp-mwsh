# L559 — A Prisma relation rename that keeps the target compiles silently

Date: 2026-12-16 · Area: backend · Source: execution · Status: active
Keywords: prisma, relation, rename, typecheck, caller, grep

## Symptom

After the S4-2b contract delta T39 (`0043712ed`) the API typecheck was green, but 389 of 1456 QC and tracking tests failed: old callers read the item-key relation and got null or empty on legacy RM rows.

## Cause

The rename moved the short names to new relations with the same target model and optionality, so every old caller still compiled and silently read the other relation. The plan expected type errors to list the callers (plan b N3).

## Rule

Before a relation rename that keeps its target model, grep every caller of the old name; the typecheck stays green.

## Guard

Plan b note N13 and the T41 spec told the worker to grep the old names and run the module tests; three legacy-relation regression tests were added. None yet in a skill.

## Evidence

Plan b ledger rows T39, T40, T41 (`f014808b9`); docs/plans/2026-12-15-item-s4-2b-qc-warehouse.md → N13.
