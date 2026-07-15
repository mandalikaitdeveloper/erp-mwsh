# Module: Inventory / Monitoring / RM Stock / Import

> **Status:** 🟢 **BE SELESAI (v1).** Kode di `api/src/modules/application/inventory/monitoring/rm/stock/import/` (route/controller/service/queue/worker/bulk) + worker `src/worker.ts` (`createRMStockImportWorker`) + reuse infra (`lib/get.file.ts`/`csv.ts`/`excel.ts`/`utils/import.cache.ts`, `config/queue.ts`) + test `api/src/test/inventory/monitoring/rm/stock/import/` (23 test hijau: 7 bulk + 7 service + 6 route + 3 worker, `tsc` bersih). Pipeline **async (BullMQ + Redis)**, di-mount `stock.route.ts` via `stockRoute.route("/import", importRoute)`. **FE belum** → `frontend-dev-flow`. Spec: [`../../../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md`](../../../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md). Referensi porting: `api_temp/src/module/application/rawmat/stock/import/`.

**Base path**: `/api/app/inventory/monitoring/rm/stock/import` (mount: `rm/stock/stock.route.ts` → `stockRoute.route("/import", importRoute)`)
**Source**: `api/src/modules/application/inventory/monitoring/rm/stock/import/`
**Worker**: `api/src/worker.ts` → `createRMStockImportWorker()` (proses `bun src/worker.ts`)
**Tests**: `api/src/test/inventory/monitoring/rm/stock/import/{bulk,service,route,worker}.test.ts`
**Prisma model**: `RMStock`, `StockMovement (entity_type=RM)`, `RawMaterial` (lookup, plus `unit_raw_material`/`raw_mat_category` untuk preview meta), `StockLocation`+`Warehouse` (location validation)

Import massal **stok RM awal** per gudang RM dari file **CSV/XLSX**. Semantik **SET (replace)**: qty di-overwrite ke nilai dari file, satu `StockMovement` (IN/OUT) di-rekam per row dengan delta != 0. Use case utama: stock opname / initial stock seeding. **Decimal qty supported** (RM bisa pakai satuan KG dengan presisi 2 desimal).

> **Catatan khusus (baca sebelum integrasi):**
>
> 1. **SET, bukan ADD.** Qty di file = qty final di stok lokasi tersebut.
> 2. **Async.** `execute` mengembalikan **202** + `jobId`; hasil via polling `GET /status/:id`.
> 3. **Redis cache + ganda lock.** Preview di Redis (`rm:stock:import:<id>`, TTL 300s/30m). Lock NX per `import_id` (60s) di service + per `location_id` (120s) di worker.
> 4. **`location_id` di execute (1 lokasi per import).** Tidak ada kolom lokasi di file. Validasi: `kind="WAREHOUSE" + warehouse_type="RAW_MATERIAL"` **only**. FG warehouse / OUTLET / lokasi terhapus tolak 400/404.
> 5. **SELECT FOR UPDATE.** Bulk apply membaca current qty dengan row-lock di dalam `$transaction` → guard race vs `POST /stock/adjust` manual.
> 6. **Dedup last wins.** `BARCODE` muncul dua kali → nilai terakhir dipakai.
> 7. **Decimal qty.** `RMStock.qty = Decimal(18,2)`. Zod schema **tidak** pakai `.int()` — `12.5` valid; negative tolak.
> 8. **Auth:** request endpoint protected (Bearer + ACTIVE). Worker tanpa context → tidak `logActivity` per-baris; `execute` mencatat enqueue.

---

## 1. Scope & Fitur

| Fitur             | Endpoint                                                               | Catatan                                                                                          |
| :---------------- | :--------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- |
| Preview upload    | `POST /api/app/inventory/monitoring/rm/stock/import/preview`           | multipart CSV/XLSX → parse + validasi master → cache → **201** `{import_id,total,valid,invalid}` |
| Ambil preview     | `GET /api/app/inventory/monitoring/rm/stock/import/preview/:import_id` | rows ter-cache + meta (`name`, `unit`, `category`) untuk ditinjau (+ errors per baris)           |
| Execute (enqueue) | `POST /api/app/inventory/monitoring/rm/stock/import/execute`           | `{import_id, location_id}` → validate WH RM → lock + enqueue BullMQ → **202**                    |
| Status job        | `GET /api/app/inventory/monitoring/rm/stock/import/status/:import_id`  | state/progress (+ result `{applied,unchanged,skipped,warnings}`/failedReason)                    |

### Out of scope

- **Mode ADD (delta).** Hanya SET.
- **Multi-lokasi dalam 1 file.** Satu execute = satu `location_id`.
- **OUTLET location.** RM hanya di gudang RM.
- **Template download** — FE generate dari `RM_STOCK_IMPORT_HEADERS`.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌─ stock.route.ts → stockRoute.route("/import", importRoute) ────────────┐
│  gate authMiddleware + requireActive diwarisi                          │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ import.route.ts ─────────────────────────────────────────────────────┐
│  POST /preview · GET /preview/:id · POST /execute · GET /status/:id    │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ import.controller.ts ────────────────────────────────────────────────┐
│  GetUploadedFile(c) → ParseCSV / ParseXLSX → importService.*           │
│  preview→201 · execute→202 · status/getPreview→200                     │
│  logActivity(c, "CREATE", "Import RM stock #<id> → location#<id>")     │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ import.service.ts ───────────────────────────────────────────────────┐
│  preview: parseRow (Zod) → batch lookup rawMaterial.barcode            │
│           (include unit_raw_material + raw_mat_category)              │
│           → ImportCacheService.save (Redis 300s)                       │
│  execute: NX lock (60s) → validate cache + location_id (WH RM only)   │
│           → enqueueRMStockImport(BullMQ)                              │
│  status:  job.getState + getReturnValue (release lock di terminal)     │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ queue/rm-stock-import.worker.ts ─────────────────────────────────────┐
│  processRMStockImportJob: extend cache TTL → location lock NX (120s)  │
│  → applyRMStockImport → remove cache + release locks                  │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ bulk/rm-stock.bulk.ts ───────────────────────────────────────────────┐
│  $transaction:                                                         │
│   1. findMany RawMaterial WHERE barcode IN (...) AND deleted=null     │
│   2. dedup by barcode (last wins) → Map<barcode, qty>                 │
│   3. SELECT qty FROM rm_stocks WHERE (rm_id, location_id) FOR UPDATE  │
│      (qty cast Decimal → Number untuk arithmetic delta)               │
│   4. compute delta per row → push movement (skip if delta==0)         │
│   5. createMany StockMovement (qty Decimal preserved)                 │
│   6. raw unnest+ON CONFLICT upsert rm_stocks (decimal[] array)        │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
              Prisma → PostgreSQL
```

### Mermaid: full lifecycle

Identik FG ([`../../../fg/stock/import/README.md §2`](../../../fg/stock/import/README.md#mermaid-full-lifecycle)) — substitusi:

- header `BARCODE` (bukan `FG CODE`)
- lookup `prisma.rawMaterial` (bukan `finishGood`)
- preview row include `unit`+`category` (bukan hanya `name`)
- validation `kind="WAREHOUSE" + warehouse_type="RAW_MATERIAL"` only (tolak OUTLET)
- upsert tabel `rm_stocks` (qty `decimal[]`)
- entity_type `"RM"` di StockMovement

---

## 3. DTO / Schema (SSOT)

**Source**: `api/src/modules/application/inventory/monitoring/rm/stock/import/import.schema.ts`.

### 3.1 Header file CSV/XLSX

```ts
export const RM_STOCK_IMPORT_HEADERS = {
    barcode: "BARCODE",
    qty: "CURRENT STOCK",
} as const;
```

CSV header line: `BARCODE,CURRENT STOCK`.

### 3.2 `RMStockImportRowSchema` (per-row parse)

```ts
const sanitizeNumber = (val: unknown): number => {
    if (val === "" || val === null || val === undefined) return 0;
    if (typeof val === "number") return val;
    if (typeof val === "string") {
        const cleaned = val.replace(/[,\s]/g, "").trim();
        const num = Number(cleaned);
        return Number.isNaN(num) ? 0 : num;
    }
    return Number(val);
};

// RMStock.qty = Decimal(18,2) → tidak pakai .int().
export const RMStockImportRowSchema = z.object({
    [RM_STOCK_IMPORT_HEADERS.barcode]: z
        .string()
        .min(1, "Barcode wajib diisi")
        .max(50),
    [RM_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0, "Qty harus >= 0"),
    ),
});
```

| Field (header)  | Tipe Zod                                           | Required | Constraint       | Catatan                                                                        |
| :-------------- | :------------------------------------------------- | :------- | :--------------- | :----------------------------------------------------------------------------- |
| `BARCODE`       | `z.string()`                                       | ✅       | min 1, max 50    | Match `RawMaterial.barcode` (`@unique`, nullable di DB tapi import tolak null) |
| `CURRENT STOCK` | `z.preprocess(sanitize, z.coerce.number().min(0))` | ✅       | ≥ 0 (decimal OK) | `12.5` valid; presisi disimpan ke `Decimal(18,2)`                              |

### 3.3 `RequestExecuteRMStockImportSchema`

```ts
export const RequestExecuteRMStockImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    location_id: z.number().int().positive(),
});

export type RequestExecuteRMStockImportDTO = z.infer<
    typeof RequestExecuteRMStockImportSchema
>;
```

| Field         | Tipe                  | Required | Catatan                                                                              |
| :------------ | :-------------------- | :------- | :----------------------------------------------------------------------------------- |
| `import_id`   | `string` (UUID v4)    | ✅       | Dari response `/preview`.                                                            |
| `location_id` | `number` int positive | ✅       | StockLocation aktif, kind=WAREHOUSE + warehouse_type=RAW_MATERIAL. Selain itu → 400. |

### 3.4 `RMStockImportPreviewDTO` (item dalam `rows[]` response `GET /preview/:id`)

```ts
export type RMStockImportPreviewDTO = {
    barcode: string;
    name: string; // dari RawMaterial.name; "" kalau master miss
    category: string | null; // raw_mat_category?.name ?? null
    unit: string; // unit_raw_material.name; "" kalau master miss
    qty: number;
    errors: string[]; // [] kalau valid
};
```

### 3.5 `ResponseRMStockImportDTO` / `ResponseEnqueueRMStockImportDTO` / `RMStockImportJobResult` / `ResponseRMStockImportStatusDTO`

Identik FG ([`../../../fg/stock/import/README.md §3.5-3.8`](../../../fg/stock/import/README.md#35-responsefgstockimportdto-response-post-preview)) dengan substitusi `FG` → `RM`. `JobResult.applied/unchanged/skipped/warnings` semantic sama. State BullMQ sama 8 enum.

---

## 4. Routing

Semua endpoint terproteksi `authMiddleware + requireActive`.

| #   | Method | Path                  | Body / Param                        | Status  | Error utama                       |
| :-- | :----- | :-------------------- | :---------------------------------- | :-----: | :-------------------------------- |
| 1   | POST   | `/preview`            | multipart `file` (CSV/XLSX)         | **201** | 400 (bad file), 413 (>5000 baris) |
| 2   | GET    | `/preview/:import_id` | param                               | **200** | 404                               |
| 3   | POST   | `/execute`            | `RequestExecuteRMStockImportSchema` | **202** | 400/404/409                       |
| 4   | GET    | `/status/:import_id`  | param                               | **200** | 404                               |

> Response envelope → [`../../../../../../CONVENTIONS.md`](../../../../../../CONVENTIONS.md). Error → [`../../../../../../ERROR_HANDLING.md`](../../../../../../ERROR_HANDLING.md).

---

## 5. Database / Index

Reuse model existing:

```prisma
model RMStock {
  id          Int      @id @default(autoincrement())
  rm_id       Int
  location_id Int
  qty         Decimal  @default(0) @db.Decimal(18, 2)
  updated_at  DateTime @updatedAt

  rm       RawMaterial   @relation(fields: [rm_id], references: [id], onDelete: Cascade)
  location StockLocation @relation(fields: [location_id], references: [id], onDelete: Cascade)

  @@unique([rm_id, location_id])
  @@index([location_id])
  @@index([rm_id])
  @@map("rm_stocks")
}
```

`StockMovement` shared dengan FG ([`../../../fg/stock/import/README.md §5`](../../../fg/stock/import/README.md#5-database--index)).

**Raw SQL bulk upsert:**

```sql
INSERT INTO "rm_stocks" (rm_id, location_id, qty, updated_at)
SELECT unnest($1::int[]), $2::int, unnest($3::decimal[]), now() AT TIME ZONE 'UTC'
ON CONFLICT (rm_id, location_id) DO UPDATE SET
    qty = EXCLUDED.qty,
    updated_at = now() AT TIME ZONE 'UTC';
```

Cast `decimal[]` (bukan `int[]`) — kunci preservasi presisi.

Tidak ada migration baru.

---

## 6. Error catalog

Sama struktur dengan FG ([`../../../fg/stock/import/README.md §6`](../../../fg/stock/import/README.md#6-error-catalog)), dengan substitusi:

| HTTP | Pesan                | Trigger                                                                                        | Sumber                  |
| :--- | :------------------- | :--------------------------------------------------------------------------------------------- | :---------------------- |
| 400  | `Lokasi bukan WH RM` | `location.kind !== "WAREHOUSE" \|\| warehouse_type !== "RAW_MATERIAL"` (termasuk OUTLET tolak) | `import.service.ts:188` |

Lainnya identik (400 file invalid, 400 session expired, 400 valid=0, 404 location, 404 job, 404 preview, 409 lock, 413 max rows).

---

## 7. Testing

**Lokasi:** `api/src/test/inventory/monitoring/rm/stock/import/`

| File              | Test | Suite                                                                                                                     |
| :---------------- | :--: | :------------------------------------------------------------------------------------------------------------------------ |
| `bulk.test.ts`    |  7   | `applyRMStockImport` — SET decimal preserve, delta=0, OUT, missing, dedup, no-stock upsert, empty input                   |
| `service.test.ts` |  7   | `preview` + meta, `getPreview` 404, `execute` location validation (404/400 FG/400 OUTLET), enqueue, 409 lock, valid=0 400 |
| `route.test.ts`   |  6   | HTTP via `app.request()`: 401, 201 preview decimal, 202 execute, 400 validation, 200 getPreview                           |
| `worker.test.ts`  |  3   | `processRMStockImportJob` — e2e decimal, round-trip, invalid-only throws                                                  |

**Perintah:** `rtk bun test src/test/inventory/monitoring/rm/stock/import/` — 23 tests, ~1s.

---

## 8. Checklist tambah fitur / perubahan

Sama dengan FG ([`../../../fg/stock/import/README.md §8`](../../../fg/stock/import/README.md#8-checklist-tambah-fitur--perubahan)).

---

## 9. Activity log

`POST /execute` sukses men-trigger:

```ts
{
  activity:    "CREATE",
  description: `Import RM stock #<import_id> → location#<location_id>`,
  email:       <user.email>,
}
```

---

## 10. Referensi silang

- Konvensi global: [`../../../../../../CONVENTIONS.md`](../../../../../../CONVENTIONS.md) · [`../../../../../../ERROR_HANDLING.md`](../../../../../../ERROR_HANDLING.md) · [`../../../../../../AUTH.md`](../../../../../../AUTH.md) · [`../../../../../../DATABASE.md`](../../../../../../DATABASE.md)
- Sibling import: [`../../../../fg/stock/import/README.md`](../../../fg/stock/import/README.md) (pola identik, header `FG CODE`, qty Int)
- Parent scope (Stock + Movement): [`../../README.md`](../../README.md)
- Master RM: [`../../../../rm/README.md`](../../../../rm/README.md)
- Master import RM (untuk pola BullMQ): [`../../../../rm/import/README.md`](../../../../rm/import/README.md)
- Spec: [`../../../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md`](../../../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md)
- Plan: [`../../../../../../superpowers/plans/2026-05-29-fg-rm-stock-import.md`](../../../../../../superpowers/plans/2026-05-29-fg-rm-stock-import.md)
- Kontrak FE: [`./frontend-integration.md`](./frontend-integration.md)
