# Frontend security evidence — forecast run horizon display

Skill: frontend-security-review
Scope: apps/web/src/features/forecast, apps/web/src/app/(application)/forecast
Branch: `bugfix/forecast-run-horizon-display`, tasks T6–T8 (`docs/plans/2026-11-17-forecast-run-horizon-display.md`)

Entry points reviewed: 3

- `/forecast` route `validateSearch` and loader → `forecastQueries.list` → `forecast.service.list` → `GET /api/app/forecast` (`forecast:read`, `QueryForecastSchema`: `horizon` 1–12; period range refine at `apps/api/src/modules/application/forecast/forecast.route.ts:31`). Unchanged route; the loader now forwards the URL `horizon`.
- Run dialog → `useActionRunForecast` → `forecast.service.run` → `POST /api/app/forecast/run` (`forecast:run`). Request body unchanged; the dialog only reads the submitted body after completion and writes the URL through `useForecastTableState.applyRunView`.
- Horizon select → `useActionForecastHorizon` → `PUT /api/app/forecast/settings/horizon` (`forecast:horizon-settings`). Request unchanged; `onSuccess` now calls `clearHorizon`.

Findings: none

Checked, no issue:

- Authorization (FS01): no new screen, route, action, or permission key. The Horizon select keeps `canManageHorizon`; the backend `requirePerm` on all three routes is unchanged (no `apps/api` diff on the branch).
- URL tampering (AB7): `horizon` comes from `QueryForecastSchema` (`zQueryNumber`, int 1–12). `?horizon=13`, `0`, or `x` fails `validateSearch`, as for every other param. The API validates the same schema again. A URL horizon changes only the viewer's own read; nothing writes `forecast_settings`.
- Personal data in URLs (FS11): only `horizon`, `start_month`, `start_year`, and `page` are added.
- Tokens and storage (FS02, FA07): no Web Storage, no store write, no token use in the diff.
- Rendering and redirects (FS03, FS04): no `dangerouslySetInnerHTML`, no `window.location`; `navigate` receives only schema-validated numbers from the submitted run body.
- Env (FS05): no `import.meta.env` in the diff.
- Errors (FS06): no new error rendering or `console.*`.
- Integrity (FS09, FS10): no authority field sent. The run POST and horizon PUT bodies are unchanged. The completion report runs once per submission (`jobId` + `submittedAt` ref guard), so a repeated poll cannot loop navigations (`run-dialog.test.tsx` → AC22). After CODE review round 1 (`74b123cb1`), a new run drops the cached status of its job id, so a stale `completed` status cannot move the table (re-checked: no new request, no new data in the URL).
- Uploads, downloads, dependencies: none in the diff; no `package.json` change.

Coverage (owasp.md, frontend reading):

- A01 Broken access control: not found — UI layers unchanged; backend keys unchanged.
- A02 Security misconfiguration: n/a — no config change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptographic failures: n/a — no crypto or token handling.
- A05 Injection: not found — URL values are integers validated by the shared schema; no HTML rendering.
- A06 Insecure design: not found — the URL view is per viewer; the shared value changes only through the existing PUT.
- A07 Authentication failures: n/a — auth flow untouched.
- A08 Integrity failures: not found — no client value is trusted as an authority.
- A09 Logging and alerting: n/a — no new logging; the horizon PUT keeps its activity log.
- A10 Exceptional conditions: not found — a settings failure on the first load still reaches the route error (`forecast-route-loader.test.ts`).
- API1 BOLA, API3 BOPLA, API5 BFLA: not found — no new object or function access.
- API4 Resource consumption: not found — `horizon` max 12, the same bound as before.
- API2, API6–API10: n/a — no auth, business flow, SSRF, inventory, or third-party API change.
- Idempotency: n/a — no new mutation; the run POST is unchanged.
- Race conditions: not found — `applyRunView` and `clearHorizon` merge into the router `prev` search (L163).
- N+1: not found — no API call per row or in a loop; the loader and the table share one list query key (`forecast-route-loader.test.ts`).

Remediation: not needed
Re-review: `bun run check:security -- --base 411a3d81b394b1ab0333fb9ed75cf5ff03202c63 --head HEAD` → `security-quality: PASS (20 changed files, 1 security scope(s))`; after CODE review round 1: `security-quality: PASS (22 changed files, 1 security scope(s))`; after CODE review round 2 (`530dd2df0`, Horizon select sentinel only): `security-quality: PASS (23 changed files, 1 security scope(s))`; branch-finish on the final code: `security-quality: PASS (25 changed files, 1 security scope(s))`. Affected tests green: `test:ui src/test/forecast` 66 files / 625 passed; `test:logic src/test/forecast` 72 files / 628 passed.
Status: PASS
