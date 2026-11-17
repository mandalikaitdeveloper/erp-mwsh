# QA: Forecast FG run horizon on the table

Date: 2026-11-17 · Branch: `bugfix/forecast-run-horizon-display` · Plan: [2026-11-17-forecast-run-horizon-display](../plans/2026-11-17-forecast-run-horizon-display.md)
Modules: [forecast / fg-safety-stock](../modules/forecast/fg-safety-stock/README.md)
Head commit: `abf63d914` (code); this report adds docs only · Team mode: solo · QA holder: kujangga (agent claude:opus-5.5)
Result: PASS · Sign-off: kujangga (agent), user black box 2026-11-17

## Environment

- API: `http://localhost:3100` (worktree, `CORS_ORIGINS=http://localhost:3003` for this run) + BullMQ worker · Web: `http://localhost:3003` (Vite dev) · Database: development database `erp_mandalika_20261027` (never production)
- Redis: the local container `erp-flamboyan-local-redis` (`127.0.0.1:56390`), started for the run and stopped after it
- Accounts per role: one development account signed in by the user in the browser pane, with `forecast:read`, `forecast:run`, and `forecast:horizon-settings` (the Horizon select was enabled). No password was entered by the agent
- Tools: Claude desktop browser pane (Chromium), page JavaScript reads, network log
- Shared horizon during the run: 4 (`fg_horizon_months`); FG Forecast active, method PERCENTAGE
- Data written by the run: one global run, start Des 2026, horizon 3 → 112 FG processed, 46 skipped, 336 draft records (user approved a global run on the development database, 2026-11-17)

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC16 | main | Open `/forecast` | Shared horizon (4) shows; the URL has no `horizon` | URL `…&start_month=11&start_year=2026` (no `horizon`); select "4 Bulan"; months Nov 2026–Feb 2027 | PASS | page read and URL, 2026-11-17 |
| BB2 | AC16, AB7 | main | Open `/forecast?horizon=3` | 3 months for this viewer; no horizon PUT | Select "3 Bulan"; months Nov 2026–Jan 2027; one `GET /api/app/forecast?…horizon=3…`; no `PUT …/settings/horizon` | PASS | network log |
| BB3 | AB7 | negative | Open `/forecast?horizon=13` | Route search validation rejects it | Route error "Gagal Memuat Halaman" (HTTP 500 on the dev SSR document) with the Zod `too_big` message | PASS | screenshot (not committed); see Q1 |
| BB4 | AC20 | main | With `?horizon=3`, open Run Forecast | Horizon field = 3 | Dialog: Bulan Mulai Nov, Tahun 2026, Horizon "3 Bulan" | PASS | dialog text read |
| BB5 | AC20 | boundary | Without a URL horizon (shared 4), open Run Forecast | Horizon field = 4, not 12 | Horizon "4 Bulan" | PASS | screenshot (not committed) |
| BB6 | AC18 | main | From `/forecast` (shared 4, Nov 2026), run a global forecast: Des 2026, 3 Bulan | After completion the URL has `horizon=3&start_month=12&start_year=2026&page=1`; the table shows Des 2026–Feb 2027; no horizon PUT; the shared value stays 4 | URL `…page=1…start_month=12&start_year=2026&horizon=3`; select "3 Bulan"; months Des 2026–Feb 2027; network: `POST /forecast/run` 202, `GET /forecast/run/forecast-run-global` ×2, list `GET …horizon=3&start_month=12…`; no PUT | PASS | network log |
| BB7 | AC18 (BR21 skip details) | main | Same run as BB6; the result lists skipped FG | The URL changes while the dialog with skip details is still open | URL changed before "Tutup" was clicked (46 FG skipped, dialog open) | PASS | dialog text + URL read in one step |
| BB8 | AC16 (BR23 menu) | main | From `?horizon=3`, click the sidebar link Forecast (`href="/forecast"`) | Back to the shared horizon; no `horizon` in the URL | URL without `horizon`; select "4 Bulan"; months Nov 2026–Feb 2027 | PASS | page read |
| BB9 | AC19 | negative | Per-FG run, failed run | The table keeps its horizon and start period | Not run in the browser (a per-FG run writes data; out of the approved scope). Covered by `run-dialog.test.tsx` → "a per-FG run and a failed global run do not change the table" | PASS (component test) | test name |
| BB10 | AC21 | main | Holder picks a Horizon with a URL horizon set | One PUT; the URL loses `horizon` after success | Not run in the browser (a PUT changes the shared value for every user). Covered by `forecast-list.test.tsx` → "a saved Horizon pick removes the URL horizon…", "a holder can re-pick a URL horizon equal to the shared one…" | PASS (component test) | test names |
| BB11 | AC21 | permission | Without `forecast:horizon-settings` | Select disabled, shows the table horizon | Not run in the browser (one account only). Covered by `forecast-list.test.tsx` → "the shared horizon goes to the table state; the select is locked…" | PASS (component test) | test name |
| BB12 | AC22 | edge | Polling fails, the dialog closes, then the job completes | URL changes once; a second completed poll changes nothing | Not reproducible on demand in the browser. Covered by `run-dialog.test.tsx` → "a closed dialog whose polling recovers reports once…" | PASS (component test) | test name |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR18 | `apps/web/src/features/forecast/use.forecast.ts:81` | URL horizon set / absent / shared missing | `use.forecast.test.tsx` → "uses the URL horizon of this viewer over the shared horizon"; "keeps a URL horizon equal to the old shared value…" | PASS | |
| WB2 | BR18 | `apps/web/src/features/forecast/forecast.queries.ts` (`normalizeForecastQuery`) | no default horizon written | `forecast.queries.test.ts` → "applies defaults from a fixed date…"; `forecast-route-loader.test.ts` → "validateSearch keeps no default horizon…" | PASS | |
| WB3 | BR18 | `apps/web/src/app/(application)/forecast/index.tsx:16` | URL horizon / shared horizon; settings failure | `forecast-route-loader.test.ts` (3 loader tests) | PASS | Loader and table share one query key (BB2: one list GET) |
| WB4 | BR21 | `apps/web/src/features/forecast/use.forecast.ts:107` (`applyRunView`) | merge into router `prev`, page 1 | `use.forecast.test.tsx` → "applyRunView writes the run horizon and start period…" | PASS | L163 |
| WB5 | BR21 | `apps/web/src/features/forecast/components/run-dialog.tsx:99-103` | completed / not; same run key; per-FG body | `run-dialog.test.tsx` → "a completed global run reports…", "…with skip details…", "a per-FG run and a failed global run…", "a second global run under the same job id…", "a closed dialog whose polling recovers…" | PASS | Key = job id + `submittedAt` (CODE r1 F1) |
| WB6 | BR21 | `apps/web/src/features/forecast/use.forecast.ts:196` | cached terminal status dropped on a new run | `use.forecast.test.tsx` → "a new run drops the cached status of its job id…"; `run-dialog.test.tsx` → "a cached completed status of an earlier global run…" | PASS | CODE r1 F2 |
| WB7 | BR22 | `apps/web/src/features/forecast/components/run-dialog.tsx:73` | `horizon` prop set / absent | `run-dialog.test.tsx` → "fills Horizon with the horizon the table shows"; "submits and calls forecastService.run" (12 without the prop) | PASS | |
| WB8 | BR23 | `apps/web/src/features/forecast/components/index.tsx:258-260` | sentinel with a URL horizon; `clearHorizon` only on success | `forecast-list.test.tsx` → "a saved Horizon pick removes the URL horizon…", "a holder can save the URL horizon itself…", "a holder can re-pick a URL horizon equal to the shared one…", "without a URL horizon, re-picking the shared value sends nothing" | PASS | CODE r1/r2 F3 |
| WB9 | BR23 | `apps/web/src/features/forecast/use.forecast.ts:113` (`clearHorizon`) | removes `horizon`, page 1, keeps the rest | `use.forecast.test.tsx` → "clearHorizon removes only the URL horizon and resets the page" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| fe | `docs/reviews/2026-11-17-forecast-run-horizon-display-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6.1-sol` (high), round 1 REVISE (3 medium) → round 2 REVISE
(F3 incomplete) → round 3 scope-limited APPROVED; records
`docs/reviews/2026-11-17-forecast-run-horizon-display-code-r1.md`, `-code-r2.md`, `-code-r3.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB3 | An invalid URL value shows the raw Zod issue JSON in "Gagal Memuat Halaman". Pre-existing: the schema and `validateSearch` are unchanged on this branch | FE | accepted, out of scope (existing route error behavior) |
| Q2 | low | BB8 | The sidebar link "Resep (BOM)" carries the URL `horizon` of Forecast FG (`navigation-target.ts:15`, `recipeForecastHandoff`, since 2026-10-06). Before this branch it always carried the normalized 4; now it carries the shown horizon, or none (Resep then defaults to 4) | FE | accepted, no regression |
| Q3 | low | BB6 | After a run, the invalidation refetches every cached Forecast FG list variant (for example `horizon=4&start_month=11` and `horizon=3&start_month=11`), not only the shown one. Pre-existing `invalidateQueries({ type: "all" })` in `use.forecast.ts` | FE | accepted, out of scope |
| Q4 | low | environment | `main` now requires `OIDC_SIGNING_KEYS`; the main checkout's `apps/api/.env` has none, and the development database misses migration `20261116043337_sso_provider`. QA used a throwaway key in the worktree `.env` only | ARC | open, outside this branch |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: kujangga (agent claude:opus-5.5), 2026-11-17. Black box sign-off (solo mode): user, 2026-11-17 ("Sign-off, lanjut finish").
