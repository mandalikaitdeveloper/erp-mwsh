# L449 — Prove no N+1 with the driver count

Date: 2026-12-04 · Area: backend · Source: review · Status: active
Keywords: N+1, D09, T09, statement count, pg.Client, spyOn, query, plan, Verification

## Symptom

The PLAN reviewer found F8 (medium). The plan claimed "one read of the standard for several lots" and named no test that fails on a query per lot.

## Cause

Rule T09 says the ERP has no statement-count helper. The author took that as "no proof is possible". Three tests already count statements at the driver with `spyOn(pg.Client.prototype, "query")`.

## Rule

Prove no N+1 with the driver statement count: equal for a small and a large input.

## Guard

None yet. Follow-up for the next lessons fold: correct rule T09 in `.agents/skills/backend-dev-flow/references/rules.md` and name the pattern. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md` finding F8. The pattern is `apps/api/src/test/rbac/act-as-scope.test.ts:155-158`. The fix is plan note N11.

2026-12-04, PLAN review r2: finding F18. Vary every source of a loop in the large input: items, units, ranges, and stored rows. Read the statement trace per table, count the replay path too, and record the gap "T09 helper missing" with `EXPLAIN ANALYZE`.

2026-12-04, PLAN review r3: finding F4. Give the small input the same branches as the large one, or an equal count can fail on a correct build. Say what "one read" is in statements per table.

2026-12-04, PLAN review r4: finding F6. Give both inputs the same kinds of rows, corrections included. Assert those kinds in each answer before the count comparison.

2026-12-04, PLAN review r5: finding F2. State how many rows of each kind the large input has. Assert those counts in the answer before the comparison.
