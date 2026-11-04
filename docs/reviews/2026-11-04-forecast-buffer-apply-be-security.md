# Security review — forecast buffer apply, backend (T11–T13)

Diff reviewed: `git diff 2eba6209..HEAD` (T11 `640e380e`, T12 `e2031c9d`, T13 `af0f9d70`, test fix `bc262f3a`).

Scope: apps/api (forecast/rm: buffer.read.shared.ts, rm-forecast.mapper.utils.ts, rm-forecast.read.shared.ts, rm-forecast.mutation.shared.ts, rm-planning.scope.shared.ts, rm-forecast.db.shared.ts)
Skill: backend-security-review
Findings: no must-fix finding. Two should-fix findings: F1 LIKE wildcards in the new Others sort branch (S22, D04); F2 unbounded stock aggregation in the buffered sort join (S22, D09).
Remediation: proposed, not applied in this launch (see below).
Re-review: not run yet; run after the fixes land.
Status: PASS

## Routes and permissions

No route is added or changed. The existing read routes keep `requirePerm`/`requireAnyPerm` (`forecast:rm:read`), and finalize/unfinalize keep `forecast:rm:finalize` / `forecast:rm:unfinalize` with their 401/403 tests (S01).
The new response fields `forecast_buffer`, `buffer_percentage`, `buffer_quantity` go to callers that already read `GET /buffers` with the same permission. No new exposure (H04).

## Should fix

1. **F1 — `rm-forecast.read.shared.ts` (Others `need_produce` branch) — LIKE wildcards in search (D04, S22).**
   The branch now also serves the paged, non-report list while the buffer applies. It builds `rm.name ILIKE %search%` by hand. The old paged branch used Prisma `contains`, which escapes `%` and `_`.
   Risk: a search of `%` or `_` matches every row. Low impact: read-only, bounded by `take`.
   Proposed fix: escape `\`, `%`, `_` in the bound value and add `ESCAPE '\'`, or share one escaped-search helper with the report branch.

2. **F2 — `rm-planning.scope.shared.ts` `bufferedNeedProduceSql` join — whole-month stock aggregation (S22, D09).**
   The `bstk` subquery sums `rm_stocks` for the anchor month for all RMs, and `baseCte` repeats it in the count, candidate, and page queries. It runs only for `sortBy=need_produce` with an active buffer.
   Risk: slower sort on a large `rm_stocks` month; a repeated request raises DB load.
   Proposed fix: use a `LEFT JOIN LATERAL (SELECT SUM(s.qty) … WHERE s.rm_id = rm.id …)` so the sum runs per candidate row, or filter by the candidate RM ids. Check `EXPLAIN` on the test database.

## Coverage

- Idempotency: n/a. No new write endpoint; finalize and unfinalize are state transitions with conditional `WHERE status IN (...)` (D12).
- Race conditions: found and covered. Finalize locks `rm_forecasts FOR UPDATE`, then reads the active buffer with `FOR SHARE`, then one `UPDATE` sets status and snapshot. Buffer create/update take no `rm_forecasts` lock, so no lock cycle exists (D14). Pattern B test AB7 fails when the guard is removed.
- N+1: not found. One buffer query per request (`loadRmForecastBufferContext`, counted in a test). Mapper and `sourceMonthly` use in-memory maps (D09).
- SQL injection: not found. All new SQL uses tagged templates and `Prisma.sql` fragments with code-constant aliases; the percentage is a bound parameter cast to `numeric` (D04). No `Prisma.raw`.
- Integrity: the snapshot is written only by finalize and cleared only by unfinalize. A DB CHECK (T9) bounds it. The engine run, manual update, and reset paths never write it; the engine upsert keeps `WHERE status <> 'FINALIZED'` (S13).
- Data exposure: not found. Buffer name and percentage are readable through `GET /buffers` with the same permission.
- Abuse cases: AB6 (rewrite a finalized period), AB7 (race with finalize), AB8 (999.99%) each have a test.
- Dependencies: none added; `bun audit` not needed.

## Writers of `rm_forecasts.status` (N3, L061)

| Writer | File | Lock order |
|---|---|---|
| finalize | `rm-forecast.mutation.shared.ts` `finalizeForecastRmPeriod` | `rm_forecasts FOR UPDATE`, then `rm_forecast_buffers FOR SHARE`, then one UPDATE |
| unfinalize | `rm-forecast.mutation.shared.ts` `unfinalizeForecastRmPeriod` | `rm_forecasts FOR UPDATE`, then UPDATE (snapshot set to NULL) |
| manual update, safety ratio, Others upsert | `rm-forecast.mutation.shared.ts` | row write with `status <> FINALIZED` guard; sets ADJUSTED, never touches the snapshot |
| engine run | `rm-forecast.run.shared.ts` upsert | `FOR UPDATE`, then `ON CONFLICT … WHERE status <> 'FINALIZED'` |
| reset | `rm-forecast.reset.shared.ts` | `FOR UPDATE`, deletes only non-FINALIZED rows |
