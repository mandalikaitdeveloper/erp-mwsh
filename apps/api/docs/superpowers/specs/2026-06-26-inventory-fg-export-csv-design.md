# Design: Inventory FG — Export CSV & Print to PDF

**Date:** 2026-06-26
**Branch:** `feature/inventory-fg-export`
**Scope:** `api/src/modules/application/inventory/fg/`

---

## 1. Context & Scope

Backend FG (Finish Goods) sudah selesai (CRUD, status, trash, import, sheet sync).
Module ini menambah **Export CSV** — satu-satunya perubahan BE. Print to PDF adalah **client-side** via `window.print()`, tidak ada endpoint BE baru.

### Out of scope

- Print to PDF — FE consume endpoint list/detail yang sudah ada, render via `window.print()`
- Bulk export per ID — export selalu mengikuti filter aktif (sama seperti list)
- Async export (BullMQ) — jumlah baris di-cap `EXPORT_MAX_ROWS = 50_000`, cukup sync

---

## 2. Ground Truth Codebase

> README di `_temp/inventory/fg/` adalah design doc lama. Implementasi aktual berbeda:

| Aspek              | Actual                                        |
| ------------------ | --------------------------------------------- |
| Identifier route   | `:slug` (string)                              |
| Relasi "type"      | `FinishGoodCategory` (field `category`)       |
| Relasi unit        | `Unit` (field `unit`)                         |
| Forecast param     | separate model `FinishGoodForecastParam`      |
| `size` di response | `number \| null` (raw angka, bukan `"60 ML"`) |
| Export CSV         | **belum ada** — ini yang didesain             |

---

## 3. Decisions

| #   | Keputusan               | Pilihan                                                                                   |
| --- | ----------------------- | ----------------------------------------------------------------------------------------- |
| 1   | PDF approach            | **B — client-side**, FE `window.print()`. Nol endpoint BE.                                |
| 2   | RBAC forecast di export | **A — respect** `inventory:fg-forecast:read`. Kolom forecast kosong kalau tak punya perm. |
| 3   | `visibleColumns`        | **Ya** — user pilih kolom via `?visibleColumns=code,name,size,...`                        |
| 4   | Kolom UID di export     | **Kosong** — round-trip via `code`, bukan slug                                            |

---

## 4. Schema Changes

### 4.1 `import/import.schema.ts` — tambah constants

Dua jenis kolom export:

- **Import-compatible** — header exact match `FG_IMPORT_HEADERS`, bisa di-reimport tanpa rename
- **Display-only** — tidak ada di import schema, tidak bisa di-reimport, hanya untuk referensi

```ts
// Display-only headers (tidak ada di FG_IMPORT_HEADERS, tidak bisa reimport)
export const EXPORT_DISPLAY_HEADERS = {
    status: "STATUS",
    updatedBy: "UPDATED BY",
} as const;

// Combined: import-compatible + display-only — urutan penting (import cols duluan)
export const EXPORT_ALL_HEADERS = {
    ...FG_IMPORT_HEADERS,
    ...EXPORT_DISPLAY_HEADERS,
} as const;

export const EXPORT_COLUMN_KEYS = Object.keys(EXPORT_ALL_HEADERS) as Array<
    keyof typeof EXPORT_ALL_HEADERS
>;
// ["uid","code","safety","name","category","gender","size","uom","distribution","zValue","leadTime","status","updatedBy"]
```

Round-trip note: untuk re-import, user harus `visibleColumns` ke import-compatible keys saja (exclude `status`, `updatedBy`). Kolom display-only diabaikan parser import karena tidak ada di `FG_IMPORT_HEADERS`.

### 4.2 `fg.schema.ts` — tambah field ke `QueryFGSchema`

```ts
visibleColumns: z.string().optional(),
// Format: comma-separated keys, contoh: "code,name,size,category"
// listHandler mengabaikan field ini; hanya exportCsvHandler yang menggunakannya
```

Tidak ada schema baru (Iron Law R005 — tetap 4 pairs). `QueryFGDTO` tetap satu, dipakai list + export.

---

## 5. Service

### 5.1 Refactor — ekstrak `buildFGWhere`

Helper private (tidak diexport) diekstrak dari `list()` agar dapat di-reuse oleh `exportCsv()`:

```ts
const buildFGWhere = (query: QueryFGDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    ...(query.status && { status: query.status as FGStatus }),
    ...(query.gender && { gender: query.gender as GENDER }),
    ...(query.category_id && { category_id: String(query.category_id) }),
    ...(query.size_id && { size_id: String(query.size_id) }),
    ...(query.unit_id && { unit_id: String(query.unit_id) }),
    ...(query.search && {
        name: { contains: String(query.search), mode: "insensitive" },
    }),
});
```

### 5.2 Fungsi baru `exportCsv`

```ts
export const EXPORT_MAX_ROWS = 50_000;

const FORECAST_KEYS = new Set(["distribution", "safety", "zValue", "leadTime"]);

export const exportCsv = async (
    query: QueryFGDTO,
    options: { includeForecast: boolean },
): Promise<Buffer> => {
    // 1. Resolve kolom
    const allKeys = [...EXPORT_COLUMN_KEYS]; // import-compatible + display-only
    const requestedKeys = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k) =>
                  allKeys.includes(k as keyof typeof EXPORT_ALL_HEADERS),
              )
        : allKeys;
    const allowedKeys = options.includeForecast
        ? requestedKeys
        : requestedKeys.filter((k) => !FORECAST_KEYS.has(k));

    // 2. Guard row count SEBELUM fetch
    const where = buildFGWhere(query);
    const total = await prisma.finishGood.count({ where });
    if (total > EXPORT_MAX_ROWS)
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${EXPORT_MAX_ROWS} baris.`,
        );

    // 3. Fetch semua (tanpa pagination)
    const items = await prisma.finishGood.findMany({
        where,
        include: {
            size: true,
            category: true,
            unit: true,
            forecast_param: true,
        },
        orderBy: { [query.sortBy ?? "updated_at"]: query.sortOrder ?? "desc" },
    });

    // 4. Build CSV via ExcelJS
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Finish Goods");
    sheet.columns = allowedKeys.map((key) => ({
        header: EXPORT_ALL_HEADERS[key as keyof typeof EXPORT_ALL_HEADERS],
        key,
        width: 20,
    }));

    items.forEach((fg) => {
        const row: Record<string, unknown> = {
            // Import-compatible columns (round-trip safe)
            uid: "", // selalu kosong
            code: fg.code,
            name: fg.name,
            category: fg.category?.name ?? "",
            gender: fg.gender, // UNISEX/MEN/WOMEN
            size: fg.size?.size ?? "", // raw number, bukan "60 ML"
            uom: fg.unit?.name ?? "",
            distribution:
                fg.forecast_param?.distribution_percentage.toNumber() ?? 0,
            safety: fg.forecast_param?.safety_percentage.toNumber() ?? 0,
            zValue: fg.forecast_param?.z_value.toNumber() ?? "",
            leadTime: fg.forecast_param?.lead_time ?? "",
            // Display-only columns (tidak bisa reimport)
            status: fg.status, // PENDING/ACTIVE/FAVOURITE
            updatedBy: fg.updated_by ?? "",
        };
        sheet.addRow(row);
    });

    return wb.csv.writeBuffer() as Promise<Buffer>;
};
```

**Round-trip notes (SOP `backend-export-csv`):**

- `size` = raw number (`60`), bukan `"60 ML"` — agar `z.number()` import schema tidak gagal
- `gender` = enum token (`UNISEX`, `MEN`, `WOMEN`) — sudah tersimpan begitu di DB
- `uid` = `""` — optional di `FGImportRowSchema`, aman untuk round-trip
- `status`, `updatedBy` = **display-only** — tidak ada di `FG_IMPORT_HEADERS`, diabaikan import parser saat re-import

---

## 6. Controller

Tambah satu handler baru di `fg.controller.ts`:

```ts
export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryFGDTO>(c, "query");
    const includeForecast = hasPerm(c, "inventory:fg-forecast:read");
    const buffer = await fgService.exportCsv(query, { includeForecast });
    return new Response(buffer as ArrayBuffer, {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="fg-export-${Date.now()}.csv"`,
        },
    });
};
```

- **Tidak ada `logActivity`** — GET handler (SOP: hanya mutating handler yang log)
- **Raw `Response`** bukan `sendSuccess` — file download, bukan JSON envelope
- `hasPerm` di controller (bukan service) — butuh Hono `Context`

---

## 7. Route

Tambah satu route di `fg.route.ts`, **wajib sebelum `/:slug`**:

```ts
fgRoute.get(
    "/export",
    requirePerm("inventory:fg:read"),
    validate("query", QueryFGSchema),
    exportCsvHandler,
);
```

Urutan registrasi setelah perubahan:

```
fgRoute.route("/sheet", sheetRoute)
fgRoute.route("/import", importRoute)
fgRoute.get("/", ...)                  // list
fgRoute.post("/", ...)                 // create
fgRoute.get("/export", ...)            // ← BARU
fgRoute.patch("/status/:slug", ...)
fgRoute.patch("/restore/:slug", ...)
fgRoute.delete("/clean", ...)
fgRoute.get("/:slug", ...)             // dynamic — tetap paling bawah
fgRoute.patch("/:slug", ...)
fgRoute.delete("/:slug", ...)
```

Permission: `inventory:fg:read` — reuse dari list, tidak perlu permission baru.

---

## 8. Error Catalog

| HTTP | Trigger                         | Pesan                                                               |
| ---- | ------------------------------- | ------------------------------------------------------------------- |
| 400  | Total baris > `EXPORT_MAX_ROWS` | `"Data terlalu besar (N baris). Gunakan filter. Maks 50000 baris."` |
| 401  | Tanpa Bearer                    | `"Bearer token required"`                                           |
| 403  | Account non-ACTIVE              | `"Account is not active"`                                           |

---

## 9. Testing

### Unit (`fg.service.test.ts`)

| Skenario                            | Assert                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------- |
| Happy path                          | return `Buffer`, 13 headers match `EXPORT_ALL_HEADERS` values                            |
| `visibleColumns=code,name`          | CSV hanya 2 kolom                                                                        |
| `visibleColumns=code,name,status`   | include display-only `STATUS`                                                            |
| `visibleColumns` berisi key invalid | key invalid dibuang, sisanya tetap                                                       |
| `includeForecast: false`            | kolom `DISTRIBUTION`, `SAFETY`, `Z VALUE`, `LEAD TIME` tidak ada                         |
| `includeForecast: true`             | 4 forecast kolom ada                                                                     |
| Total > `EXPORT_MAX_ROWS`           | throw `BadRequestError` 400                                                              |
| **Round-trip**                      | export → exclude display-only cols → parse CSV → `FGImportRowSchema.safeParse()` → valid |

### Integration (`fg.route.test.ts`)

| Skenario                                    | Assert                                         |
| ------------------------------------------- | ---------------------------------------------- |
| `GET /api/app/inventory/fg/export` + Bearer | `res.status === 200`, `Content-Type: text/csv` |
| Tanpa Bearer                                | `res.status === 401`                           |
| Account non-ACTIVE                          | `res.status === 403`                           |
| `?visibleColumns=code,name`                 | Header baris 1 CSV = `"CODE,NAME"`             |
| `?trash=true`                               | `where` filter jalan (mock count)              |

Auth token via `encryptAccess` dengan `TEST_SUPERADMIN_ID`.

---

## 10. Files Tersentuh

| File                                       | Perubahan                                                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------- |
| `fg/import/import.schema.ts`               | Tambah `EXPORT_DISPLAY_HEADERS`, `EXPORT_ALL_HEADERS`, `EXPORT_COLUMN_KEYS` export |
| `fg/fg.schema.ts`                          | Tambah `visibleColumns` ke `QueryFGSchema`                                         |
| `fg/fg.service.ts`                         | Ekstrak `buildFGWhere`; tambah `EXPORT_MAX_ROWS` + `exportCsv`                     |
| `fg/fg.controller.ts`                      | Tambah `exportCsvHandler`                                                          |
| `fg/fg.route.ts`                           | Tambah `GET /export` sebelum `/:slug`                                              |
| `src/test/inventory/fg/fg.service.test.ts` | Tambah describe block export                                                       |
| `src/test/inventory/fg/fg.route.test.ts`   | Tambah test cases export                                                           |

**Tidak ada:** migrasi DB, model baru, enum baru, BullMQ queue, `package.json` changes (`exceljs` sudah ada dari FG import pipeline).

---

## 11. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                 |
| ---------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | Yes      | `visibleColumns` ditambah ke `QueryFGSchema` existing. Tidak ada export schema terpisah. Tetap 4 pairs.                                                     |
| Mutation handler logActivity (R002)                              | N/A      | `exportCsvHandler` adalah GET — tidak log. Tidak ada mutating handler baru.                                                                                 |
| ≥2 mutations → $transaction (R003)                               | N/A      | `exportCsv` hanya read (`count` + `findMany`). Tidak ada mutasi.                                                                                            |
| Single mutation try/catch (R007)                                 | N/A      | Tidak ada mutasi di export.                                                                                                                                 |
| ApiResponse not c.json (R004)                                    | N/A      | Export return raw `Response` (file download). `sendSuccess` tidak tepat untuk binary.                                                                       |
| Route default export (R006)                                      | Yes      | `fgRoute` sudah `export default` — tidak berubah.                                                                                                           |
| DB-isolation — only service touches prisma (D1)                  | Yes      | `exportCsv` di service. Controller tidak menyentuh prisma.                                                                                                  |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes      | File baru tidak ada. Perubahan di layer yang sudah ada, arah import tetap: route → controller → service → schema.                                           |
| Index design (backend-database)                                  | N/A      | Tidak ada kolom baru di `where`/`orderBy`. `buildFGWhere` reuse kolom yang sudah terindex.                                                                  |
| Raw SQL safety (backend-service §B)                              | N/A      | Tidak ada raw SQL di export path. Semua via Prisma ORM.                                                                                                     |
| HTTP status codes (backend-controller-routes)                    | Yes      | 200 sync export; 400 row count exceeded; 401/403 dari middleware.                                                                                           |
| Type safety — no any (backend-type-safety)                       | Yes      | `allowedKeys` typed via `keyof typeof FG_IMPORT_HEADERS`; row typed `Record<string, unknown>`; ExcelJS buffer cast ke `Buffer`.                             |
| Testing — unit + integration (backend-testing)                   | Yes      | Unit: 7 skenario termasuk round-trip. Integration: 5 skenario termasuk auth gate.                                                                           |
| Import pipeline (backend-import-pipeline)                        | N/A      | Export sync, tidak ada queue.                                                                                                                               |
| Export CSV (backend-export-csv)                                  | Yes      | Default CSV; headers dari `FG_IMPORT_HEADERS` (round-trip); `text/csv; charset=utf-8`; `EXPORT_MAX_ROWS = 50_000` guard. `size` = raw number; enum = token. |
