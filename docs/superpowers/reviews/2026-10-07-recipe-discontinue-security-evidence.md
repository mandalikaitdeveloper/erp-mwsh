# Recipes Discontinue visibility correction

Scope: apps/api/src/modules/application/forecast/recipe/recipe-read.shared.ts and recipe.service.ts; recipe service, export, and route regression tests.
Skills: systematic-debugging, backend-service, backend-type-safety, backend-testing, test-driven-development, backend-security-review, backend-code-review, verification-before-completion.

Findings: Recipe list/count/export SQL and detail lookup filtered deleted FG but
did not exclude DISCONTINUE. The BOM projection already filters eligible status;
projection filtering alone does not remove FG from list or detail responses.
No security issue found in the scoped diff. Existing recipe read permissions and
validated query/slug boundaries remain in place. SQL remains a Prisma tagged
template with a constant enum comparison; no dynamic identifiers or new inputs.

Remediation: Exclude DISCONTINUE in the shared list/count/export SQL predicate
and the Prisma detail query. Direct detail reads return the existing 404 error.
Other FG statuses remain visible and stored recipes are preserved. Existing FG
status mutation invalidates recipe/BOM queries in the frontend.

Re-review: Inline backend-security-review and backend-code-review found no
actionable issue. The filters apply before counting and pagination and are
shared with CSV/print exports. No route, contract, schema, or mutation changes.

Verification: Fast path on the existing main branch at the user's request.
Root exclusively owned PostgreSQL flamboyan_test / Redis DB 2 for each serial
runner; each process completed with preload cleanup before the next runner.
Baseline: recipe service 23 pass / 0 fail. RED: list/detail regressions failed
with extra list records and resolved detail; export regression included a
Discontinue FG; direct detail route returned 200 instead of 404.
GREEN: recipe service/export/routes/BOM service tests 57 pass / 0 fail,
174 assertions across four files. Non-Discontinue statuses remain readable;
Discontinue recipes remain stored. Existing pg concurrent-query deprecation
warning appears in both baseline and final service tests.
API gate passed: conventions (0 errors/warnings), 21 architecture tests, and
TypeScript typecheck. Working-tree security scan found no findings or evidence
errors; git diff --check passed. No full monorepo CI or browser run was performed.

Status: PASS
