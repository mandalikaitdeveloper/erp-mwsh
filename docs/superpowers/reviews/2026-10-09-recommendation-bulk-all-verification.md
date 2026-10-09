# Recommendation bulk selection and Import ordering

Scope: select all materials across the current Recommendation category/filter
scope for bulk horizon; default Import ordering by name A-Z before pagination;
bulk horizon search by material name or barcode, preserving hidden selections.
Existing routes, shared contracts, permissions, and mutation limits are retained.

Root cause: bulk picker receives only the paginated list. Default backend scope
orders groups by latest FG issuance demand, including Import.

Execution: scoped bug correction on `bugfix/recommendation-bulk-all`.
Skills: systematic-debugging, test-driven-development, backend-service,
backend-type-safety, backend-testing, frontend-query-hooks, frontend-type-safety,
frontend-ui-design, frontend-testing, frontend-security-review, backend-security-review.

## Exclusive backend test slot

Owner: root agent, this session only. Dedicated PostgreSQL database:
`mandalika_test_recommendation_20261009` on localhost:5432. Created empty and
initialized with existing migrations; no production schema migration.
Redis: localhost, database 15. Initially zero keys and only the probe client;
no other active client on this database. `.env.test` targets these resources.
Production remains `mandalika` and Redis 5.

Planned runner: `bun test --serial src/test/forecast/rm/rm-planning.scope.test.ts`
with validated NODE_ENV=test and the dedicated test environment. No other runner
may use this pair. Test data did not preexist; preload resets/cleanup restore
the empty data boundary. Slot released only after runner and cleanup exit.

## Evidence

- Frontend RED: new full-scope query regression fails because full-scope query
  does not yet exist; existing 14 query tests pass.
- Backend RED: deterministic Import regression reproduced demand/ID ordering
  instead of name ordering. GREEN: 15 tests across planning scope and report,
  50 assertions, zero failures (isolated database/Redis runner exited).
- Frontend full-scope GREEN: 41 tests across query, page integration, planning
  dialogs, and planning hooks passed before the search addition.
- Search RED: four regressions failed due to the missing search input.
  GREEN on final search code: 21 tests across picker and page integration pass;
  covers name/barcode matching, missing barcode, no matches, select/deselect
  search results, preserving choices outside search, and cross-page mutation.
- Final API and web typechecks: exit 0. API required a 4096 MB heap after the
  initial default-heap OOM; the failing attempt is not counted as passing.
- API and web convention checks: zero errors and zero warnings.
- Browser verification: skipped per the user's explicit prior choice; no browser
  or test data mutations against production for UI verification.

## Security and code review

Status: PASS. Findings: no blocking findings in the affected diff.

Backend: fixed SQL name ordering uses Prisma.sql and trusted identifiers;
no user SQL interpolation. Existing validated report route requires
forecast:rm:read; horizon writes still require forecast:rm:adjust and existing
validated bulk limits. No contracts, schema, transactions or auth changed.

Frontend: report transport uses existing authenticated apiFetch and canonical
Zod response parsing. Picker renders names/barcodes as escaped React text.
No browser credential storage, HTML injection, redirects or client secrets
introduced. Empty/loading/error paths block submission; refresh also blocks
selection until the complete scope has loaded. Existing 500-item mutation
limit is surfaced rather than silently truncating a full selection.

Selection review: current table filters determine the full dataset; page,
take and export selection are removed from the bulk query. Search selects all
matching results; clearing it retains selections and restores the full list.
Other bulk actions retain their existing page scope. Explicit Import code or
need sorting remains available; only its default sorting becomes name A-Z.

Build: web production build exited 0; existing old static assets retained for
open sessions. Backup: /tmp/mandalika-web-before-bulk-horizon-search.
Deployment: PM2 restarted mandalika-api and mandalika-web successfully.
HTTP checks: login 200, new build JS asset 200, API /health 200.
Web architecture: 9 tests across 4 files passed. Backend architecture: 21 tests
across 7 files passed on the final rerun. The first process was interrupted;
confirmed it had exited before replacement. Diff whitespace check passed.

## Follow-up: FP Local A-Z

User requested the same default name order for FP Local. Extended the existing
constant group branch to FP_LOCAL; explicit code/need sorting remains intact.
RED: Local returned Zebra/Alpha/Beta instead of Alpha/Beta/Zebra across pages.
GREEN: all eight scope tests passed, 35 assertions, on the isolated test slot.
The regression now covers both supplier sources, pagination and report scope.
Prior architecture/security evidence applies to this constant-only SQL change.
Follow-up API typecheck exited 0. Recommendation JS bundle containing bulk
picker search was independently confirmed served with HTTP 200.
