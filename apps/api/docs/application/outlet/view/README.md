# Outlet Sales/BARDAT — Read-only JSON View

## 0. Meta

- Base: `/api/app/outlet`; source: `src/modules/application/outlet/view/`.
- Contract: `packages/shared/src/outlet/view/view.schema.ts`; BE re-export, FE direct import.
- Tests: `src/test/outlet/view/`; related upload regression: `src/test/outlet/upload/`.
- Storage: existing `OUTLET_JSON_STORAGE_DIR`; no new Prisma model/migration/env.
- UI: `/outlet/sales` and `/outlet/bardat`.

## 1. Scope

| Method | Path | Permission | Success |
| --- | --- | --- | --- |
| GET | `/sales/grid` | `outlet:sales:read` | 200 grid snapshot |
| GET | `/bardat/grid` | `outlet:bardat:read` | 200 grid snapshot |

Read-only. Upload remains the only write workflow. No edit/create/delete, export,
inventory sync, BARDAT Cycle or Safety Stock calculation.

## 2. Architecture and consistency

```mermaid
flowchart LR
    A[URL filters] --> B[Query validation and read permission]
    B --> C[One bounded file handle]
    C --> D[Same bytes: SHA-256 and validated rows]
    D --> E[Batch master names]
    E --> F[Filter then paginate FG and build sparse pivot]
    F --> G[Grid with total halaman]
```

File path is server-generated from kind and validated month/year:
`sales/YYYY-MM.json` or `bardat/YYYY-MM.json`. Atomic upload rename means a GET
sees a complete old or new snapshot. No file write, Redis reader cache or lock.
Response `Cache-Control: no-store`. Active reader cap 64 MiB accommodates worst-case
serialization of 50,000 valid rows (150 code UTF-16 units × 6 escaped bytes, plus
bounded keys/date/number overhead). Rows are limited to the shared upload max.

Master names are current, quantity is historical JSON. Deleted/inactive masters
remain visible; absent names are null, displayed as `Nama tidak tersedia`.

## 3. DTO/Schema

Canonical schema is linked above; Query/Response and supporting column/row/option
schemas each export a DTO. Request/Param N/A: no body/resource-param endpoint.
The verbatim canonical source follows below; update it when the source changes.

<!-- canonical-schema:start -->

```ts
import { z } from "zod";
import { zQueryNumber } from "../../lib/boundary.js";
import { OutletUploadKindSchema, OutletUploadRowSchema } from "../upload/upload.schema.js";

const optionalFilter = (max: number, label: string) => z.string().trim().max(max, `${label} maksimal ${max} karakter`).transform((value) => value || undefined).optional();
const quantity = z.number().finite("Quantity harus finite").nonnegative("Quantity tidak boleh negatif");
const stamp = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

export const QueryOutletViewSchema = z.object({
    month: zQueryNumber.pipe(z.number().int("Bulan harus bilangan bulat").min(1, "Bulan harus antara 1 dan 12").max(12, "Bulan harus antara 1 dan 12")),
    year: zQueryNumber.pipe(z.number().int("Tahun harus bilangan bulat").min(2000, "Tahun harus antara 2000 dan 2100").max(2100, "Tahun harus antara 2000 dan 2100")),
    page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1").max(Number.MAX_SAFE_INTEGER, "Halaman terlalu besar")).default(1),
    take: zQueryNumber.pipe(z.number().int("Jumlah per halaman harus bilangan bulat").min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
    date: OutletUploadRowSchema.shape.date.optional(),
    search: optionalFilter(100, "Pencarian"),
    outlet_code: optionalFilter(50, "Kode outlet"),
    product_code: optionalFilter(100, "Kode produk"),
}).superRefine((query, ctx) => {
    if (query.date && query.date.slice(0, 7) !== stamp(query.year, query.month)) {
        ctx.addIssue({ code: "custom", path: ["date"], message: "Tanggal harus sesuai bulan dan tahun yang dipilih" });
    }
});
export type QueryOutletViewDTO = z.infer<typeof QueryOutletViewSchema>;

export const OutletViewColumnSchema = z.object({
    key: z.string().min(1),
    outlet_code: OutletUploadRowSchema.shape.outlet_code,
    outlet_name: z.string().nullable(),
    date: OutletUploadRowSchema.shape.date,
});
export type OutletViewColumnDTO = z.infer<typeof OutletViewColumnSchema>;

export const OutletViewRowSchema = z.object({
    product_code: OutletUploadRowSchema.shape.product_code,
    product_name: z.string().nullable(),
    values: z.record(z.string(), quantity),
});
export type OutletViewRowDTO = z.infer<typeof OutletViewRowSchema>;

export const OutletViewOptionSchema = z.object({ code: z.string().min(1).max(100), name: z.string().nullable() });
export type OutletViewOptionDTO = z.infer<typeof OutletViewOptionSchema>;

export const ResponseOutletViewSchema = z.object({
    kind: OutletUploadKindSchema,
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    has_data: z.boolean(),
    revision: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
    columns: z.array(OutletViewColumnSchema),
    rows: z.array(OutletViewRowSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().min(1).max(100),
    query: QueryOutletViewSchema,
    page_column_totals: z.record(z.string(), quantity),
    filtered_total_quantity: quantity,
    outlet_options: z.array(OutletViewOptionSchema),
    product_options: z.array(OutletViewOptionSchema),
}).superRefine((data, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (data.has_data !== (data.revision !== null)) fail("Status file dan revision tidak konsisten");
    if (data.month !== data.query.month || data.year !== data.query.year || data.page !== data.query.page || data.take !== data.query.take) fail("Periode atau pagination tidak sesuai query");
    if (data.rows.length > data.take || data.rows.length > data.total) fail("Jumlah FG tidak sesuai pagination");
    if (!data.has_data && (data.total || data.columns.length || data.rows.length || data.filtered_total_quantity || data.outlet_options.length || data.product_options.length)) fail("Periode tanpa file harus kosong");
    const columns = new Set(data.columns.map((column) => column.key));
    if (columns.size !== data.columns.length) fail("Kolom duplikat");
    if (new Set(data.rows.map((row) => row.product_code)).size !== data.rows.length) fail("FG duplikat");
    for (const column of data.columns) {
        if (column.key !== JSON.stringify([column.outlet_code, column.date]) || column.date.slice(0, 7) !== stamp(data.year, data.month)) fail("Key kolom atau tanggal tidak sesuai periode");
    }
    for (const row of data.rows) {
        if (Object.keys(row.values).some((key) => !columns.has(key))) fail("Nilai mengacu kolom tidak tersedia");
    }
    const totalKeys = Object.keys(data.page_column_totals);
    if (totalKeys.length !== columns.size || totalKeys.some((key) => !columns.has(key))) fail("Total kolom tidak lengkap");
    for (const key of columns) {
        const sum = data.rows.reduce((total, row) => total + (row.values[key] ?? 0), 0);
        if (!Number.isFinite(sum) || sum !== data.page_column_totals[key]) fail("Total halaman tidak sesuai nilai FG");
    }
    for (const options of [data.outlet_options, data.product_options]) {
        if (new Set(options.map((option) => option.code)).size !== options.length) fail("Pilihan filter duplikat");
    }
});
export type ResponseOutletViewDTO = z.infer<typeof ResponseOutletViewSchema>;
```

<!-- canonical-schema:end -->

## 4. Routing/query/response

Auth is existing application PASETO Bearer + active-account gate. Both routes
explicitly require the kind-specific read key, independent from upload grants.
System Role bypass follows the shared RBAC implementation; non-system Roles
must receive new read permissions through normal Role permission management.

| Query | Constraint |
| --- | --- |
| month/year | Required, 1–12 / 2000–2100 |
| date | Optional valid YYYY-MM-DD, matching month/year |
| outlet_code/product_code | Optional exact trimmed code, <=50/100 characters |
| search | Optional case-insensitive code/name search, <=100 characters |
| page/take | Default 1/25; take <=100 |

Filters combine AND; search OR-matches four code/name fields. Empty text filters
normalize to absent. Filter before pagination. FG ordering code ascending; columns
outlet code then date ascending. No synthetic missing dates. Sparse missing cell
differs from explicit zero. Tuple keys are JSON-encoded to avoid delimiter collisions.

Envelope standard `{ status, data }`. Data: kind/month/year/has_data/revision,
columns, rows, total FG, page/take/query, page_column_totals,
filtered_total_quantity and full-period outlet_options/product_options.
Footer totals cover current FG page; filtered_total_quantity covers every filtered
record. Headers remain stable across pages. Out-of-range page returns empty rows;
UI corrects page. Missing file = 200 empty with null revision/has_data false;
valid file with zero filter matches = has_data true with non-null revision.

## 5. Database/index

Existing Outlet.code and FinishGood.code unique indexes support master lookups.
No ledger mutation or migration. Auth still uses existing active-account checks.
No Forecast ordering dependency. GET does not write activity logs.

## 6. Errors

Each Sales/BARDAT grid has an independent Redis sliding window: 30 requests per
60 seconds per trusted connection IP, after permission checks and before query
validation/file reads. Excess returns 429 `RATE_LIMIT_EXCEEDED`; requests become
available as the window expires, with no additional temporary block. Users behind
one proxy/NAT share its IP budget. This bounds repeated reads, but does not cache
snapshots or eliminate aggregate load from multiple IPs. Test-mode bypass is
disabled explicitly in the route regression to exercise the real Redis limiter.

| Status | Message/trigger |
| --- | --- |
| 401/403 | Existing auth/permission failure |
| 429 | `RATE_LIMIT_EXCEEDED`: grid request window exhausted |
| 422 | Invalid query; `Tanggal harus sesuai bulan dan tahun yang dipilih` |
| 502 | `Integritas file JSON aktif tidak valid`: malformed/empty/duplicate/wrong-period/invalid row |
| 502 | `Ukuran file JSON aktif tidak valid`: oversize/nonregular file |
| 502 | `Gagal membaca file JSON aktif`: read failure other than ENOENT |
| 502 | `Total quantity file JSON aktif tidak valid`: nonfinite aggregate |
| 502 | Existing storage configuration errors (upload helper retained) |

StorageError mapping is existing 502. No absolute paths, stack trace or raw host
errors are returned. Source rows are never silently skipped by the reader.

## 7. Testing

From API: `NODE_ENV=test bun test --serial --timeout 60000 src/test/outlet/view/ src/test/outlet/upload/`.
Use validated isolated test targets, exclusive DB/Redis slot and backups/restores
before this destructive test preload. Contract tests live in shared; FE tests
under `apps/web/src/test/outlet/view/`. Browser skipped explicitly by user.

## 8. Add-feature checklist

Shared contract/tests → service/snapshot tests → routes/RBAC → FE transport/query/
URL state → presentation → docs → security/quality reviews → scoped and full gates.
Run typecheck/check/tests/build as required; API tsc uses 4 GiB heap when needed.

## 9. References

- [Frontend integration](frontend-integration.md)
- [Upload contract](../upload/README.md)
- [Master Outlet](../README.md)
- [Authentication](../../../AUTH.md)
- [Error handling](../../../ERROR_HANDLING.md)
- [Conventions](../../../CONVENTIONS.md)
