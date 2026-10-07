# Forecast allocation correction

## Authorized scope and execution

User approved chronological allocation on 2026-10-06 at 21:08 and requested
the fix through Recommendation at 21:09. Continue the approved inline execution
on `feature/rm-recommendation`; preserve existing sidebar changes.

Contract: stock 2500, gross [500, 200, 300, 500, 1500] produces
[0, 0, 0, 0, 500]. Need Produce is first-month unmet demand (0); surplus after
first month is 2000. Coverage includes the first four months.

Sequential fix plan:

1. Reproduce allocation, coverage and PERCENTAGE Safety bugs with pure tests.
   Required skills: systematic-debugging, backend-testing. Verification: RED/GREEN.
2. Share the chronological helper between FG and BOM, retaining BOM rounding.
   Required skills: backend-service, backend-testing. Verification: mapper/engine/BOM tests.
3. Prove FG list/detail → recipe list/material detail → RM recommendation consistency.
   Required skills: backend-testing. Verification: real test DB Forecast suites.
4. Review security/code, update calculation docs and run API gates.
   Required skills: backend-security-review, backend-code-review, verification-before-completion.
   Verification: typecheck, conventions/architecture, build and diff checks.

No database migration or wire-schema change: existing Forecast, FGSafetyStock,
FGRecipeItem and RM planning contracts cover the correction. No permission,
route, transaction or persistence change. Independent RM engine formulas stay
unchanged. Stored Safety lifecycle remains separate from this arithmetic fix.

## Evidence

- RED: 25 passed, 11 failed; failures reproduce incorrect allocation/coverage/Safety.
- GREEN: 73 pure tests passed, 238 assertions across five files.
- API typecheck passed.

## Exclusive integration resource slot

- Owner: `/root`, current foreground task; no delegated runner.
- Targets: local PostgreSQL `flamboyan_test`, Redis DB `1`.
- Environment guard confirms targets differ from development; Redis initially empty.
- Runner: `/private/tmp/forecast-allocation-integration.ts` under `NODE_ENV=test`.
- Test command: `bun test --serial --timeout 60000 src/test/forecast/`.
- Before tests: custom-format pg_dump and pg_restore --list validation.
- After child exit: restore test DB backup; verify Redis returned to empty.
- Status: released. Runner session 26908 / test PID 31575 exited with status 0;
  restoration completed successfully. Two earlier wrapper attempts stopped before
  backup/test execution because of dependency-path and logging configuration errors.

Completed integration: **856 passed, 0 failed, 4280 assertions, 52 files**.
Log: `/private/tmp/forecast-allocation-1791296314559-tests.log`.
Backup: `/private/tmp/forecast-allocation-1791296314559.dump`.
Restore exited 0; Redis confirmed empty. No application test process remains.

API conventions passed; architecture **21 passed, 0 failed**. Security/code
review found no remaining issue in the scoped diff; see
[security evidence](2026-10-06-forecast-allocation-security-evidence.md).
API build (`prisma generate` and TypeScript emit) passed. Working-tree security
scanner inspected 18 changed/untracked files with zero findings/evidence errors;
`git diff --check` passed. Unchanged frontend retains the earlier 42-test,
check/typecheck and build evidence. No full monorepo or remote CI pass claimed.

Cross-module integration covers the user's example across October 2026–February
2027. FG list/detail both return [0, 0, 0, 0, 500], Need Produce 0, surplus 2000,
coverage January 2027. Recipe quantity 2 yields RM [0, 0, 0, 0, 1000] in recipe
list, material detail and RM list/detail. Actual-based Safety 18 and RM stock 30
produce recommendation 988. Reads preserve stored gross values.

Existing Forecast tests also cover shared-RM aggregation, Open PO, zero overrides,
finalization, exports and RM_ENGINE isolation. Browser and remote CI not run.

## Completion checklist

- [x] Correct stock allocation, first-month consistency and stock coverage.
- [x] Preserve BOM rounding, gross persistence and independent RM behavior.
- [x] Verify newly generated PERCENTAGE Safety against corrected allocation.
- [x] Verify real database chain, existing Forecast suites and API quality gates.
- [x] Update API calculation docs, superseded examples, changelog and review evidence.

Operational note: corrected FG allocation is visible on read. Previously stored
PERCENTAGE Safety requires an ordinary rerun of unlocked periods; no data rewrite
or finalized-history repair was performed. A switch to Legacy's dynamic read-time
Safety would be a separate policy change, not required to correct this allocator.

## SOP scope

Pure typed helpers only; no new HTTP, SQL, credentials, external I/O or DB writes
in production. Request validation/RBAC and FINALIZED write guards unchanged.
Existing gross persistence and separate BOM rounding remain explicit boundaries.
