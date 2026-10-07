# Forecast finalized freeze security evidence

Skills: backend-security-review, frontend-security-review

Scope: apps/api forecast and inventory/fg; apps/web forecast and inventory/fg.
Files: apps/api/src/modules/application/forecast/internal/forecast.period-lock.shared.ts,
forecast.mutation.shared.ts, forecast.run.shared.ts, forecast.read.shared.ts,
forecast.mapper.utils.ts; apps/api/src/modules/application/inventory/fg/fg.service.ts
and fg.controller.ts; apps/web/src/features/inventory/fg/fg.service.ts and use.fg.ts;
apps/web/src/features/forecast/components/finalize-dialog.tsx.

Findings: Review identified correctness/delivery defects in helper inclusion,
selected-month Need Produce, opposite-tab membership, DRAFT propagation and
concurrent restore purge reporting. No authorization bypass, injection, credential
exposure, unsafe redirect or HTML rendering sink was identified in this diff.

Remediation: Include the imported lock helper; compute selected-period production
need without the old run's actionable flag; exclude an opposite captured tab in
both SQL and ORM counts; skip only missing rows during frozen propagation; derive
purge IDs from parameterized DELETE RETURNING. Existing advisory and row locks
remain transaction-scoped. Forecast and FG routes retain explicit requirePerm,
validated input, audit logging after service success and sendSuccess responses.

Re-review: Inspected final service/read/mutation/helper diffs and FE consumers.
Tagged SQL, Prisma.join and concrete raw row types preserve the SQL boundary.
Purge count and sheet-delete jobs now use actual deleted IDs. The additive clean
response exposes only validated nonnegative counts, and frontend renders static
text plus these counts. No new token storage, env variables, redirects, file
uploads or queue payload formats were introduced. Existing Sheets worker payload
validation is unchanged. Browser was explicitly declined by the user.

Status: PASS
