---
name: export-csv
description: CSV export end to end, backend and frontend in one skill — the typed table report endpoints (POST /report/csv and /report/print with scope ALL or SELECTED), the legacy GET /export endpoints, the 50,000-row cap checked with count() first, UTF-8 BOM + CRLF + formula-injection escaping, the header round trip with the import, permission keys (read or *:export), the activity log, and the frontend side (apiFetchBlob service, useActionTableReport, useTableReportSelection, GenericReportActions buttons, filename, and when the client-side helper in components/ui/table/export.ts is allowed). Use when you add or change an export or report download, a CSV column set, an export button, or a plan row for one, or when the user says "export CSV", "export Excel", "download data", "unduh CSV", "tambah tombol export", "export terpilih", "export semua", "laporan CSV", "CSV tidak bisa dibuka di Excel".
---

# Export CSV (backend + frontend)

Exports render on the server. The browser sends a typed request, receives a `Blob`, and saves
it. The server owns the filter, the row cap, the columns, the escaping, and the audit.

## 1. When to use

Use it for:
- A new CSV download for a list dataset, or a change to its columns, filter, or cap.
- A new export button (all rows or selected rows) on a list page.
- A plan that adds an export or a report download.

Do not use it for:
- The print or PDF layout of the same data → `print-report` (it shares the
  `/report/print` endpoint described here).
- A file upload → `file-upload` or `import-pipeline`.
- A Google Sheets mirror → `sheet-sync`.

**Tier.** A new export endpoint is **Standard** at least (new endpoint, maybe a new
`*:export` key). Endpoint plus button plus a new shared report schema is **Full**
(`docs/ai-development-flow.md` §2).

### Which export path

| Need | Path | Status |
|---|---|---|
| A list dataset: all filtered rows or selected rows, CSV and print | `POST /<base>/report/csv` + `/report/print` | **Standard** for new work |
| Same, in an older module | `GET /<base>/export` + `GET /<base>/export/print` | Legacy (9 routes). Do not add new ones |
| More than 50,000 rows, or render time over the request timeout | BullMQ job → 202 + download endpoint (`backend-jobs` → long-running) | Not built yet: open decision |
| Small data that exists only in the browser (no API source) | `exportToCSV` in `apps/web/src/components/ui/table/export.ts` | **Review only**: no caller today; fix its escaping first |
| XLSX | None. CSV is the default; XLSX needs an explicit user need (several sheets, styling) | Not built: open decision; render in a worker (C01) |

Never export API list data in the browser from the loaded page: it holds one page only and
skips the server cap and audit (FU06, S18).

## 2. Shared contract

Files: `packages/shared/src/report/report.schema.ts` (generic) and the module schema
`packages/shared/src/<module>/<scope>/<scope>.schema.ts`. Template: `templates/export.schema.md`.

| Item | Source |
|---|---|
| `REPORT_MAX_ROWS = 50_000`, `REPORT_MAX_BODY_BYTES = 16 MiB` | `@erp/shared/report/report.schema` |
| `REPORT_SCOPE = ["ALL", "SELECTED"]` | `packages/shared/src/enums.ts` |
| `createReportRequestSchema(idSchema, querySchema, columnSchema)` | strict union on `scope`; `selected_ids` 1–50,000 unique |
| `ResponseTableReportSchema` (`title`, `columns[{key,label}]`, `rows`, `total`) | print response; `total === rows.length` |
| `<X>_REPORT_COLUMN_KEYS` | module schema; same keys as the export columns |
| `Request<X>ReportSchema` / `Response<X>ReportSchema` + DTOs | module schema |
| Report query | strict `z.object` of filter and sort fields only; no `page`, `take`, `visibleColumns` |
| Header constants | `<X>_IMPORT_HEADERS` from the import contract (round trip) |
| Permission key | `<module>:<scope>:read`, or `<module>:<scope>:export` when CSV needs its own key |

Return a report total row in its own field; ResponseTableReportSchema is strict and caps rows at 50,000 (L189).
Before a design promises that an export imports again, list the source of each export column (L337).
Build report rows in a fixed number of set-based statements; never fan out id chunks with `Promise.all` on one transaction (L392).

Status codes: 200 file or print JSON; 400 over the cap (`"Data terlalu besar. Persempit
filter; maksimal 50.000 baris."`) or no permitted column; 403; 409 stale selection
(`"Pilihan data berubah. Refresh dan pilih ulang."`); 413 body over 16 MiB; 422 strict
validation.

**Contract-lock order** (flow §6.2). The `contract` task commits the module report schemas
and their tests, the column keys, and any new `*:export` key before the `fe` task starts.

## 3. Backend

Details and code: `references/backend.md`.

| Layer | Work | Skill |
|---|---|---|
| Schema re-export | `<scope>.schema.ts` re-exports `Request/Response<X>Report*` | `backend-module` |
| Service | `reportRows(request)` in one read-only `RepeatableRead` transaction; `count()` → `assertReportSize` → read in batches of 1,000 ids; `reportCsv(request)` → BOM + CRLF + escaped cells | `backend-endpoint`, `backend-database` |
| Controller | `reportCsvHandler` → `logActivity` → `csvResponse(buffer, "<x>-report.csv")`; `reportPrintHandler` → `logActivity` → `sendSuccess` | `backend-endpoint` |
| Route | `POST /report/csv`, `POST /report/print`: `requirePerm` → `bodyLimit(REPORT_MAX_BODY_BYTES)` → `validate("json", …)`; before `/:slug` | `backend-endpoint`, `backend-auth` |
| Tests | `apps/api/src/test/reports/` pattern | `backend-testing` |

Implement a cited export cap with `assertReportSize` after a `count()`. Never write a new cap (L355).

## 4. Frontend

Details and code: `references/frontend.md`.

| Layer | Work | Skill |
|---|---|---|
| Service | `exportReportCsv(body)` → `apiFetchBlob(…/report/csv, { method: "POST", json: Request<X>ReportSchema.parse(body) })`; `report(body)` → `Response<X>ReportSchema.parse(await apiFetch(…/report/print))` | `frontend-api-client` |
| Request builder | `build<X>ReportRequest(options)`: drops `page`, `take`, `visibleColumns`; keeps only known column keys | `frontend-api-client` |
| Hook | `useAction<X>Report()` on `useActionTableReport({ csv, report, filename, render })` | `frontend-api-client` |
| Selection | `useTableReportSelection({ actor, dataset, query })` resets when filters, actor, or dataset change | `frontend-ui` |
| Buttons | `GenericReportActions` (`scope="ALL"` in the toolbar, `scope="SELECTED"` in `renderSelectedActions`) inside `<Can perm={…}>` | `frontend-ui`, `frontend-auth` |
| Tests | `apps/web/src/test/reports/` pattern | `frontend-testing` |

States: `idle` → `pending` (both buttons disabled; `busy` ref drops a second click) → `done`
(notification "CSV berhasil diunduh") or `error` (`errorAtom` with the server message).
No polling and no cache invalidation: an export changes no data.

Filename: the frontend `filename` decides the saved name, because the blob download ignores
`Content-Disposition`. Use an Indonesian, kebab-case name (`pengeluaran-fg.csv`).

## 5. Tests

List: `references/tests.md`. Minimum: shared request schema rejects (mixed scope, duplicate
ids, paging fields); BE ALL and SELECTED rows, cap 400 before reading rows, 409 stale
selection, 403, 413, BOM + CRLF + formula escaping, round trip into `<X>ImportRowSchema`;
FE service exact call (FQ07), request builder, hook single-flight and error path.
QA black box cases go in the QA report (`docs/qa/`) when `docs/qa/README.md` requires a QA report. On Fast or Bug without a report, record the checks in the plan mini `## Record`. The legacy
`docs/testing/table-export-print-fe-uit.md` stays as history.

## 6. Plan task rows

Copy and adapt: `references/plan-rows.md`.

## 7. Checklist

- [ ] Read or `*:export` permission on both report routes; same key on the FE `<Can>` (S01, S18, FS01).
- [ ] `count()` and `assertReportSize` before any row read (S18).
- [ ] Read-only `RepeatableRead` transaction; ids read in batches of 1,000 (C05, D09).
- [ ] Sort column from a `z.enum` whitelist; stable tie-break on the id (D05).
- [ ] Cells escaped: formula prefix, quotes, CR/LF; UTF-8 BOM; CRLF line ends (S18).
- [ ] Write the CSV BOM as the `\uFEFF` escape; agent edit tools normalize a raw U+FEFF and cannot fix it (L187).
- [ ] Export headers equal the import headers for every importable column.
- [ ] `logActivity` on both report handlers (S02, S18).
- [ ] `bodyLimit(REPORT_MAX_BODY_BYTES)` before `validate` (S06).
- [ ] FE service parses the request and the print response with shared schemas (FT03).
- [ ] Buttons disabled while pending; SELECTED disabled at 0 rows (FU04).

## 8. Anti-patterns

| Do not | Do instead |
|---|---|
| Read all rows, then check the cap | `count()` first (S18) |
| Build CSV in the browser from the loaded page | Server `/report/csv` (FU06) |
| New `GET /export?visibleColumns=` endpoint | `POST /report/csv` with `columns` |
| Translated enum labels or `"60 ML"` in CSV | Tokens and raw numbers (round trip) |
| `application/octet-stream` | `csvResponse` → `text/csv; charset=utf-8` (H05) |
| ExcelJS CSV without escaping | Manual RFC 4180 writer with formula escaping |
| `fetch` + `URL.createObjectURL` in a component | Service → `useActionTableReport` → `downloadTableReportCsv` (FA02) |
| Pass `page`/`take` in the report query | Strict report query schema rejects them (422) |

Canonical implementations and drift: `references/reference-implementations.md`.
