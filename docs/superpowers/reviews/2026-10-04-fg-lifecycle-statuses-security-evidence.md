# FG lifecycle status extension

Scope: apps/web/src/features/inventory/fg/components/table/columns.tsx, components/fg-filter-dialog.tsx, use.fg.ts and fg.service.ts; packages/shared/src/enums.ts; apps/api/prisma/schema.prisma and migration 20261004204000_add_fg_lifecycle_statuses.
Skills: backend-database, backend-schema-dto, frontend-schema-dto,
backend-type-safety, frontend-type-safety, frontend-query-hooks,
frontend-ui-design, backend-testing, frontend-testing,
backend-security-review, frontend-security-review, backend-code-review,
frontend-code-review, verification-before-completion, postman:api-engineer.
Branch: `feature/forecast-percentages`.
Base: `d2db1ef0`.
Authority: User requested adding `DISCONTINUE` and `NEW_LAUNCHING` on this branch
while Claude reviews the existing Forecast work.

Findings: No security or code-quality findings in this scoped production diff.
Remediation: Added both values to the canonical shared and Prisma enums, with
matching table badge and notification metadata. Status filter now has an
explicit accessible label. Existing form, Builder and filter choices consume
the shared enum, and backend consumers retain canonical Zod validation.
Re-review: Reviewed the enum and migration against each other, all exhaustive
FG status maps, Create/Edit/Builder consumers, request/response/query schemas,
status route permissions, CSV/print filters and the new integration assertions.
Status: PASS

## Review boundaries

- Database migration only adds two enum values; existing rows, defaults,
  relations and indexes are preserved. No new query/index pattern is introduced.
- Existing `inventory:fg:write` and read/export permission checks remain the
  authorization boundary. No route, permission, audit or service behavior is
  added, and no credentials, storage, redirects or untrusted HTML are changed.
- Presentation uses semantic destructive/info tokens and existing icon/button
  primitives. Exhaustive status metadata covers all five values.
- Forecast and grouping eligibility retain existing ACTIVE/FAVOURITE checks.
  The new statuses introduce no automatic forecast behavior.
- CSV/print exports include the new status strings and accept their filters.
  The existing import format has no STATUS column and is not extended here.
- Other Claude work and staged changes are outside this review; this report
  does not assert whole-branch readiness or a clean working tree.

## TODO / verification

- [x] Extend Prisma/shared enum and supply additive migration.
- [x] Add badge/notification metadata and preserve shared form/filter choices.
- [x] Update API docs, frontend integration, Postman description and changelog.
- [x] Review security, type safety, SOP and production diff.
- [x] Shared RED: two new status cases rejected by the old enum.
- [x] Shared GREEN: 68/68 FG schema tests; entire shared suite 411/411.
- [x] Test migration applied only to `flamboyan_test`; dev database untouched.
- [x] API FG routes: 38/38 PASS, including new status persistence, filtered list,
  CSV and print. Existing authentication, permissions and invalid-value checks
  are included in the scoped file.
- [x] Frontend status filter: 7/7 PASS; existing form/service tests 13/13 PASS.
- [x] Record final check/typecheck/build results, including the root check timeout.
- [ ] Dev migration deployment: existing Claude role migration also remains
  pending, so this task does not apply all pending migrations to dev.

Browser verification: skipped — existing user instruction `no`.
Full frontend/backend suites: not rerun; verification stays scoped to this
enum extension and its consumers.
No commit, push or merge is performed by this task.

Final gates so far: enum/module parity 0 errors/warnings; scoped security scan
0 findings/evidence errors; frontend conventions 0 errors/warnings; API
conventions 0 errors/warnings. Root build exited 0 (frontend built fresh, API
build was a cache hit for the submitted content). Root check completed 20/21
API architecture tests; naming test N1 exceeded 120 seconds while another
Claude Git-hook check was running concurrently. No naming violation was
reported, but the overall check exited 1. Shared check was a cache hit; shared
typecheck executed successfully in the later root typecheck run.
API typecheck hit Node's default 2 GB heap limit and exited 137; its direct
4 GB rerun passed (exit 0). Frontend architecture checks passed 9/9.
Frontend typecheck passed (exit 0); shared, API and frontend typechecks all
have successful scoped results. Final `git diff --check` passed. The root
check timeout is not recorded as a clean full-gate pass.

Environment finding: `bunx prisma` did not inherit the explicit test env and
read the dev datasource on read-only status checks. Test migration execution
used `bun --env-file=.env.test node_modules/prisma/build/index.js` after its
datasource was verified as `flamboyan_test`. API tests used explicit `.env.test`,
whose Redis DB 1 differs from dev DB 0. No dev migration was executed.
