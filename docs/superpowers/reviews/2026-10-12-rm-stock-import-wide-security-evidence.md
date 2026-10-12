# RM stock import wide CSV format

Scope: apps/api (inventory/rm/stock/import/import.service.ts preview accepts a wide CSV `BARCODE` + one column per RM warehouse slug, lowercases warehouse codes; service test), apps/web (features/inventory/rm/stock/import/components/steps/upload.tsx hint text only), CHANGELOG.
Skills: backend-security-review, frontend-security-review.
Review basis: feature/rm-stock-import-wide working tree against main (77ca8189).

## Checklist results

Authorization: no new route, permission, or middleware. Preview stays behind `requirePerm("inventory:rm-stock:write")`; preview read, execute and status keep their existing guards and owner-scoped Redis cache. The worker is unchanged and still resolves slug to id against RAW_MATERIAL warehouses at execute time.
Input handling: the CSV still goes through `ParseCSV` (100 KiB record cap, BOM, trim) and the existing 5000 data-row cap, checked before any wide expansion. Wide columns must each be a known, non-deleted RAW_MATERIAL warehouse slug and unique, so expanded cells are bounded by 5000 x the number of RM warehouses. Every cell is still validated by the shared `RMStockImportRowSchema` (BARCODE 1..50, LOCATION 1..255, QTY >= 0 via `sanitizeNumber`). Warehouse codes are lowercased before matching; slugs are always lowercase (`normalizeSlug`).
Raw SQL: none; Prisma `findMany` with `in` on barcodes, unchanged.
Transactions/concurrency: preview is read-only plus the existing Redis cache write; execute lock and bulk upsert unchanged.
Data exposure: a rejected header returns the list of RM warehouse slugs. Users holding the RM stock write permission already see these locations in the stock list and filter. The offending header is echoed back as plain text in a JSON error.
Frontend: static hint text only; no data rendering, storage, redirect, `dangerouslySetInnerHTML`, or `VITE_*` change. Error messages are rendered as React text (escaped).

Findings: 0 findings. Accepted: the echoed unknown header is bounded by the 100 KiB CSV record cap and is only returned to the authenticated uploader.
Remediation: none required.
Re-review: not needed; no finding.
Status: PASS

Verification: apps/api `bun test src/test/inventory/rm/stock/import/` 29/29 (5 new wide-format/casing cases, red before implementation), `tsc --noEmit` 0 error (with `NODE_OPTIONS=--max-old-space-size=8192`), `bun run check` pass; apps/web `tsc --noEmit` 0 error, `bun run check` pass. Real 561-row spreadsheet previewed on dev `erp_v1`: 1124 cells, locations `grm-kdn`/`grm-prd`, no location errors (remaining barcode errors are dev data only). Browser verification: not run.
