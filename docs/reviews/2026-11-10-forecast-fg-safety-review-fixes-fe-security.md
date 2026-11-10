# Frontend security evidence — forecast FG safety stock review fixes, track fe

Skill: frontend-security-review
Scope: apps/web (`git diff cf838daa..HEAD` on `bugfix/forecast-fg-safety-review-fixes`): `apps/web/src/features/forecast/use.forecast.ts` (`useForecastTableState`, horizon source) and a comment in `apps/web/src/features/forecast/sales-history-view.ts`.
Tier: Bug, job `bugfix`. Reviewer of this gate: the building session (claude:claude-fable-5-2), 2026-11-10.

Findings:
- None. The hook stops reading `horizon` from the URL: a crafted link (`/forecast?horizon=12`) can no longer change the months a viewer loads when the shared setting is missing. The value is the shared setting or the constant 4.

Remediation: none needed.
Re-review: 2026-11-10 on the same diff after the tests passed: the hook re-read; no other reader of `search.horizon` remains in `use.forecast.ts`.

### Coverage
- Permission layers: not found: the horizon select and its key do not change (FS01).
- Token storage, server-side state, redirects, refresh: n/a.
- XSS and print HTML: n/a: no markup change.
- Client trust and integrity: improved: one less URL-controlled input on Forecast FG.
- Personal data in URLs: n/a. `VITE_` env: n/a. Dependencies: n/a.

Status: PASS
