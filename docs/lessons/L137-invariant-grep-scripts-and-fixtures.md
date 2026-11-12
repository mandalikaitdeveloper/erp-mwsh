# L137 — Grep scripts and test fixtures before a new database invariant

Date: 2026-11-12 · Area: process · Source: execution · Status: active
Keywords: invariant, trigger, constraint, fixture, scripts, backfill, writer, discovery

## Symptom

In T2 of the FG paired RM link, the new pair trigger refused about 20 test fixtures that pair FG and RM without units. The one-off script `scripts/backfill-paired-rm.ts` also writes `paired_fg_id` without a unit check. Five design rounds and three plan rounds did not find either.

## Cause

Discovery and both reviews grepped only `src/modules/` for writers of the columns. Scripts and test fixtures write the same columns, and the review prompt did not name them.

## Rule

Before a design adds a database invariant, grep its columns in scripts/, seeds, and test fixtures.

## Guard

None yet. The plan amendment added T2a (fixtures) and T2b (backfill skip). Follow-up for the next fold: add this grep to the `feature-design` discovery step and to the DESIGN review prompt.

## Evidence

`docs/plans/2026-11-11-fg-paired-rm-link.md` ledger row `plan-amendment` (commit fec9f18f); N12, N13.
