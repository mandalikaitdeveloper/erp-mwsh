# L145 — Bulk writer calls a per-row shared helper

Date: 2026-11-12 · Area: backend · Source: review · Status: active
Keywords: N+1, bulk, import, chunk, helper, updateMany, D09

## Symptom

PLAN review r1 F1 (D09, medium) of `fg-import-revive-paired-rm`: note N1 planned to call `restoreRawMaterial` once per RM inside the FG import chunk. The helper runs a lock query and an update, so a 500-row chunk could run up to 1000 queries.

## Cause

The plan reused the single-row helper of the FG restore endpoint for a bulk path. The assumption was that reuse beats a new query. Reuse of a per-row helper in a loop is an N+1.

## Rule

In a chunk or bulk writer, never loop a per-row shared helper; write one batched statement instead.

## Guard

none yet. Follow-up: add the rule to the D09 row of `.agents/skills/backend-dev-flow/references/rules.md` in a `docs/` branch.

## Evidence

`docs/reviews/2026-11-12-fg-import-revive-paired-rm-plan-r1.md` F1. Fix: `restorePairedRmsOfRevivedFGs` in `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts` (one `findMany`, one `updateMany`). Test: "restores the paired RM of several revived FG in one chunk with one sheet job each".
