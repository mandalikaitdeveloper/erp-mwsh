# Percentage review remediation

Owner authorized fixes on 2026-10-04 and continuation on 2026-10-05. Base reviewed
implementation: `85966415`, branch `feature/forecast-percentages`, PR target `main`.
After verification, the owner authorized commit/push, PR to `main` and CI monitoring
at 09:07 WIB. Original findings:
[full review](2026-10-04-forecast-percentage-full-review.md).

## Changes and regression evidence

| Finding | Resolution | Regression |
| --- | --- | --- |
| P1 double stock deduction | Table, print and CSV use stored Percentage net final directly; MODEL/RM/Others keep previous interpretation | Positive stock: gross 1000, stock 300, need 700; zero need and RM/Others controls |
| P1 partial repair | Parameters, assignments and verification use one Prisma transaction | Real DB forced group failure and verification failure leave no changes |
| P2 repair scope/status/preview/no-op | Current DB status, seed-managed ownership, complete before/after plan and delta-only writes | Real DB user-owned/non-fixture/partial field preservation, both lifecycle directions, preview parity and repeated timestamp preservation |
| P2 ACUAN scope | Whole-group ACUAN restored; EDAR remains per eligible Main Bottle/Vial role | Pure diagnostic RED 2 failures → GREEN; settings service list/detail parity 32/32 |
| P2 false accuracy | Percentage absolute_error is null | Native null assertions; no null-to-zero masking |
| P2 stale pooled demand | Complete input pool locked before calculation; one SERIALIZABLE transaction across all SQL chunks | Real concurrent eligibility conflict yields retry message and no rows; 501-FG second-chunk failure rolls back forecast and safety writes |
| P2 fallback explanation | Invalid stored inactive Percentage runs MODEL with reason, including empty results | Nonempty/empty fallback message tests |
| P2 cached dialog scope | Scoped hook refreshes settings every dialog open; fetching/error blocks submit | Cached settings old-hook RED → fresh-hook GREEN |
| P2 Growth wrong year | Draft bound to loaded year; pending/error year data blocks edits/save | Delayed/failed year fetch and same-year dirty refresh tests |
| Additional P2 cleared Growth ignored | Track edited months; blank sends null, zero remains zero, untouched months omitted | Clear-only and mixed edits RED 2 failures → 28/28 GREEN |
| Test env incident prevention | Preload rejects unsafe target before importing test modules, including migration DB targets; reset/FLUSHDB also guard, including implicit dev Redis 0 | Seven pure isolation/credential-redaction tests pass |

Scoped API engine/repair suites: 26/26 passed, 92 assertions. Shared full suite:
416/416 passed. FE full suite: 232 files, 1578/1578 passed; later Growth clear
regressions also passed 28/28. The full FE run overlapped that final test addition;
the focused final run supplies fresh coverage for it.

The initial race RED attempt failed on a test-only text/uuid comparison and is
not evidence of stale demand. After correcting the fixture, the real race exposed
PostgreSQL 40001 without the intended rerun message. Final regression passes with
P2034 and raw P2010 SQLSTATE 40001/40P01 handling; unrelated SQL errors remain errors.

## Architecture and review

Percentage keeps the 500-FG SQL batches inside one SERIALIZABLE transaction;
group, FG and parameter input rows are locked before demand computation. Existing
120-second timeout now covers the complete Percentage run. MODEL retains its
previous per-chunk transactions. High-volume lock duration has no load-test proof.
PG8 emits a deprecation warning for concurrent queries on one transactional
connection; this was not a test failure.

BE security/code review and FE security/code review found no remaining blocker
in the reviewed remediation. Canonical shared contracts and permissions unchanged.
Repair role totals are informational; user-edited values are preserved rather
than normalized automatically to 100%.

Added Percentage API/FE contract docs, nine local Postman examples (canonical
validation errors, skip details, 409 guards), repair commands, changelog and plan
progress. No Postman cloud push/live execution.

## Verification

| Gate | Fresh result |
| --- | --- |
| Shared check / full tests | PASS; 0 errors/warnings; 416 tests |
| API focused engine/repair | PASS; 26 tests |
| API settings service | PASS; 32 tests |
| API check | PASS; conventions clean, architecture 21 tests |
| API typecheck | PASS after final guard refinement, with 6144 MB heap; default heap OOM |
| API full tests | PASS; 2506 tests / 187 files / 5884 assertions; isolated launcher, no simultaneous typecheck |
| Migration tests | 13 PASS; 2 discovery errors because existing Purchase tests require a different configured DB role; Percentage enum migration PASS |
| API build | PASS |
| FE full tests | PASS; 232 files / 1578 tests |
| FE final Growth/settings tests | PASS; 28 tests |
| FE final check/typecheck | PASS; conventions clean, architecture 9 tests, typecheck clean |
| FE build | PASS |
| Postman validate / parity / security | PASS |
| Browser | Not verified; owner explicitly declined |

Local Bun 1.3.10 does not support the package test script's
`--path-ignore-patterns` flag. The equivalent full API run enumerates every
`src/test/**/*.test.ts` except migration tests. Its outer launcher starts with
`NODE_ENV=test` and calls the environment guard before launching the child.
Migration tests run separately. No flags, assertions or coverage were weakened.

Two pre-existing Purchase migration suites refuse the current local test
connection role (their allowlist hardcodes a different role). Their safety
allowlist and ignored `.env.test` were not changed. This is a remaining
environment prerequisite, not evidence that those migration behaviors passed.
The feature's Percentage enum migration passed.

An earlier isolated full API run had 2503 passing tests and one architecture
timeout while typecheck ran concurrently. A complete serial rerun with unchanged
timeouts passed all 2506 tests, including the final guard regressions; N1 finished
in 37 seconds. No test or rule was skipped to resolve the timeout.

## Development environment incident and recovery

The first full-suite launcher used `bun -e` without setting NODE_ENV before Bun
loaded env files. It inherited development DATABASE_URL/Redis settings into the
child test process, overriding `.env.test`. Test preload reset `erp_v1` and
flushed Redis DB 0. Both affected full-suite runs were stopped and are invalid
verification evidence. This was an execution error; direct earlier `bun test`
regressions correctly used the isolated test environment.

Read-only impact check found zero FG, RM and forecast rows. Owner explicitly
approved restore after preserving the affected state. Actions:

1. Verified original custom-format backup with `pg_restore --list`:
   `/private/var/folders/y7/byttg15936dc9ft51z8xdj2w0000gn/T/opencode/erp_v1_before_pct_repair_20261004_233143.dump`.
2. Saved and verified impacted-state snapshot:
   `/private/tmp/erp_v1_after_test_env_incident_20261005_0836.dump`.
3. Restored original backup using `--clean --if-exists --no-owner
   --exit-on-error --single-transaction`; command succeeded.
4. Read-only post-restore verification: **198 FG, 335 RM, 3 accounts, 360
   forecasts, 198 FG forecast parameters**.

Restore recovers the 2026-10-04 23:31 snapshot, not changes made afterward.
Redis cache/session data is outside PostgreSQL backup and was not restored.
Restored ForecastModel enum has no PERCENTAGE yet. Development migration/repair
deployment remains pending; no post-restore seed or Percentage repair was applied.
Future tests reject inherited dev DB/Redis targets before reset.

Logs: `/tmp/percentage-fix-api-full-safe.log`,
`/tmp/percentage-fix-be-green3.log`, `/tmp/percentage-fix-fe-full2.log`,
`/tmp/percentage-dev-restore.log`, `/tmp/percentage-env-guard-green.log`.
