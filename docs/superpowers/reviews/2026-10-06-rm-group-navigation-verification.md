# RM group navigation and development migration verification

## Findings and changes

Development list failure reproduced with the reported October 2026 query:
PostgreSQL 42703, `column "hidden_at" does not exist`. Development database
`127.0.0.1/erp_v1` had exactly one pending migration,
`20261006090000_rm_recommendation_planning`, and no failed migration.

Validated custom-format backup retained at
`/private/tmp/rm-dev-before-planning-20261006.dump`. Applied existing additive
migration with `bunx prisma migrate deploy`. Counts before/after: 57 RM, 24 FG,
0 RM Work Orders. No reset or reseed. Original service query subsequently
returned 25 rows with total 57.

Read-only authenticated HTTP checks against `http://localhost:3000/api/app/forecast/rm`
used the reported query plus `po_months=3`. All returned HTTP 200:
All total 57, FFO 3, FP Import 40, FP Local 14. Ephemeral token from an
existing active development system account was neither printed nor stored.
This proves API behavior, not browser rendering. Optional same-origin probe
on port 3001 returned HTML 404; it is not counted as successful proxy proof.

Frontend uses four visible group tabs and four permission-gated sidebar
entries. Navigation keeps validated RM query values, resets page to 1, clears
group for Semua RM, and marks only selected group active. No new permission,
API endpoint, formula, backend source change, or environment variable.

## Verification

- Web check: conventions, architecture (9 tests), TypeScript pass.
- Scoped logic: navigation, sidebar permissions and active paths, 42 tests pass.
- Scoped UI: planning tabs, sidebar navigation and RM page, 15 tests pass.
- Web production build passes; log `/private/tmp/rm-group-web-build.log`.
- Prior full API/shared/web results remain recorded in
  `2026-10-06-rm-recommendation-fix-verification.md`; unchanged scopes reused.
- Browser verification excluded by user. Remote CI not run.

## Review

Navigation parses shared schemas; no additional wire contract. Sidebar children
retain `forecast:rm:read` permission, while mutation gates are unchanged. Queries
carry no credentials. No SQL, formula, lifecycle, or supplier classification
changes. Regression tests cover exclusive active state, preserving period,
clearing group, and discarding unrelated route filters.
