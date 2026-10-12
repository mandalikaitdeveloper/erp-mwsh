# RM and FG stock import wide CSV format

Scope: apps/api (inventory/rm/stock/import/import.service.ts preview accepts a wide CSV `BARCODE` + one column per RM warehouse slug, lowercases warehouse codes; service test; inventory/fg/stock/import/import.service.ts same wide format with `CODE` + FG warehouse slug / outlet code columns, location codes matched case-insensitively to their stored form; service test), apps/web (features/inventory/rm and fg stock/import/components/steps/upload.tsx hint text only), CHANGELOG.
Skills: backend-security-review, frontend-security-review.
Review basis: feature/rm-stock-import-wide working tree against main (77ca8189).

## Checklist results

Authorization: no new route, permission, or middleware. Preview stays behind `requirePerm("inventory:rm-stock:write")` / `requirePerm("inventory:fg-stock:write")`; preview read, execute and status keep their existing guards and owner-scoped Redis cache. Both workers are unchanged and still resolve the stored location value to an id (RAW_MATERIAL warehouses; FG warehouses + outlets) at execute time.
Input handling: the CSV still goes through `ParseCSV` (100 KiB record cap, BOM, trim) and the existing 5000 data-row cap, checked before any wide expansion. Wide columns must each be a known, non-deleted RAW_MATERIAL warehouse slug and unique, so expanded cells are bounded by 5000 x the number of RM warehouses. Every cell is still validated by the shared `RMStockImportRowSchema` (BARCODE 1..50, LOCATION 1..255, QTY >= 0 via `sanitizeNumber`). RM warehouse codes are lowercased before matching; slugs are always lowercase (`normalizeSlug`). FG locations (FG warehouse slugs + non-deleted outlet codes) match case-insensitively and resolve to the stored value; a key shared by a warehouse and an outlet is rejected as ambiguous, so a header can never silently target the wrong location. FG wide columns are likewise bounded by the number of known FG locations.
Raw SQL: none; Prisma `findMany` with `in` on barcodes, unchanged.
Transactions/concurrency: preview is read-only plus the existing Redis cache write; execute lock and bulk upsert unchanged.
Data exposure: a rejected RM header returns the list of RM warehouse slugs; a rejected FG header returns only the offending header. Users holding the RM stock write permission already see these locations in the stock list and filter. The offending header is echoed back as plain text in a JSON error.
Frontend: static hint text only; no data rendering, storage, redirect, `dangerouslySetInnerHTML`, or `VITE_*` change. Error messages are rendered as React text (escaped).

Findings: 0 findings. Accepted: the echoed unknown header is bounded by the 100 KiB CSV record cap and is only returned to the authenticated uploader.
Remediation: none required.
Re-review: not needed; no finding.
Status: PASS

Verification: apps/api `bun test src/test/inventory/rm/stock/import/` 29/29 (5 new cases) and `src/test/inventory/fg/stock/import/` 28/28 (4 new cases), all red before implementation, `tsc --noEmit` 0 error (with `NODE_OPTIONS=--max-old-space-size=8192`), `bun run check` pass; apps/web `tsc --noEmit` 0 error, `bun run check` pass. Real 561-row spreadsheet previewed on dev `erp_v1`: 1124 cells, locations `grm-kdn`/`grm-prd`, no location errors (remaining barcode errors are dev data only). Browser verification: not run.
