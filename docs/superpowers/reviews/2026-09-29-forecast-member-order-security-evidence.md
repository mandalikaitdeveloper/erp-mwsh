# Forecast FG member ordering security evidence

Skills: backend-security-review
Scope: `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`; authenticated Forecast list behavior covered by `apps/api/src/test/forecast/forecast.routes.test.ts`.
Findings: none.

Security checklist:

- SQL injection: category/size identifiers and classification expressions are fixed. Period, search, filter, page, and sort values remain bound/whitelisted through `Prisma.sql` and the canonical Forecast query schema.
- Dynamic ordering: only the existing validated `code` / `need_produce` sort and `asc` / `desc` direction are interpolated as closed Prisma SQL fragments.
- Authorization and validation: the list route still applies `requirePerm("forecast:read")` and `validate("query", QueryForecastSchema)` before its handler. Existing route tests retain 401/403 coverage.
- Response exposure: no rank field or category/size FK is added to the response. Existing response mapping remains unchanged.
- Database safety: category and size are LEFT JOINed by their primary keys, one row per FG. The derived CASE expressions use fixed category text; joins do not mutate records or multiply the group aggregate.
- Out-of-scope checks: upload/import, queues/workers, token/secret handling, mutation authorization, and activity logging are untouched.

Remediation: none required.
Re-review: inspected the complete base-to-HEAD production diff, all three ID-page query branches, order precedence, null handling, fixed regex/identifiers, route validation and authorization, and unchanged response mapping. The focused RED/GREEN service checks passed, the authenticated route regression passed, and the fresh Forecast service/routes suites passed 171 tests. API typecheck, convention check, 21 architecture tests, and affected-package commit gates passed. The bounded query-plan check used READ ONLY transactions and scoped fixtures; no schema/index changes were introduced.

Status: PASS

Owner: Codex
Mode: FULL EXECUTION
Executor: Inline execution
Base/contract commit: `8ba2d6d6a258891b06aeed474a9c740fa1f5f8dc`

The fixed security-review checkpoint is complete. No review fix was needed.
Await user approval before continuing to the backend quality-review checkpoint.
