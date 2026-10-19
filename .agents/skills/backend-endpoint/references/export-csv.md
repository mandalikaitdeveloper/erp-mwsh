# CSV Export, Print, and Report Endpoints

A synchronous export runs in the request: count, read, render, return a file. It lives in the
module's service and controller, so it belongs to this skill. A large or slow export that must
run in the background is a job (`backend-jobs` → `references/long-running.md`).
Rules: S18 (exports), H05 (status), D04, D05, D10. Reference implementations:
`suppliers/supplier.service.ts` (`exportCsv`, `exportRows`, `reportRows`, `reportCsv`) and
`inventory/fg/fg.service.ts` (`exportCsv`).

## Default: CSV, not XLSX

Produce CSV unless the user explicitly needs XLSX (several sheets, styling). CSV opens in every
spreadsheet app and re-imports cleanly.

## Header round trip (critical)

An exported file must re-import without renamed columns. Export headers are **case-exact and
space-exact** copies of the import header constants.

```ts
// packages/shared/src/suppliers/import/import.schema.ts — single source
export const SUPPLIER_IMPORT_HEADERS = { slug: "SLUG", code: "CODE", name: "NAME", /* ... */ } as const;

// apps/api/.../suppliers/import/import.schema.ts — BE-internal export constants
export const SUPPLIER_EXPORT_DISPLAY_HEADERS = { updated_by: "UPDATED BY", created_at: "CREATED AT", updated_at: "UPDATED AT" } as const;
export const SUPPLIER_EXPORT_ALL_HEADERS = { ...SUPPLIER_IMPORT_HEADERS, ...SUPPLIER_EXPORT_DISPLAY_HEADERS } as const;
```

1. Every import header appears in the export with the same spelling.
2. Display-only columns (not in the import) are named in the module's `api.md` as display-only.
3. Numbers export as raw numbers (`60`, not `"60 ML"`), so `zQueryNumber` parses them on re-import.
4. Enums export as their tokens (`LOCAL`, `IMPORT`), never translated labels.

## Implementation

**Option A — ExcelJS** (column sets with the visible-column picker):

```ts
const wb = new ExcelJS.Workbook();
const sheet = wb.addWorksheet("Suppliers");
sheet.columns = allowedKeys.map((key) => ({ header: SUPPLIER_EXPORT_ALL_HEADERS[key], key, width: 20 }));
rows.forEach((row) => sheet.addRow(row));
const csvBuf = await workbookToCsvBuffer(wb);                     // src/lib/csv.ts (centralized cast)
return Buffer.concat([Buffer.from("﻿", "utf8"), csvBuf]);    // UTF-8 BOM for Excel
```

Known gap: this path does not escape formula cells (S18). Escape string cells before `addRow`
when you touch an ExcelJS export.

**Option B — manual RFC 4180** (reports, totals, exact control):

```ts
const escape = (value: string | number | boolean | null): string => {
    const text = value === null ? "" : String(value);
    const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;   // formula injection (S18)
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
const lines = [columns.map((c) => escape(c.label)).join(","), ...rows.map((row) => columns.map((c) => escape(row[c.key] ?? null)).join(","))];
return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");                                  // BOM + CRLF
```

Numbers stay numbers, so a negative amount is not escaped.

## Cap before rendering

```ts
const total = await db.supplier.count({ where });
assertReportSize(total);        // src/lib/table-report.ts: > REPORT_MAX_ROWS (50,000) → 400 "Persempit filter"
```

Check `count()` before you read rows. Never read 200,000 rows and then refuse. Module constants
(`EXPORT_MAX_ROWS`, `SUPPLIER_EXPORT_MAX_ROWS`) equal 50,000; new code uses `REPORT_MAX_ROWS`
from `@erp/shared/report/report.schema`.

## Controller and route

```ts
export const exportHandler = async (c: Context) => {
    const query = getValidated<QuerySupplierDTO>(c, "query");
    const buffer = await supplierService.exportCsv(query);
    return csvResponse(buffer, `suppliers-export-${Date.now()}.csv`);   // text/csv; charset=utf-8, attachment
};

supplierRoute.get(
    "/export",                                                        // before /:slug
    requirePerm("supplier:read"),                                     // or a dedicated *:export key
    validate("query", QuerySupplierSchema.omit({ page: true, take: true })),
    exportHandler,
);
```

- Status 200 for a synchronous file; 202 + a job id for a background export.
- MIME `text/csv; charset=utf-8`, never `application/octet-stream`.
- The same filter (`where` builder) serves the list, the export, and the print rows, so they never disagree.
- A JSON twin for the print column picker (`GET /export/print` → `exportRows`) trims each row to
  the allowed keys; plain objects would otherwise leak every field.

## Table report endpoints (`/report/csv`, `/report/print`)

The shared helper `createReportRequestSchema(idSchema, querySchema, columnSchema)` builds a
strict discriminated union on `scope`: `ALL` (the current filter) or `SELECTED` (up to 50,000
unique ids). The route adds `bodyLimit(REPORT_MAX_BODY_BYTES)` (16 MiB).

- Read inside one read-only `RepeatableRead` transaction (`SET TRANSACTION READ ONLY`), so the
  count and the rows see one snapshot.
- `SELECTED`: `assertSelectedMembership` → 409 when a selected id no longer matches the filter.
- Write `logActivity(c, "CREATE", "Report <module>: csv|print, scope=…, columns=…")`.
- Frontend side: `docs/testing/table-export-print-fe-uit.md`.

## Tests

- Round trip: export → parse CSV → `<Feature>ImportRowSchema.safeParse(row)` succeeds for every row.
- BOM and CRLF present; a cell `=HYPERLINK(...)` comes back as `'=HYPERLINK(...)` (S18).
- Over the cap → 400 before any row is read; without the permission → 403.
- Before merge, open the CSV in Excel on macOS once to check the BOM and accented characters.
- Playbook: `docs/testing/import-export-queue.md` → Export CSV.
