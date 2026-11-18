# Frontend security evidence — forecast sales analytics

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/sales-analytics, apps/web/src/app/(application)/forecast/sales-analytics.tsx, apps/web/src/components/layout/sidebar.config.ts (diff 203b64b76..HEAD, tasks T12–T15)
Findings: 4 findings (3 LOW, 1 INFO), none high or medium. Nothing fixed in this launch.
1. LOW — `apps/web/src/features/forecast/sales-analytics/components/columns.tsx` (`grandTotal`, footer of `total_quantity`), rule FD09 and `ui.md` "frontend computes no total". The footer cell of the Total Qty column is a browser sum of `summary[].quantity`. It is display only and no request carries it. It still breaks the written rule that the browser computes no total, and `ui.md` itself lists the sum as the footer source.
2. LOW — all five endpoints, rule FS01 (verify after merge). The `be` track is not in this worktree. The three read routes and the two report routes (`/report/csv`, `/report/print`) must call `requirePerm(forecast:read)`, and both report routes must run `rateLimiter` 30 per minute (S15). This worktree checks the service paths and the keys against `api.md` only.
3. LOW — `apps/web/src/features/forecast/sales-analytics/sales-analytics.service.ts` (`checked`), rule FT03 and FA02. The report request schema turns `channel_codes` from a comma string into an array. The service validates the body with the schema and sends the body as built, so the wire carries the string. A drift in the shared schema (for example a body schema that expects an array) fails only on the real API.
4. INFO — `apps/web/src/features/forecast/sales-analytics/sales-analytics-print.ts` (moved from `components/` after review r1), rule FS03. The print builds HTML for up to 50,000 FG rows in the browser. Every value passes `escapeHtml` through `renderCanonicalPrintHtml` (tested with a `<script>` value). The backend cap (S18) bounds the size. The shared layout numbers the TOTAL ALL row like a data row.
Remediation: No code change in this launch. Dispositions by the orchestrator:
1. Accepted as is. The footer grand total is display only. `ui.md` Elements names Σ `summary[].quantity` as the source. The orchestrator corrects the `ui.md` sentence in the records task.
2. Accepted. The backend track has `requirePerm` and `rateLimiter`, plus a structure test (`b482b3ebd` on `feature/forecast-sales-analytics-be`). The orchestrator verifies after the merge (O7).
3. Accepted. The report body keeps `channel_codes` as the comma string. The backend schema parses the input string. The integration check runs in O7.
4. Accepted, INFO. The print numbers the TOTAL ALL row (up to 50,000 rows). A fix needs `apps/web/src/lib/utils/print-report.ts`, outside this track. QA records it.
Other: the edit of `apps/web/src/test/layout/sidebar.permissions.test.ts` is outside the ownership list. The orchestrator accepts it as a required caller fix (L055).
Re-review: after CODE review r1 the web track changed (commits `747eb3c28` and `5786c2499`, no contract change, SHA `203b64b76`). The security-relevant changes: the print renderer moved to the feature root (same escaping, same test); the channel filter shows an error state; the Baris Terpilih group now holds the "CSV Terpilih" action behind `<Can perm={forecast.read}>` (tested without the permission); the reset clears the typed search. No new request field, token access, or HTML sink. Track checks run on the code of `5786c2499`: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (conventions 0 error, 2 warn outside the diff; arch 4 files, 10 tests passed; tsc clean; logic 346 files, 2779 tests passed). `bun run --cwd apps/web test:ui src/test/forecast/sales-analytics`: exit 0 (2 files, 22 tests passed). `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0, "no hit (6a-6i, 2565 added line(s))". `bun run check:parity`: exit 0 (enum-parity 0 error; module-parity 1 warn, orphan `features/forecast/sales-analytics`, no BE module in this worktree until the merge). No finding is high or medium.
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
None. Findings 1 to 3 are LOW and finding 4 is INFO. All four are accepted (see Remediation) and none blocks the merge.

### Coverage (owasp.md)
- Idempotency: n/a: the screen and both report POSTs are read-only; no stock, money, or document write and no `idempotency_key` in the contract (FS10). The report hook keeps a single-flight guard (`busy` ref) and disables the buttons while pending.
- Race conditions: n/a: the browser owns no write invariant here; the backend reports only read data. Concurrent report clicks hit the single-flight guard.
- N+1: not found: checked `sales-analytics.service.ts`, `sales-analytics.queries.ts`, and `components/index.tsx`. The page makes three top-level queries (list, summary, channels) and no call per row. The summary key holds the tab, the period, and the channels only. The service tests assert the exact `apiFetch` calls (FD06, FQ07).
- A01 Access control / API1 / API5 / API7: not found: route `beforeLoad` with `requirePermission(forecast.read)`, `<Can perm={forecast.read}>` around the report buttons, and `perm:` on the sidebar item; the route guard and sidebar tests exist. No fetch of a user-supplied URL and no `next` redirect. The backend `requirePerm` is "verify after merge" (finding 2). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a: the change adds no CORS, header, body-limit, or server config. Known gap outside this change: `apps/web` sets no CSP (FS08).
- A03 Supply chain: n/a: no `package.json` or lockfile change; `bun audit` not needed.
- A04 Cryptography: not found: checked the new files for token, cookie, and Web Storage access. There is none; `apiFetch` keeps the in-memory access token and the httpOnly refresh cookie.
- A05 Injection: not found: no `dangerouslySetInnerHTML`, `eval`, or `new Function`; the table renders React text. The print builder passes values, columns, subtitle, and the signature block through `escapeHtml` (tested with a `<script>` value). The CSV is built by the backend (finding 4 covers print size).
- A06 Insecure design / API6: found: finding 1 (display-only footer sum, LOW). The browser sends no total, quantity, MoM, owner, or status. The report rate limit (30 per minute) is a backend control (finding 2).
- A07 Authentication / API2: n/a: no login, refresh, or session code changed; the `(application)` shell guard and `apiFetch` refresh-on-401 are unchanged.
- A08 Data integrity: n/a: the screen is read-only and has no inbound callback. SELECTED sends `fg_slug` ids only; the backend checks membership (409).
- A09 Logging and alerting: n/a: the new files have no `console.*` call and log no token or body. The activity log and alerting are backend concerns.
- A10 Exceptional conditions: not found: report failures show `ApiClientError.message` through `errorAtom`; the list, totals, and channel filter render Indonesian error states with a retry action; no stack or object dump reaches the UI (FS06).
- API3 Object properties: not found: all DTOs come from `@erp/shared`; the request carries filter query, column keys, and `fg_slug` ids only; the service validates the request and the print response with the shared schemas. Finding 3 covers the `channel_codes` string.
- API4 Resource consumption: n/a on the frontend: the 24-month cap, `take` 1–100, the 50,000-row report cap, and the rate limit are backend controls. The UI also caps the month picker and the span, and the search debounces 500 ms.
- API9 Inventory: n/a: the route inventory and the Postman collection belong to the `be` and `ARC` tracks.
- API10 Third-party APIs: n/a: the change adds no third-party call.

### ✅ Checked, no issue
- Authorization: guard + `<Can>` + sidebar perm for 1 screen; the key matches `api.md`.
- Tokens: no Web Storage, no server-side store writes.
- Integrity: no authority fields in requests; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`; the print builder escapes values.
