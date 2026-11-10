# Frontend security evidence — forecast FG safety stock, track fe

Skill: frontend-security-review
Scope: apps/web (working tree on `feature/forecast-fg-safety-stock`, base `362d4246`): `features/forecast/sales-history-view.ts`, `use.sales-history-view.ts`, `components/forecast-sales-history.tsx`, `components/columns.tsx`, `components/forecast-month-cell.tsx`, `components/forecast-periods-header.tsx`, `components/forecast-print.ts`, `components/index.tsx`, `others/components/`, `settings/components/` (operational section, global panel, history diff), `recipe/` (BOM columns, material details, allocations, summary, `bom-safety-text.ts`, `use.recipe-report.ts`), `rm/components/` (columns, recommendation columns, planning columns).
Tier: Full by scope; built inline by one session without a plan on the user's instruction (2026-11-10, urgent). Reviewer of this gate: the building session (claude:claude-fable-5-2), 2026-11-10. The whole-branch CODE review by another model family is still owed before the merge.

Findings:
1. **Low** (FS02, FT03) — `features/forecast/sales-history-view.ts`. The Sales History display filter is stored in `localStorage` under `forecast.sales-history.view.v1`. A script or a user can store any text there. [Certain]
   - Disposition: accepted by design (user request R1). The value is a display preference, not auth data. It is parsed with a Zod union of 3, 6, and 12; any other value, markup included, reads as 3 (logic test "falls back to 3 for the invalid stored value"). It is rendered as a number and never sent to the API.

Remediation: no high or medium finding. Finding 1 accepted as written above.
Re-review: 2026-11-10, same working tree, after the test updates: the changed files re-read. `bunx vitest run --config vitest.logic.config.ts src/test/forecast` 514 pass; `--config vitest.ui.config.ts src/test/forecast` 528 pass.

Follow-up on `feature/forecast-fg-safety-followup` (2026-11-10): `b38ab54e` changes only layout classes and option labels of the Sales History header; `e293feb4` replaces the Recipe BOM caption with a short static label. No new input, storage, or request. No new finding.

Follow-up 2 on `feature/forecast-fg-safety-followup` (2026-11-10), shared Forecast FG horizon. Scope: `features/forecast/components/index.tsx` (horizon select), `use.forecast.ts`, `settings/settings.service.ts`, `settings/use.settings.ts` (`useActionForecastHorizon`), `app/(application)/forecast/index.tsx` (loader), `features/rbac/permission/permission-scopes.ts`. The select is disabled without `forecast:horizon-settings` and never calls the mutation then (UI test); the backend key is the boundary (FS01; route test 403). The horizon is no longer a URL value of the viewer: `?horizon=9` shows the shared 4 (browser check). No token, storage, redirect, or HTML change. No new finding.

Follow-up 3 (2026-11-10), RM Sales History months: `rm/components/index.tsx`, `columns.tsx`, and `recommendation-columns.tsx` read the same validated display preference and slice the months the API sent. No write to storage from the RM screens. No new finding.

Follow-up 4 on `bugfix/forecast-horizon-stale-settings` (2026-11-10), review finding F1 of PR #233: `settingsQueries.global()` gets `staleTime: 0` (`settings/settings.queries.ts`), so a page load re-reads the shared settings. One more GET of `/forecast/settings` per mount, behind the same permission; no new input, storage, or route. No new finding.

Follow-up 5 on `bugfix/forecast-report-sales-history-filter` (2026-11-10): the report and CSV requests of Forecast FG, Others, and RM carry `sales_history_view` from the validated display preference (3, 6, or 12). The server validates it again. No storage write, no new route. No new finding.

### Coverage
- Permission layers: not found: no new route, action, or menu. The new settings select is disabled without `forecast:settings` (`canWrite`), like its neighbors; the backend `requirePerm` stays the boundary (FS01).
- Token storage: not found: no token, session, or user data goes to Web Storage; only the display filter (finding 1).
- Server-side state: not found: the preference is read in a `useState` initializer inside the `ssr: false` shell; no module-scope user state (FA07).
- XSS and print HTML: not found: no `dangerouslySetInnerHTML`. New help texts are static strings with numbers from the settings. The print cells added in `forecast-print.ts` go through the existing `forecastNumber` formatter and the existing escape path.
- Redirects, refresh, 401/429: n/a: no auth flow changed.
- `VITE_` env: n/a: no env change.
- Client trust and integrity: not found: Safety Stock Toko, Gudang, the M1 addition, Need Produce, and the RM Safety Stock come from the API; the frontend adds nothing to a quantity (FD09). MoM is a display ratio of two API values.
- Idempotency keys: n/a: no new mutation. The settings form keeps its existing save path.
- Personal data in URLs: not found: the filter is not a search param.
- Native controls and tooltips: not found: the filter uses the shadcn `Select`; no `title` tooltip was added (DS-N02).
- Dependencies: n/a: `bun audit` not needed, no dependency change.

Status: PASS
