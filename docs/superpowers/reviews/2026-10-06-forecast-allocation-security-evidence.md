# Forecast allocation and mode sidebar security evidence

Scope: apps/api and apps/web
Skills: backend-security-review, frontend-security-review, backend-code-review
Findings: No security issue in the scoped production diff. Backend changes are
typed pure allocation helpers; they introduce no route, permission, SQL, I/O,
credential, transaction or persistence change. Existing finalized-period guards
are retained. Sidebar changes only the parent label after existing permission
filtering and uses the existing FG mode setting. Master visibility and group
permissions are unchanged; there is no new HTML injection surface.
Remediation: Consume opening FG stock once, derive consistent first-month need
and stock coverage, and reuse that helper for BOM. Update regression expectations
and test the real FG/recipe/material/recommendation chain. Show the sidebar label
`Rekomendasi` only while FG mode is active.
Re-review: Reviewed final helper call sites and diff. 856 Forecast tests passed,
including routes, permissions, finalized periods and independent RM behavior.
Prior unchanged sidebar verification passed 42 tests, web check and build.
Status: PASS

## Code Review Summary

No remaining issues found in the scoped correction. SOP checks R001/R009 pass;
no new mutation/controller/schema makes R002–R007 behavior change. BOM rounding
remains outside the shared allocation helper. Stored PERCENTAGE Safety snapshots
are intentionally not rewritten; unlocked periods require rerun to refresh old
values. This is documented separately from the corrected arithmetic.
