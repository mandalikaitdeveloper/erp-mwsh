# Frontend security evidence — forecast sales analytics

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/sales-analytics, apps/web/src/app/(application)/forecast/sales-analytics.tsx, apps/web/src/components/layout/sidebar.config.ts (diff 203b64b76..HEAD, tasks T12–T15)
Findings: 4 findings, none high or medium. Nothing fixed in this launch.
1. LOW — `apps/web/src/features/forecast/sales-analytics/components/columns.tsx` (`grandTotal`, footer of `total_quantity`), rule FD09 and `ui.md` "frontend computes no total". The footer cell of the Total Qty column is a browser sum of `summary[].quantity`. It is display only and no request carries it. It still breaks the written rule that the browser computes no total, and `ui.md` itself lists the sum as the footer source.
2. LOW — all five endpoints, rule FS01 (verify after merge). The `be` track is not in this worktree. The three read routes and the two report routes (`/report/csv`, `/report/print`) must call `requirePerm(forecast:read)`, and both report routes must run `rateLimiter` 30 per minute (S15). This worktree checks the service paths and the keys against `api.md` only.
3. LOW — `apps/web/src/features/forecast/sales-analytics/sales-analytics.service.ts` (`checked`), rule FT03 and FA02. The report request schema turns `channel_codes` from a comma string into an array. The service validates the body with the schema and sends the body as built, so the wire carries the string. A drift in the shared schema (for example a body schema that expects an array) fails only on the real API.
4. INFO — `apps/web/src/features/forecast/sales-analytics/components/sales-analytics-print.ts`, rule FS03. The print builds HTML for up to 50,000 FG rows in the browser. Every value passes `escapeHtml` through `renderCanonicalPrintHtml` (tested with a `<script>` value). The backend cap (S18) bounds the size. The shared layout numbers the TOTAL ALL row like a data row.
Remediation: No code change in this launch. Dispositions by the orchestrator:
1. Accepted as is. The footer grand total is display only. `ui.md` Elements names Σ `summary[].quantity` as the source. The orchestrator corrects the `ui.md` sentence in the records task.
2. Accepted. The backend track has `requirePerm` and `rateLimiter`, plus a structure test (`b482b3ebd` on `feature/forecast-sales-analytics-be`). The orchestrator verifies after the merge (O7).
3. Accepted. The report body keeps `channel_codes` as the comma string. The backend schema parses the input string. The integration check runs in O7.
4. Accepted risk, low. The print numbers the TOTAL ALL row (up to 50,000 rows). A fix needs `apps/web/src/lib/utils/print-report.ts`, outside this track. QA records it.
Other: the edit of `apps/web/src/test/layout/sidebar.permissions.test.ts` is outside the ownership list. The orchestrator accepts it as a required caller fix (L055).
Re-review: track checks run on HEAD `2aa1cd2fa` with no code change. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (conventions 0 error, 2 warn outside the diff; arch 4 files, 10 tests passed; tsc clean; logic 346 files, 2775 tests passed). `bun run --cwd apps/web test:ui src/test/forecast/sales-analytics`: exit 0 (2 files, 20 tests passed). `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0, "no hit (6a-6i, 2438 added line(s))". `bun run check:parity`: exit 0 (enum-parity 0 error; module-parity 1 warn, orphan `features/forecast/sales-analytics`, no BE module in this worktree until the merge). No finding is high or medium.
Status: PASS

## Frontend Security Review — forecast sales analytics

Entry points reviewed: 5
- route `/forecast/sales-analytics` → `useSalesAnalyticsTableState` + `useSalesAnalytics` / `useSalesAnalyticsSummary` → `sales-analytics.service.ts` (`list`, `summary`) → `GET /api/app/forecast/sales-analytics` and `/summary`, key `forecast:read` (verify after merge)
- `ChannelFilter` → `useSalesAnalyticsChannels` → `channels` → `GET /api/app/forecast/sales-analytics/channels`, key `forecast:read` (verify after merge)
- "Export hasil filter", "CSV Terpilih" → `useActionSalesAnalyticsReport` → `exportReportCsv` → `POST .../report/csv`, key `forecast:read` (verify after merge)
- "Print hasil filter" → `useActionSalesAnalyticsReport` → `report` → `POST .../report/print`, key `forecast:read` (verify after merge); print in the noopener host tab
- sidebar item "Sales Analytics" (`perm: forecast.read`)

### 🔴 Must fix
None.

### 🟡 Should fix
Findings 1 to 3 above.

### Coverage
- Authorization (FS01): route `beforeLoad` with `requirePermission(forecast.read)`, `<Can perm={forecast.read}>` around the report buttons, and `perm:` on the sidebar item. The route guard has a test (allow, no user loaded, redirect). The backend side is "verify after merge" (finding 2).
- Tokens and session: no token, cookie, or Web Storage access in the new files.
- Transport: every call goes through `apiFetch` / `apiFetchBlob` in `sales-analytics.service.ts`; no `fetch`.
- Injection and XSS: no `dangerouslySetInnerHTML`; the table renders React text; the print builder escapes values, subtitle, and the signature block.
- Integrity: no owner, status, or total goes to the API. SELECTED sends `fg_slug` ids only; the backend checks membership (409). Finding 1 is a display sum.
- Idempotency and races: the screen is read-only. The report hook keeps a single-flight guard (`busy` ref) and disables the buttons while pending. No `idempotency_key` applies.
- HTTP N+1: no call per row or in a loop. The summary key holds the tab, the period, and the channels only, so search, sort, and paging do not refetch the totals (tested).
- Personal data in URLs: search params hold the FG search text, the period, the channel codes, sort, and paging. No personal data (FS11).
- Errors: report failures show `ApiClientError.message` through `errorAtom`; no stack or object dump.
- Uploads and downloads: the CSV is a backend `Blob` with a fixed file name `sales-analytics.csv`; no client CSV helper.
- Dependencies: no package change; `bun audit` not needed.

### ✅ Checked, no issue
- Authorization: guard + `<Can>` + sidebar perm for 1 screen; the key matches `api.md`.
- Tokens: no Web Storage, no server-side store writes.
- Integrity: no authority fields in requests; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`; the print builder escapes values.
