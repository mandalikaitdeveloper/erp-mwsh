# Frontend security evidence — forecast percentage settings

Skill: frontend-security-review
Scope: apps/web/src/features/forecast, apps/web/src/test/forecast
Findings: none
Remediation: none needed
Re-review: security scan is delegated to the orchestrator after integration (O7).
Re-review: T24 delta on contract final `da4ffabac` (old field and lock-window fallback removed; review fe r1 A1, B1, C1 fixed); no new finding.
Status: PASS

## Frontend security review — PERCENTAGE settings per Top 6 scope (T14–T16)

Base `c07a0f9e4`, contract `58b405f5e`, track commits `3b2c191ce`, `7d9ed2865`, `082ddb78c`.

Entry points reviewed: 5.

1. `/forecast/settings` (route guard `PERMISSIONS.forecast.read`, sidebar `perm: PERMISSIONS.forecast.read`) →
   `GlobalSettingsPanel` → `useGlobalSettings` → `getGlobalSettings` → `GET /forecast/settings`
   (`requireAnyPerm("forecast:read", "forecast:rm:read")`, `settings.route.ts:39`).
2. Simpan in `GlobalSettingsPanel` (`<Can perm={PERMISSIONS.forecast.settingsManage}>`) →
   `useFormSettingsGlobal` → `updateGlobalSettings` → `PUT /forecast/settings` (`requirePerm("forecast:settings")`, `settings.route.ts:40-42`).
3. Horizon select on `/forecast` → `useActionForecastHorizon` → `updateForecastHorizon` →
   `PUT /forecast/settings/horizon` (`requirePerm("forecast:horizon-settings")`, `settings.route.ts:47-49`). Unchanged; the response now refreshes `warehouse_safety` in the cache.
4. Riwayat panel → `SnapshotDiff` → `GET /forecast/settings/history` (`requirePerm("forecast:read")`). Render only.
5. `/forecast` month cell → `ForecastMonthCell` → `GET /forecast` (`forecast:read`). Render only.

The backend routes above are on `main`; the `be` track changes their body handling, not their
permission keys. Verify after merge: the `be` track keeps the same keys (api.md: no new permission key).

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Coverage (owasp.md)

- Idempotency: n/a — the settings PUT has no `idempotency_key` in `RequestForecastSettingSchema`; a repeated PUT writes the same values (singleton row).
- Race conditions: not found on the client — the panel keeps the existing draft and server-change handling; the backend row lock is the `be` track (T11).
- N+1: not found — one GET and one PUT per save; service tests assert the exact call list (FQ07).
- A01 Access control / API1 / API5 / API7: not found — guard, sidebar, `<Can>`, and backend keys match; read-only users get plain text, and the backend `requirePerm("forecast:settings")` is the authority. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no config, env, or transport change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found — React text only; no `dangerouslySetInnerHTML`, no print builder change.
- A06 Insecure design / API6: not found — the example value (1.000 × p) is display only and is not sent.
- A07 Authentication / API2: n/a — session and token handling unchanged.
- A08 Data integrity: not found — the body carries `warehouse_safety` from the form. T24: the shared response schema requires `warehouse_safety`, so `settingValues` copies the stored scopes and has no fallback; a response without it fails at the service boundary (service test) and never reaches the form.
- A09 Logging and alerting: n/a — no `console.*` added.
- A10 Exceptional conditions: not found — error handling unchanged (`handleApiFormError`, `errorAtom`).
- API3 Object properties: not found — the response is parsed by `ResponseForecastSettingSchema`; scope values are validated by `WarehouseSafetySchema` (`.strict()`).
- API4 Resource consumption: not found — no new request.
- API9 Inventory: n/a — no route added.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue

- Authorization: one screen; guard + `<Can>` + sidebar `perm`; keys from `PERMISSIONS`; backend keys match.
- Tokens: no Web Storage, no server-side store write, no token in a URL or a query key.
- Transport: every call through `settings.service.ts` and `apiFetch`; no new `fetch`.
- Env: no `import.meta.env` use added.
- Rendering: no `dangerouslySetInnerHTML`; history labels and values are React text.
- Redirects: no `navigate`, `window.location`, or `next` handling added.
- Integrity: no owner, status, or total sent as authority; no personal data in URLs; hidden scope fields keep their values in the PUT body (AC14) and the backend validates them.
- Uploads, downloads, dependencies: not touched.

## Elements and permission matrix (L230)

Checked against `docs/modules/forecast/percentage-settings/ui.md` and the components.

| ui.md row | Result | Evidence |
|---|---|---|
| Card load | Pass | `GlobalSettingsPanel` → `useGlobalSettings` → `GET /forecast/settings`; `settingValues` (`settings-form-values.ts`) maps `warehouse_safety` (T24: fallback removed) |
| Calculation steps 1–4 | Pass | `percentage-settings-card.tsx` `CALCULATION_STEPS`: Forecast, + Safety Stock Toko, + Safety Stock Gudang, − Stok |
| Riwayat penjualan | Pass | `SettingSelect name="sales_history_months"`, help text verbatim |
| Rata-rata Safety Stock FC | Pass | `SettingSelect name="safety_window_months"`; help with `{n}` = selected value |
| Target layanan (Toko) | Pass | `SettingSelect name="outlet_service_level"`, help text verbatim |
| Column header ★ Top 6 / Lainnya | Pass | `warehouse-safety-table.tsx`: only the Top 6 header uses `bg-highlight/18 text-highlight-foreground` (recorded DS-C09 exception) |
| % Safety Gudang (per scope) | Pass | `warehouse_safety.<scope>.percentage`; options Nonaktif, 10%–70% |
| Rata-rata Sales (per scope) | Pass | `warehouse_safety.<scope>.sales_window_months`; options 1–12 bulan |
| Bulan penerapan + month bar | Pass | `warehouse_safety.<scope>.application_months`; `MonthBar` marks M1..Mn of M1–M12 |
| Scope note | Pass | verbatim copy |
| Contoh hitung | Pass | Top 6 p and n from the form; g = ROUND(1.000 × p ÷ 100); no API call |
| Live note | Pass | verbatim copy |
| Visibility: PERCENTAGE / MODEL inactive / MODEL active | Pass | `operational-settings-section.tsx`: variant `percentage`, variant `safety-window` with the AVG_SALES copy, card hidden |
| Visibility: hidden values stay in the PUT body | Pass | panel test "AC14: Model hides the scope table; hidden inputs keep their stored values in the PUT body" |
| Visibility: without `forecast:settings` plain text | Pass | `SettingSelect` renders text when `canWrite` is false; card test "without forecast:settings …" asserts no combobox |
| Riwayat: new row | Pass | `history-snapshot-diff.tsx` `warehouseSafetyRows`: six labelled values |
| Riwayat: old row | Pass | "Safety Stock Gudang (lama)"; missing key → "0% (Nonaktif)" |
| Month cell notes | Pass | notes render only when `safety_addition > 0` (server value per month); AC15 test M1–M3 only |
| Month cell tooltip | Pass | "Safety Stock Gudang ({p}% × rata-rata Sales)"; no "Sales M−1", no "nilai M1"; info note names the Percentage months of the scope |
| FG detail, CSV, print | Pass (values only) | no FE change; values come from the `be` track — verify after merge |
| Horizon select | Pass | `useActionForecastHorizon` writes the response with `warehouse_safety` to the settings cache (hook test) |
| Recipe BOM, materials, Forecast RM, CSV | N/A for FE | values only; no FE change |

| Permission matrix line | Result | Evidence |
|---|---|---|
| open the settings screen (`forecast:read`) | Pass | route `beforeLoad` and sidebar `perm` use `PERMISSIONS.forecast.read` |
| read the settings API (`forecast:read` or `forecast:rm:read`) | Pass | backend `requireAnyPerm` (`settings.route.ts:39`) |
| save scope settings (`forecast:settings`) | Pass | `<Can perm={PERMISSIONS.forecast.settingsManage}>` around Simpan; selects only when `has(settingsManage)`; backend `requirePerm("forecast:settings")` |
| save the FG horizon (`forecast:horizon-settings`) | Pass | unchanged route and hook |
| read Forecast FG with additions (`forecast:read`) | Pass | unchanged guard |
| read Recipe BOM, Forecast RM | Pass | unchanged guards |

## Non-security observations (for the CODE review)

These are not security findings. They do not change `Status`.

1. `apps/web/src/features/forecast/components/forecast-periods-header.tsx:7` (`SAFETY_ADDITION_LEGEND`), `components/columns.tsx:336` (Total Fc tooltip), and `components/columns.tsx:366` (Total Demand tooltip) still say Toko + Gudang go into every Percentage month. Under BR12 only months 1..n get the addition. ui.md → Copy gives no new text for these three strings, so this launch did not change them. Proposed fix: ARC adds their copy to ui.md (for example "… di bulan penerapan"), then FE changes the three strings and their tests (`columns.test.tsx`). Resolved: the legend and the two tooltips now say "bulan penerapan" (commit `69df34ae0`). Tests: `columns.test.tsx` (legend and both tooltips) and `index.test.tsx` (legend in the forecast header).
2. `apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx:158` keeps the raw `<table>` listed in `docs/DESIGN.md` → Known Deviations (DS-N02). Proposed fix: move it to the `Table*` parts in a separate change; T16 changed only the row builder.
3. The PUT body still carries `warehouse_safety_stock_percentage: 0` from the shared request default (contract phase 2 keeps the old field). api.md phase 2 says the backend ignores it. Verify after merge in the `be` track; T19 and T24 remove the field. Resolved: T19 removed the field from the contract; T24 removed every settings use in `apps/web/src`. The only remaining reads are the history snapshot key of BR14 (`history.schema.ts` keeps it for old snapshots).

## Verification

- `bun run --cwd apps/web test:logic src/test/forecast/settings`: exit 0; 10 files, 135 tests.
- `bun run --cwd apps/web test:ui src/test/forecast`: exit 0; 73 files, 779 tests.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0; conventions 0 error, 1 existing F005 warn (`integration-client-form.schema.ts:61`); arch passed; typecheck passed; 470 logic files, 4,299 tests.
- `bun run check:parity`: exit 0; 0 error, 0 warn.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0; no hit (6a–6i, 886 added lines).
- T24 (contract final `da4ffabac`):
  - `bun run --cwd apps/web test:logic src/test/forecast/settings src/test/inventory/fg/use.fg-ungrouped-label.test.tsx`: exit 0; 11 files, 142 tests.
  - `bun run --cwd apps/web test:ui src/test/forecast`: exit 0; 73 files, 779 tests.
  - `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0; typecheck passed; 470 logic files, 4,300 tests.
  - `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0; no hit (6a–6i, 892 added lines).
  - `rg -n "warehouse_safety_stock_percentage" apps/web/src`: hits only in `history-snapshot-diff.tsx:65` and its test (BR14 snapshot key, kept on purpose).
- Visual (`/forecast/settings`): component tests render the PERCENTAGE card with `forecast:settings` (steps, selects, table, month bars, example) and without it (plain text, no combobox). The orchestrator runs the live browser check.
