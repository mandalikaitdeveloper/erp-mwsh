# L493 — Remap doc citations when a commit shifts the cited lines

Date: 2026-12-04 · Area: docs · Source: execution · Status: active
Keywords: citation, path:line, schema.prisma, contract-lock, module docs, remap, difflib

## Symptom

After the contract lock, `README.md` cited `schema.prisma:3251` for `received_qty`. That line held `created_at`. In the plan and the module docs, 20 citations of two files pointed at wrong lines.

## Cause

The lock commit added 135 lines to `schema.prisma` and 89 lines to `incoming.schema.ts`. Nobody remapped the `path:line` citations of those files. A citation breaks without any error.

## Rule

When a commit shifts lines of a file that module docs cite, remap those citations in the same commit.

## Guard

none yet. Follow-up: a script check that maps each `path:line` citation of a changed file through the commit diff. The records task of a plan is the last place to run it.

## Evidence

Contract lock `a0939b3c3`; the plan ledger row `citations` of `docs/plans/2026-12-04-qc-sampling-standard.md` (12 citations fixed, 11 in the `SA` README open).
