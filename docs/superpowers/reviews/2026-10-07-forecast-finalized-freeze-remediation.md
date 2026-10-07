# Finalized freeze review remediation

User authorized fixes, retesting, commit of all uncommitted changes and PR to main.
Inherited mode: FULL EXECUTION. Browser explicitly declined. Root executes inline.

Scope: commit the missing period-lock helper; align finalized Need Produce with
the selected-period projection; prevent captured FGs leaking into the opposite
live tab; preserve existing DRAFT propagation; report actual purged IDs under
concurrent restore. Harden the existing lock race test by surfacing errors.

Skills loaded: receiving-code-review, systematic-debugging, backend-service,
backend-testing, backend-type-safety, test-driven-development. Existing approved
spec and plan remain the feature authority; this report records scoped corrections.

## Test resource ownership

Root exclusively owns PostgreSQL `flamboyan_test` / Redis DB 2 during remediation.
Runner: `/tmp/forecast-freeze-runner.ts`, backup before every dependent run,
restore after child exit. Commands, process handles and results recorded below.
No development database writes or overlapping DB suites are permitted.

## Verification

- RED: affected forecast freeze and FG clean tests reproduced five failures
  before production fixes (18 pass, 5 fail).
- GREEN: same affected tests passed (23 pass, 0 fail).
- Final regression: `bun test --serial --timeout 60000 src/test/forecast/ src/test/inventory/fg/`
  passed 1,222 tests across 78 files, 0 failures, 5,262 assertions.
- Final migration: `bun test --serial src/test/migration/forecast-finalized-freeze.test.ts`
  passed 1 test, 0 failures.
- Both final DB runners restored PostgreSQL and Redis with exit 0 and released
  the exclusive slot. Logs: `/tmp/forecast-freeze-regression.log` and
  `/tmp/forecast-freeze-migration-final.log`.
- API `bun run gate` passed conventions, 21 architecture tests and typecheck;
  API `NODE_ENV=test bun --env-file=.env.test run build` exited 0.
- Shared `bun test` passed 515 tests across 33 files, 0 failures.
- Unchanged FE scope retains passing gate, UI and build evidence from the
  implementation review; pre-push runs the complete monorepo gate again.
- Final inline code/security re-review found no remaining actionable findings
  in these corrections. See the adjacent security evidence report.
- Browser testing remains explicitly declined. Passing scoped checks do not
  establish the absence of every possible bug; remote CI is checked after PR.
