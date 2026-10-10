# Forecast Outlet service level setting and FG product filters

Scope: apps/api (forecast settings service, forecast list read/search SQL, outlet safety stock loader, migration 20261010160000, tests, docs), apps/web (forecast settings form, Forecast FG filter dialog, table state, forecast service params, tests), packages/shared (forecast settings schema + history snapshot, forecast query schema).
Skills: backend-security-review, frontend-security-review.
Review basis: working tree of feature/forecast-outlet-z-filters against feature/fg-safety-stock-breakdown (43b98249).

## Checklist results

Authorization: no new routes or permission keys. `outlet_service_level` is written only through the existing `PUT /forecast/settings` (settings write permission) and read by the already-gated Forecast FG/RM/BOM reads. The new list filters ride on `GET /forecast`, `GET /forecast/export` and the report routes behind their existing `requirePerm`.
Input validation: `outlet_service_level` is validated by the shared `OutletServiceLevelSchema` (exact allowed levels; `82` → 422, strings rejected). `category_slug` (trimmed, 1–100), `size` (positive integer, coerced only from query) and `gender` (enum) are validated by the shared `QueryForecastSchema` and the report query schema; the FE route validates the URL with the same schema and the FE service re-parses before sending.
Raw SQL: `forecastSearchSql` adds three fragments that bind `category_slug`, `size` and `gender` as parameters (`Prisma.sql` tagged templates); the gender cast targets the fixed enum type. No dynamic identifiers or ORDER BY.
Transactions/concurrency: settings update stays inside the existing `$transaction` with history snapshot; the loader is read-only.
Data exposure: no new fields leave the API beyond the setting value itself (already readable by settings readers). Filters only narrow result sets.
Frontend: new form select and filter dialog are controlled components; values go through Zod before `apiFetch`; no HTML injection, no storage, no redirects, no `VITE_*` changes.

Findings: 0 findings. Accepted: old config-history snapshots lack `outlet_service_level`, so the snapshot schema keeps it optional.
Remediation: none required.
Re-review: re-read `forecastSearchSql`/`searchWhere` to confirm both the raw and Prisma paths apply the same three filters, the FE `toParams` whitelist to confirm the filters reach the API, and the settings service to confirm the new field is persisted and snapshotted.
Status: PASS

Verification: packages/shared 599/599; apps/api `tsc` 0 error, conventions + arch 21/21, settings routes/service, forecast routes (104/104), outlet safety stock suites and the new migration test pass; apps/web `tsc` 0 error, `bun run check` 0 error, forecast + reports UI suites 452/452, settings suites 216 + 165; parity and workflow 0 error; browser check on dev DB shows the settings select, the filter dialog and URL-driven filtering.
