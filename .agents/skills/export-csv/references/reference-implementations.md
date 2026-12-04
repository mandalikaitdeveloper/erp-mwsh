# Export CSV — Reference Implementations and Drift

Checked 2026-10-19. Twelve datasets have the typed report endpoints
(`docs/modules/table-reports.md` → "Retained endpoints and authorization").

## Canonical

| Part | Copy from | Why |
|---|---|---|
| Shared report contract | `packages/shared/src/report/report.schema.ts` + `packages/shared/src/suppliers/supplier.schema.ts` (`SUPPLIER_REPORT_COLUMN_KEYS`, `RequestSupplierReportSchema`, `ResponseSupplierReportSchema`) | Generic union + strict per-dataset query; no paging fields |
| BE service, controller, route | `apps/api/src/modules/application/suppliers/` (`reportRows`, `reportCsv`, `reportCsvHandler`, `/report/csv`) | Smallest complete case: read-only `RepeatableRead`, batches of 1,000, cap, membership 409, escaping, BOM, CRLF, activity log, `bodyLimit` |
| BE with a dedicated export key | `apps/api/src/modules/application/inventory/issuance/fg/` | `inventory:fg-issuance:export` on CSV, read key on print |
| BE with a reversible escape | `apps/api/src/modules/application/forecast/recipe/recipe-export.service.ts` | `encodeRecipeCsvText` keeps a formula-like cell importable |
| FE service, builder, hook, buttons | `apps/web/src/features/suppliers/` (`supplier.service.ts`, `use.supplier.ts`, `components/index.tsx`) | `apiFetchBlob` + shared parse, `useActionTableReport`, `useTableReportSelection`, `GenericReportActions` |
| FE separate CSV and print keys | `apps/web/src/features/inventory/issuance/fg/components/index.tsx` | Two `<Can>` blocks, one per key |

## Drift

Backend:
1. **Two export paths.** Every report dataset still has a legacy `GET /export` (or
   `/export/csv`). The legacy handlers write no activity log. The ExcelJS writer (supplier,
   fragrance, FG, RM) does not escape formula cells.
2. **Cap constants.** `REPORT_MAX_ROWS` (shared) plus module copies: `EXPORT_MAX_ROWS` (FG,
   FG/RM issuance, forecast, forecast RM, recipe), `SUPPLIER_EXPORT_MAX_ROWS`,
   `RM_EXPORT_MAX_ROWS`. All equal 50,000. Issuance legacy export throws its own message
   (`"Data terlalu besar (… ). Gunakan filter. …"`) instead of `assertReportSize`.
3. **Escaping marker.** Report writers prefix `'`; recipe uses `'ERP-TEXT:`. Only the recipe
   marker round-trips through the import.
4. **CSV writer copies.** Each service has its own `escape` function. No shared `src/lib/`
   writer.
5. **Permission style.** Report routes use string keys (`requirePerm("inventory:fg:read")`);
   other routes in the same file use `PERMISSIONS.*`.
6. **Server filenames.** `supplier-report.csv`, `fgissuance-report.csv`,
   `rmForecast-report.csv`: mixed style. The FE filename wins, so this has no user effect.
7. **Rate limit (S15).** `sales-analytics.route.ts` and `forecast/discontinue/material/material.route.ts` have a report `rateLimiter`; most older report routes do not.
8. **Recipe legacy CSV** builds `new Response(…)` by hand instead of `csvResponse`.

Frontend:
1. **Filenames.** Report hooks: `suppliers.csv`, `fragrances.csv`, `fgs.csv`, `rms.csv`,
   `recipes.csv`, `rm-recommendation.csv` (English) and `pengeluaran-fg.csv`,
   `rekap-pengeluaran-fg.csv` (Indonesian). Legacy mutations: `data-supplier.csv`,
   `data-finish-goods.csv`, `data-rm.csv`. New code uses Indonesian kebab-case.
2. **Legacy mutations** in `use.supplier.ts`, `use.fragrance.ts`, `use.fg.ts`, `use.rm.ts`
   build the download anchor inline instead of `downloadTableReportCsv`, and do not revoke
   the object URL in `finally`.
3. **Client helper.** `components/ui/table/export.ts` → `exportToCSV` has no caller; it has no
   formula escaping and uses LF line ends.
4. **Button sets.** Master lists use `GenericReportActions` for SELECTED and module buttons
   (`SupplierExportButton`, `SupplierPrintButton`) for ALL. Recipe uses `GenericReportActions`
   for both. Issuance uses plain `Button`s for different keys.

No XLSX export exists. Do not fix drift inside an unrelated task. Name it in the plan as a
follow-up.
