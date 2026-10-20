# Export CSV — Frontend

Rules: FA02, FA04, FT03, FT09, FD02, FD03, FU01, FU04, FU05, FU06, FU08, FS01, FS11, FQ01,
FQ03, FQ07.
Reference implementation: `apps/web/src/features/suppliers/` (`supplier.service.ts` →
`exportReportCsv`, `report`; `use.supplier.ts` → `buildSupplierReportRequest`,
`useActionSupplierReport`; `components/index.tsx`). Shared pieces:
`apps/web/src/hooks/use-table-report-actions.ts`, `apps/web/src/hooks/use-table-report-selection.ts`,
`apps/web/src/lib/table-report-selection.ts`, `apps/web/src/lib/utils/table-report.ts`,
`apps/web/src/components/ui/table/report-actions.tsx`.

## Service

```ts
export const exportReportCsv = async (body: Request<X>ReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: Request<X>ReportSchema.parse(body) });

export const report = async (body: Request<X>ReportDTO): Promise<Response<X>ReportDTO> =>
    Response<X>ReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, {
        method: "POST", json: Request<X>ReportSchema.parse(body),
    }));
```

`apiFetchBlob` (`@/lib/api`) returns the raw `Blob` and throws `ApiClientError` for a non-2xx
response, with the JSON error message (FD03).

## Request builder

```ts
export function build<X>ReportRequest(options: <X>ReportOptions): Request<X>ReportDTO {
    const { page: _page, take: _take, visibleColumns: _visible, ...query } = Query<X>Schema.parse(options.query);
    const columns = [...new Set(options.columnIds.filter((id): id is (typeof <X>_REPORT_COLUMN_KEYS)[number] =>
        <X>_REPORT_COLUMN_KEYS.some((key) => key === id)))];
    return Request<X>ReportSchema.parse({
        scope: options.scope, query, columns,
        ...(options.scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedIds)] } : {}),
    });
}
```

- Column ids come from the table's visible columns; selection and action columns drop out.
- The global (ALL) action always sends `scope: "ALL"`, even when rows are selected.

## Hook

```ts
export function useAction<X>Report() {
    const action = useActionTableReport<Request<X>ReportDTO, Response<X>ReportDTO>({
        csv: <x>Service.exportReportCsv, report: <x>Service.report,
        filename: "<nama-dataset>.csv", render: render<X>Report,
    });
    return {
        isPending: action.isPending,
        exportCsv: (o: <X>ReportOptions) => action.exportCsvSnapshot(() => build<X>ReportRequest(o)),
        printPdf: (o: <X>ReportOptions) => action.printPdfSnapshot(() => build<X>ReportRequest(o), o.preparedBy),
    };
}
```

`useActionTableReport` gives single-flight (`busy` ref), `isPending`, the success notification
"CSV berhasil diunduh", and the error message through `errorAtom`. `downloadTableReportCsv`
creates the object URL, clicks a temporary anchor, and revokes the URL in `finally`.

## Selection

```ts
const selection = useTableReportSelection({
    actor: user?.id ?? null,
    dataset: "<dataset>",
    query: Object.fromEntries(Object.entries(table.queryParams).filter(([key]) => key !== "visibleColumns")),
});
```

The selection resets when the filters, the actor, or the dataset change. It stays across
sort, page, and page size changes (`reportSelectionFingerprint` ignores `page`, `take`,
`sortBy`, `sortOrder`, `columns`). Pass `selection.rowSelection` and
`selection.onRowSelectionChange` to `DataTable` with `getRowId` = the report id (`slug`).

## Buttons

```tsx
<Can perm={PERMISSIONS.<group>.<readOrExportKey>}>
    <GenericReportActions scope="ALL" isPending={report.isPending}
        onCsv={() => void report.exportCsv(reportOptions("ALL"))}
        onPrint={() => void report.printPdf(reportOptions("ALL"))} />
</Can>
<DataTable …
    renderSelectedActions={() => <GenericReportActions scope="SELECTED"
        selectedCount={selection.selectedCount} isPending={report.isPending}
        onClear={selection.clearSelection}
        onCsv={() => void report.exportCsv(reportOptions("SELECTED"))}
        onPrint={() => void report.printPdf(reportOptions("SELECTED"))} />} />
```

- `GenericReportActions` labels: "CSV", "Cetak / PDF", "CSV Terpilih", "Batal pilih".
  It disables both buttons while pending and SELECTED at 0 rows.
- When CSV and print need different keys (issuance), render separate `Button`s inside two
  `<Can>` blocks, as `features/inventory/issuance/fg/components/index.tsx` does.
- The `<Can>` key equals the backend `requirePerm` key (FS01).

## Client-side helper (`components/ui/table/export.ts`)

`exportToCSV(filename, data, columns, selectedIds, getRowId)` and `getSelectedIds` have **no
caller** (checked 2026-10-19). Treat the file as review only:

- It exports only rows already in the browser, so for API data it exports one page (FU06).
- It does not escape formula cells (S18) and joins lines with LF, not CRLF.
- It reads `ColumnDef` headers, so a JSX header falls back to the accessor key.

Allowed only for small data that has no API source (for example a computed table in the
browser), after a task fixes the escaping. `apps/web/src/components/ui/` is a single-writer
area (flow §6.3), so the plan names one owner for that fix. Use `getSelectedIds` only if you
need it; the report path uses `selectedReportIds` (`@/lib/table-report-selection`).

## Legacy path

Some modules still have a `exportCsv` mutation that calls `GET /export` with `visibleColumns`
and saves the blob with an inline anchor (`use.supplier.ts` → `exportCsv`). The supplier
button calls the report path when `onReport` is passed and the legacy mutation only as a
fallback. Do not add new callers of the legacy path.
