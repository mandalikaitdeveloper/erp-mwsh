# L623 — A cut production dump restores only part of the tables

Date: 2026-12-22 · Area: tooling · Source: execution · Status: active
Keywords: dump, pg_restore, clone, truncated, end

## Symptom

The first `mandalika` dump for S12f QA restored with `pg_restore: error: could not read from input file: end of file`. The archive ended inside `stock_opname_items`, so 18 of 142 data tables were missing.

## Cause

The file copy that reached this PC was cut. The archive header and table list read fine, so only a full read shows the cut.

## Rule

Before a clone restore, run pg_restore -f /dev/null on the dump; any error means a cut file.

## Guard

None yet. Candidate line for runbook §6 step 1: run `pg_restore -f /dev/null <dump>` and compare the `TABLE DATA` count before the clones are made.

## Evidence

QA report `docs/qa/2026-12-22-item-s12f.md` Environment; plan ledger row `QA clone`.
