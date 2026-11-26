# Frontend security evidence — FG ungrouped pill visibility

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg/use.fg-ungrouped-label.ts, apps/web/src/features/inventory/fg/components/index.tsx, apps/web/src/features/inventory/fg/components/table/columns.tsx
Findings: none. The change adds one read of the forecast setting and one display condition. No new route, mutation, storage, redirect, HTML rendering, or environment value exists in the diff.
Remediation: not needed.
Re-review: `test:logic src/test/inventory/fg/use.fg-ungrouped-label.test.tsx` 6 passed (permission gate, no request without the key, fail closed on load and error). `test:ui src/test/inventory/fg` 24 files, 178 tests passed. `verify-greps.ts`: no hit (6a-6i, 182 added lines). `bun run check:security -- --base a3e15cb8f --head HEAD`: `security-quality: PASS (11 changed files, 1 security scope(s))`.
Status: PASS

## Frontend Security Review — FG ungrouped pill visibility (Fast security check, flow §2.1)

Entry points reviewed: 1

- `FGList` (`/inventory/fg/`, guard `inventory:fg:read`) → `useFGUngroupedLabelVisible` → `useGlobalSettings(allowed)` → `settingsService.getGlobalSettings` → `GET /api/app/forecast/settings` with `requireAnyPerm("forecast:read", "forecast:rm:read")` (`apps/api/src/modules/application/forecast/settings/settings.route.ts:39`).

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Coverage (owasp.md)
- Idempotency: n/a: the change sends no write.
- Race conditions: n/a: read only; the label follows the cached `forecast.settings` query, which the settings save invalidates.
- N+1: not found: one settings query per page through the shared query key, not one per row (FD06). The hook test asserts the exact call list `[[]]` (FQ07).
- A01 Access control / API1 / API5 / API7: checked: the client gate uses `PERMISSIONS.forecast.read` and `PERMISSIONS.forecastRm.read`, the same keys as the backend `requireAnyPerm`. Without them the query is `skipToken`, so no request goes out (test "sends no settings request without a forecast read permission"). The backend stays the boundary.
- A02 Misconfiguration / API8: not found: no config, env, or CORS change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found: the group name renders as React text in `ForecastGroupLabel`; no `dangerouslySetInnerHTML`, no URL built from data.
- A06 Insecure design / API6: not found: the label is display only and changes no business flow. An unknown method hides the label (fail closed).
- A07 Authentication / API2: not found: the call uses `apiFetch` with the in-memory token; no token handling changed.
- A08 Data integrity: n/a: nothing is sent to the API.
- A09 Logging and alerting: not found: no `console.*` call added.
- A10 Exceptional conditions: checked: loading and error states hide the label (test "is false while the settings load and after a load error"); no error object is rendered.
- API3 Object properties: not found: the page reads `fg_forecast_active` and `forecast_method` only; the response is unchanged and was already readable to holders of these keys.
- API4 Resource consumption: not found: one cached query (`staleTime` 0, shared key with Forecast Settings); no polling.
- API9 Inventory: not found: no new endpoint.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: no new screen or write control; the existing FG route guard is unchanged. The new read uses the backend keys.
- Tokens: no Web Storage, no server-side store writes, no token in a query key.
- Integrity: no request body; no personal data in a URL.
- Rendering: no `dangerouslySetInnerHTML`; React escapes the group name.

Known deviation, not touched: `apps/web/src/features/inventory/fg/components/table/forecast-group-label.tsx:19` uses a `title` tooltip (DS-N01, L010). It is a design rule, not a security finding, and the file is outside this diff.
