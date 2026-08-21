# Design: Suppliers — Export CSV

**Date:** 2026-07-01
**Branch:** `feature/suppliers-export`
**Scope:** `api/src/modules/application/suppliers/`

---

## 1. Context & Scope

Suppliers module sudah selesai (CRUD, trash, restore, import BullMQ, fragrance sub-module).
Feature ini menambah **Export CSV** untuk dua path:

- `GET /suppliers/export` — regular suppliers (`is_fragrance: false`)
- `GET /suppliers/fragrance/export` — fragrance suppliers (`is_fragrance: true`)

### Out of scope

- Async export (BullMQ) — `SUPPLIER_EXPORT_MAX_ROWS = 50_000` cukup sync untuk flat schema
- Export sub-module (`export/` folder) — export adalah single GET; FG precedent inline di parent files
- Fragrance export sekaligus regular dalam satu file — `trash` vs non-trash sudah terpisah via query param
- `visibleColumns` permission gate — supplier tidak punya RBAC-gated columns (beda FG yang punya forecast)

---

## 2. Decisions

| #   | Keputusan          | Pilihan                                                                                                      |
| --- | ------------------ | ------------------------------------------------------------------------------------------------------------ |
| 1   | Sub-module export? | **Tidak** — inline di parent files, FG precedent, single GET endpoint                                        |
| 2   | Scope fragrance    | **Ya** — tambah `/suppliers/fragrance/export` dalam feature yang sama                                        |
| 3   | Filter `trash`     | **Ikuti `QuerySupplierSchema`** — `?trash=true` = export trashed, default = active. Tidak dicampur satu file |
| 4   | Permission         | `supplier:read` untuk regular; `supplier:fragrance:read` untuk fragrance                                     |
| 5   | `visibleColumns`   | **Ya** — `?visibleColumns=slug,code,name,...` kontrol kolom CSV. No permission gate                          |
| 6   | DB migration       | **Tidak perlu** — semua composite indexes sudah ada                                                          |

---

## 3. Schema Changes

### 3.1 `supplier.schema.ts` — tambah `visibleColumns`

```ts
export const QuerySupplierSchema = z.object({
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: z.boolean().default(false).optional(),
    visibleColumns: z.string().optional(), // NEW — comma-separated column keys untuk export
});
export type QuerySupplierDTO = z.input<typeof QuerySupplierSchema>;
```

`QueryFragranceSchema` di `fragrance/fragrance.schema.ts` re-export dari sini → otomatis dapat `visibleColumns`. Tidak perlu ubah file fragrance schema.

### 3.2 `import/import.schema.ts` — tambah export constants

Single source of truth untuk header round-trip dan export config:

```ts
// Display-only — tidak ada di SupplierImportRowSchema, tidak bisa re-import
export const SUPPLIER_EXPORT_DISPLAY_HEADERS = {
    updated_by: "UPDATED BY",
    created_at: "CREATED AT",
    updated_at: "UPDATED AT",
} as const;

// Gabungan import headers + display-only headers
export const SUPPLIER_EXPORT_ALL_HEADERS = {
    ...SUPPLIER_IMPORT_HEADERS, // SLUG, CODE, NAME, COUNTRY, PHONE, CURRENCY, SOURCE, ADDRESS
    ...SUPPLIER_EXPORT_DISPLAY_HEADERS, // UPDATED BY, CREATED AT, UPDATED AT
} as const;

// reason: Object.keys() widens to string[]; cast aman — SUPPLIER_EXPORT_ALL_HEADERS adalah as-const object
export const SUPPLIER_EXPORT_COLUMN_KEYS = Object.keys(
    SUPPLIER_EXPORT_ALL_HEADERS,
) as Array<keyof typeof SUPPLIER_EXPORT_ALL_HEADERS>;

// Centralised cap — satu tempat, diimport oleh kedua service
export const SUPPLIER_EXPORT_MAX_ROWS = 50_000;
```

**Total: 11 kolom**

| Key          | Header     | Round-trip safe?                                 |
| ------------ | ---------- | ------------------------------------------------ |
| `slug`       | SLUG       | ✅ dipakai import untuk identify existing record |
| `code`       | CODE       | ✅                                               |
| `name`       | NAME       | ✅                                               |
| `country`    | COUNTRY    | ✅                                               |
| `phone`      | PHONE      | ✅                                               |
| `currency`   | CURRENCY   | ✅ enum token: IDR/USD/CNY/EUR                   |
| `source`     | SOURCE     | ✅ enum token: LOCAL/IMPORT                      |
| `addresses`  | ADDRESS    | ✅                                               |
| `updated_by` | UPDATED BY | ❌ display-only                                  |
| `created_at` | CREATED AT | ❌ display-only                                  |
| `updated_at` | UPDATED AT | ❌ display-only                                  |

---

## 4. Service Layer

### 4.1 `supplier.service.ts` — tambah `exportCsv`

```ts
import ExcelJS from "exceljs";
import {
    SUPPLIER_EXPORT_ALL_HEADERS,
    SUPPLIER_EXPORT_COLUMN_KEYS,
    SUPPLIER_EXPORT_MAX_ROWS,
} from "./import/import.schema.js";

export const exportCsv = async (query: QuerySupplierDTO): Promise<Buffer> => {
    const allKeys = [...SUPPLIER_EXPORT_COLUMN_KEYS];
    const allowedKeys = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k): k is keyof typeof SUPPLIER_EXPORT_ALL_HEADERS =>
                  Object.hasOwn(SUPPLIER_EXPORT_ALL_HEADERS, k),
              )
        : allKeys;

    const where: Prisma.SupplierWhereInput = {
        is_fragrance: false,
        deleted_at: query.trash ? { not: null } : null,
        ...(query.search && {
            OR: [
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
                { country: { contains: query.search, mode: "insensitive" } },
                { phone: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const total = await prisma.supplier.count({ where });
    if (total > SUPPLIER_EXPORT_MAX_ROWS)
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${SUPPLIER_EXPORT_MAX_ROWS} baris.`,
        );

    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.SupplierOrderByWithRelationInput = {
        [sortBy]: sortOrder,
    };

    const items = await prisma.supplier.findMany({ where, orderBy });

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Suppliers");
    sheet.columns = allowedKeys.map((key) => ({
        header: SUPPLIER_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));

    items.forEach((row) => {
        sheet.addRow({
            slug: row.slug,
            code: row.code,
            name: row.name,
            country: row.country ?? "",
            phone: row.phone ?? "",
            currency: row.currency,
            source: row.source,
            addresses: row.addresses ?? "",
            updated_by: row.updated_by ?? "",
            created_at: row.created_at.toISOString(),
            updated_at: row.updated_at.toISOString(),
        });
    });

    // reason: ExcelJS types declare writeBuffer() → CsvStream, tapi runtime value adalah Buffer
    return wb.csv.writeBuffer() as unknown as Promise<Buffer>;
};
```

### 4.2 `fragrance/fragrance.service.ts` — tambah `exportCsv`

Identik dengan 4.1. Satu-satunya perbedaan:

```ts
import {
    SUPPLIER_EXPORT_ALL_HEADERS,
    SUPPLIER_EXPORT_COLUMN_KEYS,
    SUPPLIER_EXPORT_MAX_ROWS,
} from "../import/import.schema.js"; // path satu level naik

// where:
const where: Prisma.SupplierWhereInput = {
    is_fragrance: true, // ← satu-satunya perbedaan dari supplier.service.ts
    // ... rest identik
};
```

> **Intentional duplication:** fragrance service self-contained per arsitektur (S1 — no cross-feature service import). Jika limit atau logic berubah, ubah di kedua file.

**Anti-bug checklist service:**

| Bug                  | Status                                                                 |
| -------------------- | ---------------------------------------------------------------------- |
| N+1                  | ✅ Single `findMany` — flat schema, zero includes                      |
| TOCTOU               | ✅ N/A — read-only                                                     |
| Counter race         | ✅ N/A — read-only                                                     |
| Cross-table mutation | ✅ N/A — read-only                                                     |
| Floating promise     | ✅ Pipeline sync setelah DB calls                                      |
| Serial await         | ✅ count → check → findMany sequential by design (guard sebelum fetch) |

---

## 5. Controller Layer

### 5.1 `supplier.controller.ts` — tambah `exportHandler`

```ts
export const exportHandler = async (c: Context) => {
    const query = getValidated<QuerySupplierDTO>(c, "query");
    const buffer = await supplierService.exportCsv(query);
    // reason: Buffer structurally compatible dengan BodyInit tapi TypeScript requires explicit cast
    return new Response(buffer as unknown as BodyInit, {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="suppliers-export-${Date.now()}.csv"`,
        },
    });
};
```

### 5.2 `fragrance/fragrance.controller.ts` — tambah `exportHandler`

```ts
export const exportHandler = async (c: Context) => {
    const query = getValidated<QueryFragranceDTO>(c, "query");
    const buffer = await fragranceService.exportCsv(query);
    // reason: Buffer structurally compatible dengan BodyInit tapi TypeScript requires explicit cast
    return new Response(buffer as unknown as BodyInit, {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="suppliers-fragrance-export-${Date.now()}.csv"`,
        },
    });
};
```

**Rules:**

- GET export → **tidak ada `logActivity`** (SOP R002: GET never logged)
- **Tidak ada `actorEmail`** — read-only
- **Tidak ada `sendSuccess`** — binary CSV bukan JSON; `new Response()` adalah exception yang benar dari R004 (`c.json()` yang dilarang, bukan `new Response()`)
- **Tidak ada `hasPerm`** — tidak ada RBAC-gated columns di suppliers

---

## 6. Route Layer

### 6.1 `supplier.route.ts` — tambah `GET /export`

```ts
// Setelah /trash/clean, SEBELUM dynamic /:slug
supplierRoute.get(
    "/export",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema.omit({ page: true, take: true })),
    exportHandler,
);
```

Route order final (top-down, Hono first-match):

```
GET    /                  list
POST   /                  create
DELETE /trash/clean       cleanTrash  (static — harus sebelum /:slug)
GET    /export            exportCsv   (static — harus sebelum /:slug) ← NEW
GET    /:slug             detail
PUT    /:slug             update
DELETE /:slug             softDelete
POST   /:slug/restore     restore
```

### 6.2 `fragrance/fragrance.route.ts` — tambah `GET /export`

```ts
fragranceRoute.get(
    "/export",
    requirePerm("supplier:fragrance:read"),
    validate("query", QueryFragranceSchema.omit({ page: true, take: true })),
    exportHandler,
);
```

Route order final:

```
GET    /                  list
POST   /                  create
DELETE /trash/clean       cleanTrash  (static)
GET    /export            exportCsv   (static) ← NEW
route  /import            fragImportRoute
GET    /:slug             detail
PUT    /:slug             update
DELETE /:slug             softDelete
POST   /:slug/restore     restore
```

> **Catatan `.omit({ page, take })`:** diterapkan di route (consumer), bukan di schema file. Iron Law terpenuhi. Controller masih `getValidated<QuerySupplierDTO>` — compatible karena `page`/`take` optional di DTO.

---

## 7. Security Review

| Check                                                                 | Status |
| --------------------------------------------------------------------- | ------ |
| Setiap route punya `requirePerm`                                      | ✅     |
| `sortBy` dari `z.enum(SUPPLIER_SORT_KEYS)` — tidak `z.string()`       | ✅     |
| `visibleColumns` difilter `Object.hasOwn` — whitelist, tidak masuk DB | ✅     |
| No raw SQL                                                            | ✅     |
| Response tidak expose PII beyond yang ada di list endpoint            | ✅     |
| `deleted_at` tidak di-export                                          | ✅     |
| No file upload surface                                                | ✅ N/A |
| No BullMQ queue                                                       | ✅ N/A |

---

## 8. Testing Plan

### Unit — `src/test/suppliers/supplier.service.test.ts`

| Test case                       | Assert                                               |
| ------------------------------- | ---------------------------------------------------- |
| Happy path — active suppliers   | `buffer instanceof Buffer`                           |
| `count > EXPORT_MAX_ROWS`       | `rejects.toThrow(BadRequestError)`                   |
| `visibleColumns=slug,code,name` | CSV header punya SLUG,CODE,NAME; tidak punya COUNTRY |
| Unknown key di `visibleColumns` | Key dibuang; tidak ada di CSV output                 |
| `trash=true`                    | `where.deleted_at = { not: null }`                   |
| Search filter                   | `where.OR` berisi `contains`                         |

Fragrance unit test identik — assert `where.is_fragrance = true`.

### Integration — `src/test/suppliers/supplier.routes.test.ts`

| Test case                                     | Assert                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------- |
| `GET /api/app/suppliers/export` 200           | `res.status === 200`, `Content-Type: text/csv`                                  |
| `GET /api/app/suppliers/export` 400 limit     | `res.status === 400` (count mock > 50_000)                                      |
| `GET /api/app/suppliers/fragrance/export` 200 | `res.status === 200`, `Content-Type: text/csv`                                  |
| Round-trip regular                            | parse CSV via ExcelJS → `SupplierImportRowSchema.safeParse()` → `success: true` |
| Round-trip fragrance                          | parse CSV via ExcelJS → `SupplierImportRowSchema.safeParse()` → `success: true` |

**Round-trip parser (gunakan ExcelJS bukan split):**

```ts
import { Readable } from "node:stream";

const buffer = Buffer.from(await res.arrayBuffer());
const wb2 = new ExcelJS.Workbook();
await wb2.csv.read(Readable.from(buffer));
const sheet = wb2.getWorksheet(1)!;
const headers = (sheet.getRow(1).values as string[]).filter(Boolean);
const values = (sheet.getRow(2).values as string[]).filter(Boolean);
const row = Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
expect(SupplierImportRowSchema.safeParse(row).success).toBe(true);
```

### Pre-commit Checklist (tambahan SOP export-csv)

- [ ] `rtk tsc --noEmit` green
- [ ] `bun test` green termasuk round-trip
- [ ] Buka hasil CSV di Excel macOS — verify BOM + karakter aksen di `name`/`country`/`addresses`

---

## 9. Files Changed

| File                                          | Change                                                                                                                             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `supplier.schema.ts`                          | Tambah `visibleColumns` ke `QuerySupplierSchema`                                                                                   |
| `import/import.schema.ts`                     | Tambah `SUPPLIER_EXPORT_DISPLAY_HEADERS`, `SUPPLIER_EXPORT_ALL_HEADERS`, `SUPPLIER_EXPORT_COLUMN_KEYS`, `SUPPLIER_EXPORT_MAX_ROWS` |
| `supplier.service.ts`                         | Tambah `exportCsv(query)` + import ExcelJS + import constants                                                                      |
| `supplier.controller.ts`                      | Tambah `exportHandler`                                                                                                             |
| `supplier.route.ts`                           | Tambah `GET /export` sebelum `/:slug`                                                                                              |
| `fragrance/fragrance.service.ts`              | Tambah `exportCsv(query)` + import ExcelJS + import constants                                                                      |
| `fragrance/fragrance.controller.ts`           | Tambah `exportHandler`                                                                                                             |
| `fragrance/fragrance.route.ts`                | Tambah `GET /export` sebelum `/:slug`                                                                                              |
| `src/test/suppliers/supplier.service.test.ts` | Unit tests `exportCsv` (6 cases)                                                                                                   |
| `src/test/suppliers/supplier.routes.test.ts`  | Integration + round-trip tests (5 cases)                                                                                           |

**Total: 10 file changes. Zero new files. Zero DB migration.**

---

## 10. SOP Compliance

| Rule (ID)                                                        | Applies?        | Cara design satisfies                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | Yes             | `visibleColumns` ditambah ke base `QuerySupplierSchema` (bukan derived). Constants bukan schema — Iron Law tidak berlaku. 4-pair utuh.                                                                                                                                          |
| Mutation handler logActivity (R002)                              | N/A             | GET export — SOP explicit: GET never logged                                                                                                                                                                                                                                     |
| ≥2 mutations → `$transaction` (R003)                             | N/A             | Read-only, zero mutations                                                                                                                                                                                                                                                       |
| Single mutation try/catch (R007)                                 | N/A             | Read-only                                                                                                                                                                                                                                                                       |
| ApiResponse not c.json (R004)                                    | N/A (exception) | `new Response(buffer, ...)` untuk binary CSV. R004 melarang `c.json()`. FG precedent identik.                                                                                                                                                                                   |
| Route default export (R006)                                      | Yes             | Existing `export default` tidak berubah di kedua route files                                                                                                                                                                                                                    |
| DB-isolation only service touches prisma (D1)                    | Yes             | `exportCsv` di service layer; controller tidak import prisma                                                                                                                                                                                                                    |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes             | `import/import.schema.ts` adalah sibling sub-module dalam feature yang sama. Zero cross-feature import. Zero cycles. Layer direction: route → controller → service → schema terjaga.                                                                                            |
| Index design (backend-database)                                  | N/A             | Zero kolom baru. Composite indexes `[is_fragrance, deleted_at, updated_at/name/country/created_at]` sudah ada di Prisma schema.                                                                                                                                                 |
| Raw SQL safety (backend-service §B)                              | N/A             | Prisma ORM only — tidak ada `$queryRaw`                                                                                                                                                                                                                                         |
| HTTP status codes                                                | Yes             | 200 success; 400 limit exceeded via `BadRequestError` → global error handler                                                                                                                                                                                                    |
| Type safety — no any (backend-type-safety)                       | Yes             | `Object.hasOwn` type guard (zero cast untuk `visibleColumns`); `Prisma.SupplierOrderByWithRelationInput` explicit; `Prisma.SupplierWhereInput` explicit; kedua `as unknown as X` punya `// reason:` comment; `SUPPLIER_EXPORT_COLUMN_KEYS` cast punya `// reason:`              |
| Testing — unit + integration (backend-testing)                   | Yes             | 6 unit cases + 5 integration cases; round-trip via ExcelJS re-read (bukan fragile `split(",")`)                                                                                                                                                                                 |
| Import pipeline (backend-import-pipeline)                        | N/A             | Sync export, no BullMQ/Redis                                                                                                                                                                                                                                                    |
| Export CSV (backend-export-csv)                                  | Yes             | ExcelJS `csv.writeBuffer()`; `SUPPLIER_IMPORT_HEADERS` single source of truth (round-trip); display-only di `SUPPLIER_EXPORT_DISPLAY_HEADERS`; `text/csv; charset=utf-8`; `SUPPLIER_EXPORT_MAX_ROWS = 50_000`; round-trip test required; BOM verified pre-commit di Excel macOS |
