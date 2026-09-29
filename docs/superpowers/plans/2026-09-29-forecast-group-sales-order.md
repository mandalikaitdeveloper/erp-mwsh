# Forecast FG Last-Month Group Sales Ordering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan inline, task by task. No independent consumer tracks are needed for this backend-only change.

**Goal:** Order Forecast FG groups by total actual sales in the immediately preceding calendar month, highest first, without displaying rank numbers.

**Architecture:** Add a reusable parameterized group-sales aggregate join to the existing SQL ID-page reader. Keep server-side row pagination, role ordering, shared contracts, and existing frontend rendering. Verify against the real isolated backend test services.

**Tech Stack:** Bun, Hono, Prisma 7, PostgreSQL, Redis, `bun:test`.

## Execution Context

- Execution mode: `FULL EXECUTION` — user selected `1`.
- Executor: `Codex`, inline sequential execution.
- Branch: `feature/forecast-sales-ranking`
- Base and existing contract commit: `5ab1ffb1820619124b531e56b6931b2e59da94de`
- Working directory: `/Users/mandalika/Documents/ERP-FLAMBOYAN`
- Approved spec: `docs/superpowers/specs/2026-09-29-forecast-group-sales-order-design.md`
- Written-spec approval: user message `setuju` after the no-rank-display correction.
- Plan approval: user selected `1` after receiving this plan's execution handoff.
- Worktree: existing clean checkout now on a dedicated feature branch; no second checkout is necessary for this scoped sequential change unless the user requests one.

## Global Constraints

- No production code before plan approval and explicit execution-mode selection.
- Database inspection precedes shared-contract inspection, then service implementation.
- Inspect and record no-change decisions: models/indexes already cover the query; shared schemas already cover the response. No migration or empty shared commit is required.
- Load `backend-schema-dto` and `frontend-schema-dto` for the existing-contract prerequisite even though consumers and schemas need no edits.
- Use `Prisma.sql`, bound month/year parameters, typed raw ID rows, and existing `GetPagination`; no dynamic SQL identifiers, unsafe query calls, per-FG queries, or application-side fetch-all sorting.
- Preserve R001/R008 type safety, R005/CS1 shared-contract ownership, R009 strict schemas, D1 database isolation, and existing layer direction/naming/cycle rules.
- R002/R003/R007 mutation requirements are inapplicable to this read-only service change. Existing R004/R006 response/route behavior stays in place.
- Apply mandatory backend RED/GREEN and the existing real test DB/Redis preload. Never override database settings inline or print environment secrets.
- Aggregate over all current eligible group members and channels, independently of search/status filters; include every role without forecast multipliers.
- Last month means the month immediately before selected Forecast start, including January/December rollover, with no fallback to older populated data.
- No rank fields, labels, badges, columns, frontend edits, Master FG edits, RM edits, permission changes, imports, exports, queues, or seed changes.
- Close security and backend code reviews under the selected mode; record findings and checkpoint outcomes. Do not infer permission from silence.

## File Ownership and Dependencies

One inline owner handles sequential tasks. Production ownership is limited to
`apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`.
Regression coverage belongs in the existing Forecast service/route suites.
This plan is also the implementation evidence log. Prerequisites -> RED ->
reader implementation -> GREEN and query plan -> security review -> code review
-> fresh verification.

### TASK 1: Verify database/shared prerequisites and establish baseline

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`.

Status: completed; see execution evidence below.

**Files:** Inspect `apps/api/prisma/schema.prisma`, `packages/shared/src/forecast/forecast.schema.ts`, the approved spec, the reader, and existing Forecast tests. Record evidence in this plan.

**Verification:** From `apps/api`, `bun test --serial src/test/forecast/forecast.service.test.ts --test-name-pattern 'forecast.service.get'` and `bun run typecheck` must pass before production edits.

- [x] Record selected mode/executor and full context. Missing neighbor/gotchas reference files were detected during context load; use the existing Forecast list tests and established inventory FG grouped reader as concrete references instead of inventing missing documents.
- [x] Confirm `FinishGood`, `FinishGoodForecastParam`, `ForecastGroup`, and `FGIssuance` relations and period/group indexes; record no-model-change decision.
- [x] Confirm unchanged shared Request/Response/Query/Param contracts at the base commit; no wire rank value is needed.
- [x] Confirm the configured test database is isolated from development and Redis uses the separate test index, without exposing credentials.
- [x] Run baseline commands. If local-service access fails from sandbox isolation, rerun the same command with escalation; if baseline fails for an application reason, diagnose before implementation.

### TASK 2: Add RED coverage, implement group-sales ordering, verify GREEN

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`.

Status: completed; shared test fixture avoids duplicating test setup.

**Files:** Modify `apps/api/src/test/forecast/forecast.service.test.ts` and `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`.

**Verification:** From `apps/api`, `bun test --serial src/test/forecast/forecast.service.test.ts --test-name-pattern 'forecast.service.get'`; observe ordering failures before editing the reader and zero failures afterward.

- [x] Add this concrete regression inside existing `forecast.service.get`. It deliberately reverses alphabetic group order, sums two channels and members, crosses the year boundary, and checks page slicing. Existing prefix cleanup already removes these fixtures and `TEST-GROUP-*` groups.

```ts
test("orders groups by last-month sales before pagination", async () => {
    const alpha = await prisma.forecastGroup.create({
        data: { name: "Alpha", name_key: "TEST-GROUP-SALES-ALPHA" },
    });
    const beta = await prisma.forecastGroup.create({
        data: { name: "Beta", name_key: "TEST-GROUP-SALES-BETA" },
    });
    const a = await createFg("GROUP-SALES-A");
    const b = await createFg("GROUP-SALES-B");
    const sibling = await createFg("GROUP-SALES-C");
    const first = await createChannel("GROUP-SALES-1");
    const second = await createChannel("GROUP-SALES-2");
    await prisma.finishGoodForecastParam.update({
        where: { fg_id: a.id },
        data: { forecast_group_id: alpha.id, forecast_role: "ANCHOR" },
    });
    await prisma.finishGoodForecastParam.update({
        where: { fg_id: b.id },
        data: { forecast_group_id: beta.id, forecast_role: "ANCHOR" },
    });
    await prisma.finishGoodForecastParam.update({
        where: { fg_id: sibling.id },
        data: { forecast_group_id: beta.id, forecast_role: "MIRROR" },
    });
    await prisma.fGIssuance.createMany({ data: [
        { fg_id: a.id, channel_id: first.id, year: 2025, month: 11, qty: 5000, created_by: ACTOR },
        { fg_id: a.id, channel_id: first.id, year: 2025, month: 12, qty: 100, created_by: ACTOR },
        { fg_id: b.id, channel_id: first.id, year: 2025, month: 12, qty: 40, created_by: ACTOR },
        { fg_id: b.id, channel_id: second.id, year: 2025, month: 12, qty: 40, created_by: ACTOR },
        { fg_id: sibling.id, channel_id: first.id, year: 2025, month: 12, qty: 40, created_by: ACTOR },
    ] });
    const query = {
        search: `${FG_PREFIX}GROUP-SALES-`, start_month: 1,
        start_year: 2026, horizon: 1, take: 1,
    };
    const pages = await Promise.all([1, 2, 3].map((page) => get({ ...query, page })));
    expect(pages.flatMap((page) => page.items.map((item) => item.fg_code)))
        .toEqual([b.code, sibling.code, a.code]);
    expect(pages.map((page) => page.total)).toEqual([3, 3, 3]);
});
```

- [x] Add focused variants using the same existing helpers, each independent and prefix-scoped: equal/no issuance retains alphabetic ties; replacing December with January sales changes February ordering; restricting names so one sibling is hidden retains the complete group total; soft-deleted/PENDING/Others siblings with large sales do not contribute. `FGStatus` has `PENDING`, `ACTIVE`, and `FAVOURITE`; do not invent an inactive enum value. Keep the existing role/ungrouped and constant-call-count tests.
- [x] Run the focused suite and record RED from expected versus actual group order, rather than setup or connectivity failures.
- [x] Add this reusable SQL join directly above `groupedOrder()`:

```ts
const groupSalesJoin = (period: ForecastPeriod): Prisma.Sql => Prisma.sql`
    LEFT JOIN (
        SELECT "sales_param"."forecast_group_id" AS "group_id",
               SUM("sales"."qty") AS "total_sales"
        FROM "fg_issuances" AS "sales"
        JOIN "finish_goods" AS "sales_fg" ON "sales_fg"."id" = "sales"."fg_id"
        JOIN "finish_good_forecast_params" AS "sales_param"
          ON "sales_param"."fg_id" = "sales_fg"."id"
        WHERE "sales"."year" = ${period.year}
          AND "sales"."month" = ${period.month}
          AND "sales_fg"."deleted_at" IS NULL
          AND "sales_fg"."is_others" = FALSE
          AND "sales_fg"."status" IN ('ACTIVE', 'FAVOURITE')
          AND "sales_param"."forecast_group_id" IS NOT NULL
        GROUP BY "sales_param"."forecast_group_id"
    ) AS "group_sales" ON "group_sales"."group_id" = "fg_group"."id"
`;
```

- [x] Immediately after existing `fgWhere`, build once:

```ts
const salesJoin = groupSalesJoin(shiftMonth(anchorYear, anchorMonth, -1));
```

- [x] Insert `${salesJoin}` after the `forecast_groups AS fg_group` join in all three ID-page queries, before `WHERE`.
- [x] Insert this term between the ungrouped discriminator and name tie-breaker inside `groupedOrder()`:

```sql
COALESCE("group_sales"."total_sales", 0) DESC,
```

- [x] Run the focused suite again and record GREEN; ensure count filters and hydration logic are untouched.

### TASK 3: Cover filtered query branches and the HTTP response

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `backend-controller-routes`.

Status: completed; eight service sort/status combinations and HTTP page checks pass.

**Files:** Modify the existing service tests for branch coverage and `apps/api/src/test/forecast/forecast.routes.test.ts` for one end-to-end list regression. No controller/route production edits are expected.

**Verification:** From `apps/api`, `bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts` must pass, including existing auth and contract checks.

- [x] Reuse the sales fixture logic for service matrix queries: `sortBy=code` and `sortBy=need_produce`, each `asc`/`desc`, with and without `status=DRAFT`. For forecast-backed branches, create January 2026 Forecast rows with these exact data fields:

```ts
await prisma.forecast.create({ data: {
    fg_id: fg.id, month: 1, year: 2026, base_forecast: 100,
    final_forecast: 100, need_produce: 10, status: "DRAFT",
    forecast_for: new Date("2026-01-01T00:00:00.000Z"),
    generated_in: new Date("2025-12-01T00:00:00.000Z"),
} });
```

- [x] For the status-filter independence case, let a sibling contribute sales but have no matching Forecast status; still assert the same leading group.
- [x] Add an HTTP list test using `seedFgWithHistory`, `readToken`, and existing `ForecastListEnvelopeSchema`. Assign two prefix-scoped groups and raise the later-named group's December 2025 issuance. Request `/api/app/forecast?search=FC-ROUTE-SALES&start_month=1&start_year=2026&horizon=1&take=1`. Assert HTTP 200, parse with the existing envelope schema, and assert the leading FG is in the higher-sales group.
- [x] Extend route cleanup to delete only groups with `name_key` starting `TEST-ROUTE-GROUP-SALES-`, after member cleanup. Reuse `FG_PREFIX`/`CH_PREFIX` for all product/channel fixtures.
- [x] Confirm the response parses without adding rank fields and no frontend schema or component changed.

### TASK 4: Query-plan evidence, reviews, and fresh completion checks

**REQUIRED SKILL:** `backend-database`, `backend-security-review`, `backend-code-review`, `requesting-code-review`, `verification-before-completion`.

Status: implementation, query-plan checks, security, tests, and backend/independent code reviews complete. User approved finalization; ready for the final local commit with hooks enabled.

**Files:** Inspect the reader/test changes; record results in this plan and the security-evidence document required by `backend-security-review` when that skill is loaded.

**Verification:** From `apps/api`, `bun run gate` and `bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts`; from repository root, `git diff --check` and `bun run check:security` after adding applicable evidence. Relevant commands must exit zero before readiness claims.

- [x] Run bounded `EXPLAIN (ANALYZE, BUFFERS)` on the intended joined page query in the isolated local test environment with representative populated groups/issuances. Record period filtering, join behavior, aggregate row count, execution time, and index/no-migration decision. Do not persist benchmarking data in development.
- [x] Run security review for bound SQL, fixed identifiers, unchanged auth, eligible-member scope, and response exposure; record findings. Apply the selected mode's review checkpoint before proceeding.
- [x] Run backend and complete-change code review covering the new join in all branches, filtering-independent totals, pagination, role/tie preservation, and test fixture cleanup. Record findings and fixes/re-review, then honor the mode's checkpoint.
- [x] Run fresh focused suites and gate after the last edit. Check the spec line by line against implementation and test evidence.
- [x] If a local browser session is available, confirm populated Forecast FG ordering across pages and no rank label. Record unavailable browser access accurately; do not equate typecheck with visual evidence.
- [x] Record final diff scope and verification status. Prepare a coherent commit after required checks; keep hooks enabled. A push/PR is not necessary to satisfy the requested local change unless separately requested.

## Evidence Log

- Planning: branch active; base matches locally tracked `origin/main`; initial worktree had no unrelated changes.
- Database inspection: existing group and issuance period indexes found; query-plan evidence is an execution task.
- Contract inspection: existing response provides membership and sales history; ordering requires no payload changes.
- Plan verification: file references, required skills, dependency order, scope, and execution-mode handoff checked before delivery.
- Execution mode: FULL EXECUTION selected by user message `1`; plan approved through that execution handoff. Executor is Codex inline, using the already approved dedicated branch/current checkout.
- Baseline: sandbox test run failed with local PostgreSQL/Redis ECONNREFUSED. Exact escalated rerun passed 7 existing `forecast.service.get` tests, 0 failures. Baseline API `bun run typecheck` exited 0.
- Database/shared prerequisites: existing eligible-FG/group/issuance models and indexes cover this query; no schema or shared-contract change. Existing contract commit remains the base SHA above. No empty migration or commit created.
- RED: focused service reader suite had 11 expected group-order failures (11 passes); the dedicated HTTP ordering test failed with Alpha before higher-sales Beta. Failures occurred before production edits.
- GREEN: `bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts` exited 0: 161 passed, 0 failures, 435 assertions. Coverage includes last-month and year rollover, group/member/channel sums, hidden siblings, status filtering, both sorts/directions, equal/missing sales, eligibility exclusions, roles, pagination, ungrouped-last, constant calls, HTTP schema, and existing authorization tests.
- API gate: `bun run gate` exited 0: conventions 0 errors/0 warnings, 21 architecture tests passed, typecheck passed.
- Query-plan probe: temporary `/private/tmp/forecast-sales-query-plan.ts` captured actual SQL from each reader branch and applied `EXPLAIN (ANALYZE, BUFFERS)` inside a rollback-only transaction in the isolated `_test` database. Fixture: 200 groups, 1000 FGs, 1000 Forecast rows, 24000 issuance rows across 12 months and 2 channels. No fixture records persisted.
- Query-plan result: after ANALYZE of synthetic fixtures, the period filter used `fg_issuances_year_month_idx` through a Bitmap Index Scan (2000 matching issuance rows); group totals were computed by a HashAggregate once (200 groups). Ordinary, status, and need_produce branches took 2.222, 2.564, and 2.598 ms respectively. Small member/group tables used intentional sequential scans. Existing indexes sufficient; no migration. These are local synthetic timings, not a production latency guarantee.
- Probe limitation: the initial run without current fixture statistics selected nested-loop repeated aggregate scans (~85-89 ms); refreshing fixture statistics produced the representative hash plans above. Prisma/pg emitted its existing concurrent-query-in-transaction deprecation warning during reader hydration in the temporary probe; no application code was changed for that unrelated warning.
- Security: `backend-security-review` passed with no findings; evidence in `docs/superpowers/reviews/2026-09-29-forecast-group-sales-order-security-evidence.md`. SQL values remain bound, identifiers fixed, route/auth and response shape unchanged. Post-security approval is required before backend code review.
- Automated security working-tree scan: called the repository's exported `scanChangedFiles` / `validateEvidence` against the actual changed reader and current evidence file, rather than an empty main-to-HEAD range before commit. Exit 0, findings [], evidenceErrors []. `git diff --check` also exited 0.
- Browser: not run; no frontend presentation changed. Actual HTTP list ordering across pages was verified by the real integration test. Browser behavior is not claimed separately.
- Final scope: one production reader, two existing test files, spec/plan/security evidence. No frontend, schema, migration, or unrelated edits.
- Post-security checkpoint: approved when the user invoked `backend-code-review` and `backend-dev-flow`; existing FULL EXECUTION mode retained.
- Backend quality review: Codex inspected the working-tree production/test diff against the approved spec and SOP catalog, including backend-code-review architecture/query/data-access references and `rbac-permissions` Checklist B. No issues found; existing GET permission and canonical query validation are explicit, and no route or permission implementation changed.
- Independent whole-change review: reviewer `/root/forecast_code_review` read the actual working-tree diff, spec/plan/security evidence and applicable rule references. No issues found. The reviewer ran no DB tests, preventing shared-test-environment concurrency.
- Fresh review verification: the same service/route command exited 0 with 161 passed, 0 failures, 435 assertions in 3.59s. Working-tree security scan exited 0 with findings [] and evidenceErrors []; `git diff --check` exited 0.
- Post-code-review checkpoint: approved by user message `lanjutkan`. Finalization stays local on the feature branch, as specified by this plan; no push or PR requested.
- Final pre-commit verification: service/route suites passed 161 tests, 0 failures, 435 assertions in 3.45s; API typecheck exited 0; `git diff --check` exited 0. No production changes were made after the reviewed implementation.
- Delivery: prepare commit `feat(forecast): order FG groups by last-month sales` with hooks enabled. Final commit identity is available in Git history; branch is preserved for the user.
