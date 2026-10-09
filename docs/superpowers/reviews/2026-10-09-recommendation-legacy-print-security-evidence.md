# Recommendation Legacy print restoration

Scope: apps/web/src/features/forecast/rm/planning-report.ts, apps/web/src/features/forecast/rm/components/index.tsx, apps/web/src/features/forecast/components/forecast-print.ts
Skills: systematic-debugging, frontend-ui-design, frontend-type-safety, frontend-security-review, frontend-code-review, verification-before-completion.
Execution: direct implementation on main per existing user instructions; no spec/plan.

Reference: /Users/mandalika/Documents/Mandalika/erp-v0.1.1/app/src/components/pages/recomendation-v2/print-report.tsx, fully inspected.

Restored continuous compact table instead of eight-column sheets, selected visible columns without forced physical stock, name above barcode, Legacy procurement subtitle and PPIC/Head Dept/Director signature roles. Zero recommendation prints CUKUP; positive quantity, forecast horizon/override/shortage flags remain server-projected. Recommendation-specific CSS follows Legacy density, colors, A4 landscape, 10mm/5mm margins and 95% zoom. Existing Master RM and FG renderer paths retain their styles.

Findings: No blocking security/code findings in scoped frontend-security-review and frontend-code-review. Baseline unrelated Forecast Others test expects SAFETY STOCK while current shared label is TOTAL SAFETY STOCK.
Remediation: All material/header values remain escaped by the existing cell renderer. Styles and replacement strings are static; no new HTML injection, external navigation, credentials, permission or API contract changes. No recalculation of business quantities.
Re-review: Final diff inspected; only Recommendation uses the new compact renderer. Existing legacy array-report function remains for its other consumers; actual print action uses server table report renderer.
Status: PASS

Verification:
- Recommendation planning-report + use.planning-report: 18 tests pass.
- Frontend conventions: 0 errors/warnings; architecture: 9 tests pass.
- Fresh frontend typecheck: exit 0.
- git diff --check: exit 0.
- Broader forecast-print run: existing Forecast Others label failure. Reproduced the identical failure with the HEAD version of forecast-print.ts, then restored the working version in finally; no assertion weakened.
- Browser/PDF visual verification not performed. Layout parity is based on inspected Legacy source and HTML regressions; physical printed pagination remains unverified.

## User-requested physical stock column

Follow-up: user explicitly requested Stok Fisik beside Net Stock. Recommendation print options now insert current_stock immediately after net_stock, removing any existing occurrence first to avoid duplicates. Both all-row and selected-row print actions share these options. Existing server report projection supplies physical stock and its Stok Fisik header; no quantity calculation or renderer change. Master RM print columns keep their original list. Scoped security/code re-review found no new issue; fresh frontend typecheck and diff checks pass. Browser print verification remains unavailable.
