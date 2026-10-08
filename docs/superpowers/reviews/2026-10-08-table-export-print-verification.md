# Table export/print verification

Execution: FULL EXECUTION; executor Codex BE + FE; branch feature/outlet-json-upload; current checkout retained by user instruction.

## Prerequisites and baseline

- Approved spec: ../specs/2026-10-08-table-export-print-design.md
- Approved plan: ../plans/2026-10-08-table-export-print.md
- Fresh baseline: check:bun, check:parity --strict, check:workflow exited 0.
- Shared Unit baseline: 5 tests passed, 0 failed.
- Sidebar baseline: 39 tests passed across 2 files.
- Read-only model/route audit complete: source-backed routes and identity verified; user approved additive index migration for existing deficiencies. Unit prerequisite verified separately: numeric PK, unique slug, name Btree + units_name_trgm_idx migration; no Unit migration required.
- Sidebar has no database/shared dependency; report consumers wait for audited database and tested shared contract commit.

## Test-resource slot

No database/Redis runner active. Controller owns exclusive slot; workers must request it. Expected isolated targets: flamboyan_test and Redis DB 2; resolve/validate and record backup/restore before first dependent runner. Known localhost sandbox limitation: use host-access execution for dependent runners. No migration is scheduled.

## Dataset coverage

| Dataset | Wave | Stable ID | Contract commit | BE/FE | Verification | Security/code review | UIT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| unit | Pilot | positive integer `id` | pending | not started | pending | pending | pending |
| fg | A | `slug` | pending | not started | pending | pending | pending |
| rm | A | `slug` | pending | not started | pending | pending | pending |
| supplier | A | `slug` | pending | not started | pending | pending | pending |
| fragrance | A | `slug` | pending | not started | pending | pending | pending |
| outlet | A | `slug` | pending | not started | pending | pending | pending |
| warehouse | A | `slug` | pending | not started | pending | pending | pending |
| fg-stock | B | product `slug`, query fixes location/period | pending | not started | pending | pending | pending |
| fg-stock-summary | B | product `slug`, query fixes month range | pending | not started | pending | pending | pending |
| rm-stock | B | material `slug`, query fixes location/period | pending | not started | pending | pending | pending |
| rm-stock-summary | B | material `slug`, query fixes month range | pending | not started | pending | pending | pending |
| fg-issuance | B | `fg_slug` | pending | not started | pending | pending | pending |
| fg-issuance-rekap | B | `fg_slug`, query fixes month/year | pending | not started | pending | pending | pending |
| rm-issuance | B | `rm_slug` | pending | not started | pending | pending | pending |
| rm-issuance-rekap | B | `rm_slug`, query fixes month/year | pending | not started | pending | pending | pending |
| issuance-channel | B | positive integer `id` | pending | not started | pending | pending | pending |
| forecast-fg | C | `fg_slug` | pending | not started | pending | pending | pending |
| forecast-others | C | `fg_slug`, query fixes Others scope | pending | not started | pending | pending | pending |
| forecast-rm | C | `rm_slug`, query fixes group/period | pending | not started | pending | pending | pending |
| recipe | C | `fg_slug` | pending | not started | pending | pending | pending |
| recipe-material | C | allocation `fg_slug` + `line_index`, route fixes rm_slug | pending | not started | pending | pending | pending |
| forecast-group | C | GUID `id` | pending | not started | pending | pending | pending |
| forecast-history | C | positive integer `id` | pending | not started | pending | pending | pending |
| po-draft | D | `slug`, draft/category query | pending | not started | pending | pending | pending |
| po-candidates | D | `rm_slug`, category query | pending | not started | pending | pending | pending |
| po-list | D | `slug`, lifecycle/category query | pending | not started | pending | pending | pending |
| po-approvals | D | `slug` | pending | not started | pending | pending | pending |
| po-deleted-drafts | D | GUID audit `id` | pending | not started | pending | pending | pending |
| po-discrepancy | D | `po_item_slug` | pending | not started | pending | pending | pending |
| user | E | GUID `id` | pending | not started | pending | pending | pending |
| division | E | GUID `id` | pending | not started | pending | pending | pending |
| position | E | GUID `id` | pending | not started | pending | pending | pending |
| activity-log | E | integer `id` | pending | not started | pending | pending | pending |
| address | E | GUID `id`, actor-owned | pending | not started | pending | pending | pending |

Warehouse detail stock and Forecast RM/Draft/PO category variants need separate browser acceptance under their shared dataset adapters.

K6 skipped — not requested. Browser/Excel acceptance pending implementation.

## Source audit decisions

- Materials allocation selection uses fg_slug under fixed rm_slug/period; service aggregates duplicate ingredients, no line_index.
- User selection is Account.id; public list excludes current actor and developer position.
- Address /me/addresses requires explicit authentication and account-to-user ownership; no personal permission/new RBAC key.
- Issuance CSV preserves existing export capability; print preserves read capability.
- PO approvals require category approve capability and exclude self submission. Deleted-draft reports omit snapshots.
- Candidates current list silently caps 500: report adapter must count and read full predicate separately.
- Existing index deficits: Division/Position.name, Address.created_at, Account.created_at, ForecastGroup.updated_at. No migration executed; user approved additive migration; related wave gate pending tested migration.
- Missing reference-features.md and gotchas.md confirmed by bounded search; use existing Unit and FG service/controller/routes and Outlet/report neighbors as fallback source references.

## Sidebar Task 1

RED: affected sidebar test command exit1, 2 failures/39 passes. GREEN: same command exit0, 41 tests across2files. Independent sidebar_spec_review: spec compliant; frontend-code-review no findings. Browser evidence remains pending.

## Migration runner reservation

Owner root; target localhost PostgreSQL flamboyan_test; database-only isolated schema test (no Redis/reset via MIGRATION_ONLY). Command: bun test --serial src/test/migration/table-report-indexes.test.ts, host-access context, after validated backup /private/tmp/table-export-print-test-db.dump. Session pending. Restore after runner exits before releasing slot.

## Pilot verification and handoff

- Tested shared contract commit 78c6d944. Shared RED missingexports; GREEN9tests63assertions; check/typecheck0. Independent spec/code review no findings. Precommit checks fresh shared/API21architecture/APIbuild/web9architecture+typecheck passed.
- FEselection/Unitaffected8files36tests passed. Missing ClearSelection originalscope found by spec review, completed with actual two-pageclear regression RED/GREEN2files7tests. Repeat independent spec/quality/security review no findings. Webtypecheck0 before tiny correction, incremental pending.
- BEhelpers ARCH_ONLY4tests23assertionspass. Unit RED0pass12fail missingreport/404. GREEN25tests194assertions4files inclexistingCRUD; APItypecheck0. ALL50k succeeds/50,001fails. AddedSELECTED50k testpending; subsequentrunfailedbeforeAll dueFKreset conflict, notservicebehavior.
- Index migration RED missingfile; initialGREENs uncovered bitmap and NULL-leading-order issue; finalpartialliveindexes3tests30assertionspass. Prisma validate/generate0; independent spec/qualityclean. No deployment.
- PostgreSQLbackup/restore succeeded around runners; one restore initiallyexit1 without retaineddiagnostic, exactinstrumentedretry0. Redisbackup/restore0.

## External runner conflict

Host ps confirmed PID38083 (parent38082), bun test --serial --timeout60000 src/test/forecast/, belongs another session outside controller slot. User explicitly chose wait for completion. No killing or newDBrunner/restore while externalrunneractive. Testslot blocked externalresource; source/FE work continues.

## Concurrent external workspace edits

Source status now includes forecast/rm/internal/rm-forecast.read.shared.ts, rm-planning.scope.shared.ts and test/forecast/rm/rm-issuance-order.test.ts from another session (none assigned to this task workers). Preserve those edits; do not stage/revert them. Relevant later wave integration must inspect stable external changes before modifying overlapping paths.

WaveAshared18tests192assertions+sharedcheck0 after typed strict intersections corrected Zodpipevariance. Independent review pending.

## Updated handoff and exclusive slot

- Master shared commit6df229ee; precommitsharedcheck/APIarch21/APIbuild/webarch9+typecheck0. Concurrentexternal3ForecastRMfileswerealreadyinstagedindexandcapturedincommit; recordactualcontentsandincludeinreview, preservehistory. Futurecommitsuseexact--onlypaths.
- Indexprerequisitecommitfa2eefe0 exact3ownedfiles;precommits0,isolatedmigrationtested/generationverified. Notdeployed.
- WaveBshared27tests191assertions+sharedcheck0; independent spec/qualityclean. Contractcommitpending.
- HostpsnowconfirmsnoexternalDBrunner. RootreservesexclusivePGflamboyan_test+Redis2; refreshcurrentteststatebackupbeforecombinedUnitselectedboundary+WaveAREDrunner. Ownerroot, exactcommandbun test --serial src/test/master/unit/unit-report.service.test.ts src/test/reports/master-reports.service.test.ts src/test/reports/master-reports.routes.test.ts. Releaseonlyafterrunnerexit+restore.
- FEgenericreporthook/optionalprint-rendercallbackownershipexpandedtoWaveAFEworker; nooverlapwithotherworkers, testsrequired.

## Current incremental evidence

- Wave A master BE: combined 50 cases initially 46 pass with 4 RM fixture failures; real rate fixture corrected, affected RM/Warehouse 7 tests/93 assertions pass, FG legacy/new 17 tests/98 assertions pass. Unit SELECTED 50k boundary passes. API typecheck passed. Independent Wave A BE review clean.
- Wave A FE: print endpoint corrected to /report/print; affected 33 tests passed including actual complete-clear regressions. Web typecheck passed; independent review clean.
- Wave B shared 27 tests/191 assertions and check passed, independent review clean. Shared files were captured by concurrent external commit bd8fc27b; exact source handoff verified. Preserve external history.
- Wave B FE: stock/services 47 tests passed; issuance scoped tests and incremental cross-page/column tests passed, web typecheck passed. Review in progress.
- Wave B BE RED: 1 pass/14 expected missing-method and missing-route failures, 22 assertions, 1.72s. Database and Redis restored successfully; slot released. Implementation underway; zero-quantity rekap channel catalog correction pending before GREEN.
- Wave C canonical shared contract work started; consumers remain pending until tested committed handoff. Browser, whole-feature review and remaining waves are not complete.

## Final narrowed-scope verification

Only 12 existing report datasets and sidebar remain. Excluded contracts/endpoints and additive index migration were removed. Shared gate: 578 tests passed. Web logic: 1041 tests passed; web conventions, architecture, typecheck and production build passed. Focused C/issuance: 22 tests, 488 assertions passed. Final FG presentation case: 1 passed, 5 assertions. Final RM Master/group presentation and valid 50k Others selection: 1 passed, 14 assertions (7.42s). Final API typecheck exit 0. Test PostgreSQL and Redis snapshots restored after the run. Browser inspection blocked by Computer Use permissions; no E2E claim.

Final API production build exit 0; workflow and parity checks passed; git diff --check clean. Changes remain in the current checkout.

## Recipe and FG issuance CSV corrections

RED: Recipe default CSV rejected by canonical import schema; FG default CSV still CODE/QTY. GREEN: 14 scoped service/route cases and 260 assertions passed, including Recipe ALL/SELECTED canonical ingredient CSV, FG full-scope CSV, export authorization, escaping, and actual import preview round-trip. Additional two-channel/filter/rekap case passed (4 assertions). API production build passed. Test database and Redis snapshots restored. FE code unchanged; prior FE evidence retained. No webapp-testing, per user instruction.
