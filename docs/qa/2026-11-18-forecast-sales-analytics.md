# QA: forecast sales analytics

Date: 2026-11-18 · Branch: `feature/forecast-sales-analytics` · Plan: [2026-11-16-forecast-sales-analytics](../plans/2026-11-16-forecast-sales-analytics.md)
Modules: [forecast/sales-analytics](../modules/forecast/sales-analytics/README.md)
Head commit: `0bcf16363` (Q1 fix; CODE branch r6 APPROVED) · Team mode: solo · QA holder: Mikael Aditya N (agent: claude-opus-5-5)
Result: PASS · Sign-off: Mikael Aditya N (user), 2026-11-18

## Environment

- API: `http://localhost:3000` (`bun src/server.ts`, `NODE_ENV` of the worktree `.env`, rate limiter on) · Web: `http://localhost:3001` (`vite dev`) · Database: `flamboyan_sales_analytics_contract` (worktree dev database; never the developer or production database)
- Data: `bun run seed` (24 FG, 1,034 FG issuance rows 2026-03..2026-09, 8 channels) plus QA fixtures with the prefix `QA-SA-`: A (ACTIVE; Sep ONLINE 300 + OFFLINE 100, Oct 380), B (DISCONTINUE; Oct ONLINE 100 + inactive channel `QA_OFF` 5), C (PENDING), D (ACTIVE, `is_others`), E (deleted), H (category `hampers-qa`, `is_others`), K (`hampers-qa`), L (ACTIVE; Aug 200, Sep 200). Fixture SQL in `/tmp/forecast-sales-analytics/qa/` (scratch, not committed).
- Accounts per role: developer (system position, `forecast:read`); staff-purchasing (no `forecast:read`). No password or token in this report.
- Tools: `curl`-style requests through Python `urllib` (`/tmp/forecast-sales-analytics/qa/bb.py`); Playwright Chromium headless 1440×1000 (`/tmp/forecast-sales-analytics/qa/visual.py`). Today in the cases: 2026-11-18, latest closed period 2026-10.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | `GET /` period 2026-09, search `QA-SA-A` | A Sep 400 (ONLINE 300 + OFFLINE 100) | 200, Sep 400 | PASS | response excerpt |
| BB2 | AC2 | main | `GET /` tab all, Sep–Oct, search `QA SA` | A, B, K, L; not C (PENDING), D (others), E (deleted) | 200, codes A, B, K, L | PASS | response excerpt; screenshot `sa-all.png` |
| BB3 | AC3 | main | `GET /?tab=hampers`, same filter | H and K only | 200, H, K | PASS | response excerpt; screenshot `sa-hampers.png` |
| BB4 | AC4 | boundary | `GET /` without a period | 7 months 2026-04..2026-10 | 2026-04..2026-10 (7) | PASS | `periods` |
| BB5 | AC5 | negative | period 2026-10..2026-11 | 422 | 422 `VALIDATION_ERROR` | PASS | status |
| BB6 | AC6 | boundary | 2024-01..2026-01, then 2024-02..2026-01 | 422, then 200 | 422, 200 | PASS | status |
| BB7 | AC7 | main | `channel_codes=OFFLINE`, Sep, list and summary | A 100; summary = SQL Σ OFFLINE in scope | A 100; summary 22,133 = SQL 22,133 | PASS | response + SQL |
| BB8 | AC8 | negative | `channel_codes=NOPE` | 422 | 422 `VALIDATION_ERROR` | PASS | status |
| BB9 | AC9 | main | A, Sep–Oct | Sep MoM null, UP; Oct −5.0, DOWN | null/UP; −5/DOWN | PASS | response; screen shows "MoM — (basis 0)" and "↓ −5,0%" |
| BB10 | AC10 | boundary | L (Aug 200, Sep 200), period Sep | 0.0, STABLE; Aug feeds the first MoM | 0/STABLE | PASS | response; screen "— 0,0%" |
| BB11 | AC11 | main | summary twice; summary with `search` | equal; `search` is not a summary field | equal; summary+search 422 | PASS | response |
| BB12 | AC12 | main | A total Sep–Oct | 780 (Aug excluded) | 780 | PASS | response; screen Total Qty 780 |
| BB13 | AC13 | main | default sort; `sort_by=fg_name&sort_order=asc` | total desc first; name asc | A, L, B, K; A, B, K, L | PASS | response |
| BB14 | AC14 | negative | `sort_by=price` | 422 | 422 | PASS | status |
| BB15 | AC15 | boundary | `take=5&page=2` of 28 FG | 5 rows; total stable | total 28, 5 rows | PASS | response; screen footer from the summary (37,117 = 36,612 + 505) |
| BB16 | AC16 | main | `POST /report/csv` ALL, hampers, ONLINE, Sep–Oct | H, K rows; last line TOTAL ALL HAMPERS; one activity log row | header Kode FG…Total; rows H, K; last `TOTAL ALL HAMPERS,,,,,0,,50,,50`; `logging_activities` +1 ("Report Sales Analytics: csv, tab=hampers, scope=ALL, columns=default") | PASS | CSV excerpt + SQL. First run read a wrong table name in the harness (`activity_logs`); rerun with `logging_activities` |
| BB17 | AB4 | negative | `POST /report/csv` SELECTED `["qa-sa-e"]` (deleted) | 409 | 409 | PASS | status |
| BB18 | AC17 | permission | 5 endpoints with the staff-purchasing token; then without a token | 403 ×5; 401 ×5 | 403 ×5; 401 ×5 | PASS | statuses |
| BB19 | BR6 | boundary | B Oct without a channel filter | 105 (inactive `QA_OFF` counts) | 105 | PASS | response |
| BB20 | AC18 | abuse | 31 reports in one minute with one account (two sent before the loop) | 429 `RATE_LIMIT_EXCEEDED` after 30 | first 429 at the 29th loop call (31st of the minute) | PASS | statuses 200 ×28, then 429 |
| BB21 | ui.md | visual | `/forecast/sales-analytics`, tab Semua FG | floorplan: title, tabs, filter row, cards, toolbar (count, Kolom, Ekspor), table, footer, pagination | as expected; C, D not shown | PASS | `/tmp/forecast-sales-analytics/qa/sa-all.png` |
| BB22 | ui.md | visual | click "Hampers" | URL `tab=hampers`; H, K only; Hampers labels on cards and footer | as expected; after the Q1 fix (`0bcf16363`): "TOTAL ALL MoM Hampers" and "TOTAL ALL HAMPERS", no FG label; the all tab keeps the FG labels | PASS | `/tmp/forecast-sales-analytics/qa/sa-hampers.png`, rerun `/tmp/forecast-sales-analytics/qa/sa-hampers-q1.png` |
| BB23 | ui.md | state | search `ZZZNOTHING` | "Tidak ada FG yang cocok", description, "Reset filter" | as expected; cards stay | PASS | `/tmp/forecast-sales-analytics/qa/sa-empty.png` |
| BB24 | AC17 | permission | open `/forecast/sales-analytics` without a session | redirect to login with `next` | `/login?next=%2Fforecast%2Fsales-analytics…` | PASS | `/tmp/forecast-sales-analytics/qa/sa-nosession.png` |
| BB25 | AC17 | permission | log in as staff-purchasing (no `forecast:read`), open the route | no data; access refused; no sidebar item | redirect to `/` with "Tidak punya akses"; no table; sidebar item absent | PASS | `/tmp/forecast-sales-analytics/qa/sa-forbidden.png` |
| BB26 | ui.md | state | throttle the network (CDP latency 4 s), switch to Hampers | loading skeleton | full-page route skeleton (title, tabs, and filters hidden while loading) | PASS (see Q4) | `/tmp/forecast-sales-analytics/qa/sa-loading.png` |
| BB27 | ui.md | state | list and summary answer 500; then click both "Muat ulang" | "Data Sales Analytics gagal dimuat. Silakan muat ulang." for cards and table, each with retry; data back after retry | two error alerts with "Muat ulang"; rows back after retry | PASS | `/tmp/forecast-sales-analytics/qa/sa-error.png` |
| BB28 | ui.md | state | Hampers tab, no filter, list answers zero items | "Belum ada FG di kategori ini", no reset action | as expected; no "Reset filter" button | PASS | `/tmp/forecast-sales-analytics/qa/sa-empty-tab.png` |
| BB29 | AC16 | main | `POST /report/print` ALL, tab all, Sep–Oct, search `QA SA` | 200; FG rows; periods; `total_row` with BR8 totals | 200; title "Sales Analytics Semua FG"; rows A, L, B, K (`total` 4); periods 2026-09, 2026-10; `total_row` TOTAL ALL FG, 37,117 (whole tab scope) | PASS | response excerpt |

Browser console: one 401 on the first token refresh before login (expected session probe); no other error.

## White box

`S` = `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.service.ts`; `T` = `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `S:122` (`issuanceRangeSql`), `S:211-240` (`readFgRows`) | Σ qty per FG and month over the channels in scope | `T` → "AC1: a month sums every channel" | PASS | |
| WB2 | BR2 | `S:104-116` (`scopeSql`, tab all) | `is_others = false`, `status <> 'PENDING'`, `deleted_at IS NULL` | `T` → "AC2: all-tab holds ACTIVE and DISCONTINUE FG…" | PASS | |
| WB3 | BR3 | `S:105` (`tabSql`, hampers) | slug `hampers-%`, `is_others` ignored | `T` → "AC3: hampers-tab holds hampers categories…" | PASS | |
| WB4 | BR4 | `S:69-70` (`resolveWindow`) | no period → 7 months to `latestClosedPeriod` | `T` → "AC4: without a period the window is 7 months…" | PASS | |
| WB5 | BR5 | `S:65-88`; contract refinements | end after the latest closed period → 422; > 24 months → 422 | `T` → "AC5…", "AC6…"; `sales-analytics.routes.test.ts` | PASS | |
| WB6 | BR6 | `S:90-98` (`resolveChannelIds`), `S:122` | no filter → every channel incl. inactive; unknown code → 422 | `T` → "AC7…", "without a channel filter an inactive channel still counts", "AC8…", "channel_codes with two of three channels…" | PASS | |
| WB7 | BR7 | `S:143` (`percentage`), `S:154` | previous 0 → null; one decimal; trend by sign | `T` → "AC9…", "AC10…", "percentage keeps one decimal…" | PASS | |
| WB8 | BR8 | `S:255-275` (summary query), `S:325` | search, sort, page not inputs; tab, period, channels are | `T` → "AC11…", "totals follow the tab scope", "a previous month of 0 gives a null percentage" | PASS | |
| WB9 | BR9 | `S:192` | total = Σ window months; month before excluded | `T` → "AC12: the total column sums the window months only" | PASS | |
| WB10 | BR10 | `S:229` (`ROW_NUMBER() OVER (ORDER BY …)`) | whitelist sort, tie-break name, code | `T` → "AC13…", "equal totals fall back to name, then code"; routes AC14 | PASS | |
| WB11 | BR11 | `S:291-298` (`GetPagination`, `skip >= count`) | paged; empty page past the data with the real total | `T` → "AC15…", "a page far past the data…", "the largest page the contract accepts…" | PASS | |
| WB12 | BR12 | `sales-analytics.report.service.ts:97-110`, `:136`; controller `:31-41`; route `:15-20` | count cap 400; SELECTED membership 409; TOTAL ALL last; log per report; limiter | `sales-analytics.report.test.ts` → "more than 50,000 FG rows is 400 before any row is read", "AB4: SELECTED with a deleted, PENDING, out-of-tab, or unknown slug is 409", "BOM, CRLF, labels, FG rows, and TOTAL ALL as the last line (empty cell for a null MoM)", "default columns: fixed keys, then qty and MoM per period, then total; total_row follows the BR8 totals"; `sales-analytics.route-guard.test.ts` → "limitReports is a rateLimiter", "limitReports allows 30 requests per 60 seconds" | PASS | 429 only in BB20 (limiter off under test); activity log row in BB16 |
| WB13 | BR13 | `sales-analytics.route.ts:19-23` | `requirePerm("forecast:read")` first on all five routes | `sales-analytics.routes.test.ts` → "list, summary, and channels return 401 without a token", "list, summary, and channels return 403 without forecast:read"; `sales-analytics.report.test.ts` → "both report routes return 401 without a token" and its 403 case | PASS | |
| WB14 | web BR7/BR8 display | `apps/web/src/features/forecast/sales-analytics/components/columns.tsx`, `total-cards.tsx` | "—" for null MoM; footer and cards from the summary | `components/sales-analytics-columns.test.tsx` → "shows a dash with the basis-0 hint for a null MoM (AC9)", "fills the footer from the summary, not from the page rows (AC15)"; `components/sales-analytics-page.test.tsx` → "shows a total card per month from the summary, below the filter row (AC11)", "shows a load error for the totals and keeps the rows visible" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md` | 0 | PASS |

`check:security` on `17a9fd2fc`: PASS (72 changed files, 2 security scopes).
CODE review (another model family): `agy:gemini-4-hydrogen-high`; be r2 APPROVED, fe r2 APPROVED, branch r2 APPROVED — records `docs/reviews/2026-11-18-forecast-sales-analytics-code-{be,fe,branch}-r2.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB22 | On the Hampers tab the screen keeps the labels "TOTAL ALL MOM FG" (cards) and "TOTAL ALL FG" (footer); the CSV of the same tab writes "TOTAL ALL HAMPERS" (`sales-analytics.report.service.ts:32`), and the legacy page used Hampers labels | FE | fixed in `0bcf16363` (user decision at the end stop 2026-11-18); CODE branch r6 APPROVED; BB22 rerun PASS |
| Q2 | low | BB29 | Print numbers the TOTAL ALL row like a data row (frontend security finding 4) | FE | accepted risk (module README → Accepted risks) |
| Q4 | low | BB26 | A tab change shows the full-page route skeleton: the title, the tabs, and the filter row disappear while the list loads; `ui.md` → States names a table and card skeleton | FE | accepted by the user 2026-11-18; follow-up on a separate branch |
| Q3 | low | O7 baseline | Full API suite: 7 timeouts in 3 files outside this module under full-suite load; the three files alone pass (16/0). Final reruns alone on `0bcf16363`: API 6160 pass / 7 fail / 3 errors (`discontinue/material-report.service.test.ts` over 180 s, then the AC7 paired-stock cascade); test:ui 1927 pass / 1 fail (`forecast/rm/components/recommendation-bulk.flow.test.tsx`); both files belong to main | – | open — pre-existing slow tests outside this module; follow-up `bugfix/` branch |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (agent claude-opus-5-5), 2026-11-18. Black box sign-off (solo mode): Mikael Aditya N (user), 2026-11-18.
