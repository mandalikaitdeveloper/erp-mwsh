# L131 — Batched reader with a Prisma in list

Date: 2026-11-11 · Area: backend · Source: verify · Status: active
Keywords: findMany, in, ANY, array, report, batched, 50000, timeout

## Symptom

T4 of `docs/plans/2026-11-11-rm-notes.md` added a note reader to the Discontinue material view.
The test "S18 on real rows: SELECTED 50,000 succeeds" in `material-report.service.test.ts` then ran
191 s and failed. The next hooks timed out at 60 s each. The baseline of the same folders had passed.

## Cause

The first reader used `findMany({ where: { rm_id: { in: ids } } })`. The material CSV reads 50,000 RM,
so the query carried 50,000 ids through Prisma's `in` list. The neighbor readers
(`rm-open-po.shared.ts`, `forecast.stock.shared.ts`) send the ids as one array: `rm_id = ANY(${ids}::text[])`.

## Rule

Pass a report-sized id list to a batched reader as one array parameter: rm_id = ANY(ids::text[]).

## Guard

The S18 test in `apps/api/src/test/forecast/discontinue/material-report.service.test.ts` runs 50,000
real rows. `rm-note.read.shared.ts` now uses `$queryRaw` with `= ANY`. Follow-up: a
`backend-database` queries-reference line (a skill edit runs on a `docs/` branch with a reviewer).

## Evidence

Branch `feature/rm-recommendation-notes`, task T4. Logs `/tmp/rm-notes/t4-test.log` (6 fail) and
`/tmp/rm-notes/t4-test2.log` (rerun after the fix).
