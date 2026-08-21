# Module: Suppliers

## 0. Meta

|                     |                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Base path**       | `/api/app/suppliers`                                                                                                        |
| **Source**          | `src/modules/application/suppliers/`                                                                                        |
| **Tests**           | `src/test/suppliers/`                                                                                                       |
| **Prisma model**    | `Supplier`                                                                                                                  |
| **Spec**            | `docs/superpowers/specs/2026-06-27-suppliers-design.md`                                                                     |
| **Plan**            | `docs/superpowers/plans/2026-06-27-suppliers.md`                                                                            |
| **Fragrance spec**  | `docs/superpowers/specs/2026-07-01-supplier-is-fragrance-design.md`                                                         |
| **Export spec**     | `docs/superpowers/specs/2026-07-01-suppliers-export-design.md`                                                              |
| **Export plan**     | `docs/superpowers/plans/2026-07-01-suppliers-export.md`                                                                     |
| **Sheet Sync spec** | `docs/superpowers/specs/2026-07-02-suppliers-sheet-sync-design.md`                                                          |
| **Sub-module**      | [`docs/application/suppliers/fragrance/`](./fragrance/README.md) · [`docs/application/suppliers/sheet/`](./sheet/README.md) |

Module master data supplier. Digunakan oleh RM, Accounting, Recommendation, dan modul lain. Pure master data tanpa nested relation dalam response. Consuming module (mis. RM) yang membuat tabel junction ke `suppliers.id`.

Supplier dikategorikan oleh field `is_fragrance Boolean` — field ini **tidak pernah di-expose via API**. Endpoint adalah discriminator:

- `POST /suppliers/` → `is_fragrance = false` (otomatis)
- `POST /suppliers/fragrance/` → `is_fragrance = true` (otomatis, sub-module terpisah)

---

## 1. Scope & Features

### Dalam scope (non-fragrance)

| Feature                     | Endpoint              |
| --------------------------- | --------------------- |
| List supplier aktif / trash | `GET /`               |
| Detail supplier             | `GET /:slug`          |
| Create supplier             | `POST /`              |
| Update supplier (partial)   | `PUT /:slug`          |
| Soft delete                 | `DELETE /:slug`       |
| Restore dari trash          | `POST /:slug/restore` |
| Empty trash                 | `DELETE /trash/clean` |
| Export CSV                  | `GET /export`         |

### Di luar scope

- Hard delete per-record
- Junction ke RM / Accounting (tanggung jawab consuming module)
- Manajemen enum SupplierSource / SupplierCurrency (hardcoded)
- Fragrance supplier CRUD → lihat [`fragrance/`](./fragrance/README.md)

### Sub-modules

| Sub-module                     | Base path                     | Doc                                                          |
| ------------------------------ | ----------------------------- | ------------------------------------------------------------ |
| Import (bulk upsert)           | `/suppliers/import`           | [`import/README.md`](./import/README.md)                     |
| Sheet Sync (DB → Google Sheet) | `/suppliers/sheet`            | [`sheet/README.md`](./sheet/README.md)                       |
| Fragrance CRUD                 | `/suppliers/fragrance`        | [`fragrance/README.md`](./fragrance/README.md)               |
| Fragrance Import               | `/suppliers/fragrance/import` | [`fragrance/import/README.md`](./fragrance/import/README.md) |

---

## 2. Architecture & Flow

```
HTTP Request
  └─ authenticate (PASETO Bearer)
  └─ requireActive
  └─ requirePerm("supplier:<action>")
  └─ validate (Zod)
  └─ supplier.controller.ts
       ├─ getValidated<T>()
       ├─ supplierService.*()
       └─ logActivity()
            └─ supplier.service.ts
                 ├─ buildCode(name) → "SUP-XXXXX-0001"
                 ├─ normalizeSlug(name) → slug
                 ├─ is_fragrance: false (hardcoded — NOT from request)
                 ├─ prisma.supplier.*()
                 └─ mapResponse(Supplier) → ResponseSupplierDTO
```

```mermaid
sequenceDiagram
    participant FE
    participant Route
    participant Controller
    participant Service
    participant DB

    FE->>Route: POST /api/app/suppliers
    Route->>Route: requirePerm("supplier:create") + validate(json, RequestSupplierSchema)
    Route->>Controller: createHandler(c)
    Controller->>Controller: getValidated<RequestSupplierDTO>(c, "json")
    Controller->>Service: supplierService.create(body, actorEmail)
    Service->>Service: buildCode(name) + normalizeSlug(name)
    Service->>DB: prisma.supplier.create({ data: {..., code, slug, is_fragrance: false} })
    DB-->>Service: Supplier
    Service-->>Controller: ResponseSupplierDTO
    Controller->>Controller: logActivity(c, "CREATE", ...)
    Controller-->>FE: sendSuccess(c, data, 201)
```

### Soft-delete / Trash Flow

```mermaid
flowchart LR
    A[active\ndeleted_at = null] -- DELETE /:slug --> B[trash\ndeleted_at = now]
    B -- POST /:slug/restore --> A
    B -- DELETE /trash/clean --> C[permanently deleted]
```

### is_fragrance Guard

Service layer meng-guard setiap operasi dengan `is_fragrance: false`. Fragrance supplier yang diakses via endpoint ini → 404.

---

## 3. DTO / Schema (SSOT)

File: `src/modules/application/suppliers/supplier.schema.ts`

```ts
import { z } from "zod";
import { SupplierSource, SupplierCurrency } from "@prisma/client";

export const RequestSupplierSchema = z.object({
    code: z
        .string()
        .trim()
        .min(1)
        .max(15)
        .regex(
            /^[A-Za-z0-9-]+$/,
            "Code hanya boleh huruf, angka, dan tanda hubung",
        )
        .optional(),
    name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().trim().nullable().optional(),
    country: z.string().trim().max(100).nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    source: z.enum(SupplierSource).default("LOCAL"),
    currency: z.enum(SupplierCurrency).default("IDR"),
});
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;

export const ResponseSupplierSchema = z.object({
    code: z.string(),
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: z.enum(SupplierSource),
    currency: z.enum(SupplierCurrency),
    updated_by: z.string().nullable(),
    deleted_at: z.date().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

export const SUPPLIER_SORT_KEYS = [
    "name",
    "country",
    "updated_at",
    "created_at",
] as const;

export const QuerySupplierSchema = z.object({
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: z.boolean().default(false).optional(),
    visibleColumns: z.string().optional(),
});
export type QuerySupplierDTO = z.input<typeof QuerySupplierSchema>;

export const ParamSupplierSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierDTO = z.input<typeof ParamSupplierSchema>;
```

### Export constants

File: `src/modules/application/suppliers/import/import.schema.ts` (single source of truth, reused by `exportCsv`):

```ts
export const SUPPLIER_EXPORT_DISPLAY_HEADERS = {
    updated_by: "UPDATED BY",
    created_at: "CREATED AT",
    updated_at: "UPDATED AT",
} as const;

export const SUPPLIER_EXPORT_ALL_HEADERS = {
    ...SUPPLIER_IMPORT_HEADERS, // slug, code, name, country, phone, currency, source, addresses
    ...SUPPLIER_EXPORT_DISPLAY_HEADERS,
} as const;

// reason: Object.keys() widens to string[]; cast aman — SUPPLIER_EXPORT_ALL_HEADERS adalah as-const object
export const SUPPLIER_EXPORT_COLUMN_KEYS = Object.keys(
    SUPPLIER_EXPORT_ALL_HEADERS,
) as Array<keyof typeof SUPPLIER_EXPORT_ALL_HEADERS>;

export const SUPPLIER_EXPORT_MAX_ROWS = 50_000;
```

11 kolom total (8 dari `SUPPLIER_IMPORT_HEADERS` + 3 display-only). `visibleColumns` query param adalah comma-separated subset dari kolom ini.

### Field table

| Field            | Type                                | Notes                                                                                                        |
| ---------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `visibleColumns` | `string?` (query only)              | Comma-separated kolom export; subset dari `SUPPLIER_EXPORT_COLUMN_KEYS`; absent = semua 11 kolom             |
| `code`           | `string` (max 15, optional request) | Auto-generate `SUP-XXXXX-0001` jika tidak dikirim; regex `[A-Za-z0-9-]`; immutable setelah create disarankan |
| `name`           | `string` (max 100)                  | Wajib; auto-generate `slug`                                                                                  |
| `slug`           | `string`                            | Public identifier; auto-generated dari `name`; tidak pernah diubah setelah create                            |
| `addresses`      | `string?`                           | Nullable; alamat lengkap                                                                                     |
| `country`        | `string?` (max 100)                 | Nullable; negara asal                                                                                        |
| `phone`          | `string?` (max 20)                  | Nullable, unique; nomor telp                                                                                 |
| `source`         | `SupplierSource`                    | Default `LOCAL`; nilai: `LOCAL`, `IMPORT`                                                                    |
| `currency`       | `SupplierCurrency`                  | Default `IDR`; nilai: `IDR`, `USD`, `CNY`, `EUR`                                                             |
| `updated_by`     | `string?`                           | Email aktor terakhir mutasi                                                                                  |
| `deleted_at`     | `DateTime?`                         | Null = aktif; not null = di trash                                                                            |
| `created_at`     | `DateTime`                          | Auto                                                                                                         |
| `updated_at`     | `DateTime`                          | Auto                                                                                                         |

> `id` dan `is_fragrance` **tidak di-expose** — gunakan `slug` untuk semua operasi CRUD.

### Code generation

Format: `SUP-{PREFIX}-{SEQ}` — PREFIX 5 karakter alphanumeric dari `name`, SEQ 4 digit zero-padded.
Contoh: nama "PT Unilever" → `SUP-PTUNI-0001`. Scan tabel supplier yang sama (termasuk fragrance) untuk urutan global.

---

## 4. Routing

| Method | Path             | Body / Query                                 | Status sukses    | Error utama                         |
| ------ | ---------------- | -------------------------------------------- | ---------------- | ----------------------------------- |
| GET    | `/`              | `QuerySupplierDTO` (query)                   | 200              | 401, 403                            |
| GET    | `/export`        | `QuerySupplierDTO.omit({page,take})` (query) | 200 (binary CSV) | 400 (>50k rows), 401, 403           |
| GET    | `/:slug`         | —                                            | 200              | 401, 403, 404                       |
| POST   | `/`              | `RequestSupplierDTO` (json)                  | 201              | 400 (dup code/name/phone), 401, 403 |
| PUT    | `/:slug`         | `Partial<RequestSupplierDTO>` (json)         | 200              | 400 (dup), 401, 403, 404            |
| DELETE | `/trash/clean`   | —                                            | 200              | 401, 403                            |
| DELETE | `/:slug`         | —                                            | 200              | 400 (sudah di trash), 401, 403, 404 |
| POST   | `/:slug/restore` | —                                            | 200              | 400 (tidak di trash), 401, 403, 404 |

**Route ordering:** `/export` dan `/trash/clean` di-register **sebelum** `/:slug`. `fragranceRoute` di-mount **paling atas** sebelum semua `/:slug` routes.

> **Export note:** Response `GET /export` adalah raw binary CSV (`Content-Type: text/csv`), **bukan** `sendSuccess` wrapper. FE harus handle sebagai `Blob`/`ArrayBuffer`, bukan JSON.

### Permission keys

| Action                      | Permission key     |
| --------------------------- | ------------------ |
| Read list / detail / export | `supplier:read`    |
| Create                      | `supplier:create`  |
| Update                      | `supplier:update`  |
| Soft delete / clean trash   | `supplier:delete`  |
| Restore                     | `supplier:restore` |

---

## 5. Database / Index

```prisma
enum SupplierSource {
  LOCAL
  IMPORT
}

enum SupplierCurrency {
  IDR
  USD
  CNY
  EUR
}

model Supplier {
  id           Int              @id @default(autoincrement())
  code         String           @unique @db.VarChar(15)
  name         String           @db.VarChar(100)
  slug         String           @unique
  addresses    String?
  country      String?          @db.VarChar(100)
  phone        String?          @unique @db.VarChar(20)
  source       SupplierSource   @default(LOCAL)
  currency     SupplierCurrency @default(IDR)
  is_fragrance Boolean          @default(false)
  updated_by   String?
  deleted_at   DateTime?
  created_at   DateTime         @default(now())
  updated_at   DateTime         @updatedAt
  supplier_materials SupplierMaterial[]

  @@index([name])
  @@index([country])
  @@index([updated_at])
  @@index([created_at])
  @@index([deleted_at])
  @@index([source])
  @@index([deleted_at, updated_at])
  @@index([deleted_at, name])
  @@index([is_fragrance])
  @@index([is_fragrance, deleted_at])
  @@index([is_fragrance, deleted_at, updated_at])
  @@index([is_fragrance, deleted_at, name])
  @@index([is_fragrance, deleted_at, country])
  @@index([is_fragrance, deleted_at, created_at])
  @@map("suppliers")
}
```

### Index rationale

| Index                                                 | Query pattern                                        |
| ----------------------------------------------------- | ---------------------------------------------------- |
| `[name]`, `[country]`, `[updated_at]`, `[created_at]` | Single-column sort/filter (pre-is_fragrance queries) |
| `[deleted_at]`                                        | Soft-delete filter                                   |
| `[source]`                                            | Filter by source enum                                |
| `[deleted_at, updated_at]`, `[deleted_at, name]`      | List sort tanpa fragrance filter                     |
| `[is_fragrance]`                                      | Simple flag filter                                   |
| `[is_fragrance, deleted_at]`                          | Semua list queries (kedua module)                    |
| `[is_fragrance, deleted_at, updated_at]`              | Sort by `updated_at` (default)                       |
| `[is_fragrance, deleted_at, name]`                    | Sort by `name`                                       |
| `[is_fragrance, deleted_at, country]`                 | Sort by `country`                                    |
| `[is_fragrance, deleted_at, created_at]`              | Sort by `created_at`                                 |

### GIN trigram indexes (raw SQL migration)

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "suppliers_name_trgm"    ON "suppliers" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "suppliers_country_trgm" ON "suppliers" USING GIN (country gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "suppliers_phone_trgm"   ON "suppliers" USING GIN (phone gin_trgm_ops);
```

Search query memakai `contains` (ILIKE `%term%`) — B-tree tidak sargable untuk leading wildcard.

---

## 6. Error Catalog

| HTTP | Message                                  | Trigger                                                       |
| ---- | ---------------------------------------- | ------------------------------------------------------------- |
| 400  | "Code supplier sudah digunakan"          | P2002 pada `code`                                             |
| 400  | "Nama supplier sudah digunakan"          | P2002 pada `name`/`slug`                                      |
| 400  | "Nomor telepon supplier sudah digunakan" | P2002 pada `phone`                                            |
| 400  | "Gagal generate code unik, coba lagi"    | P2002 pada `code` saat auto-generate (race condition)         |
| 400  | "Supplier sudah ada di trash"            | softDelete saat `deleted_at` sudah terisi                     |
| 400  | "Supplier tidak ada di trash"            | restore saat `deleted_at = null`                              |
| 404  | "Supplier tidak ditemukan"               | Slug tidak ada, sudah deleted, **atau `is_fragrance = true`** |
| 401  | "Token tidak valid atau tidak ditemukan" | No/invalid Bearer token                                       |
| 403  | "Akses ditolak"                          | Token valid tapi tidak punya perm key                         |

> **Guard note:** Endpoint ini otomatis mengembalikan 404 untuk fragrance supplier meskipun slug valid. Ini by design — bukan bug.

---

## 7. Testing

| File                                          | Type                                        | Command                                                |
| --------------------------------------------- | ------------------------------------------- | ------------------------------------------------------ |
| `src/test/suppliers/supplier.service.test.ts` | Unit — business logic + is_fragrance guards | `bun test src/test/suppliers/supplier.service.test.ts` |
| `src/test/suppliers/supplier.routes.test.ts`  | Integration — HTTP + cross-contamination    | `bun test src/test/suppliers/supplier.routes.test.ts`  |

Suite names:

- `create` — happy + dup code + dup name + dup phone + is_fragrance=false in data
- `list` — paginated + trash + search + `is_fragrance:false` in where clause
- `detail` — found + 404 + deleted=404 + fragrance slug=404
- `update` — partial + 404 + fragrance slug=404
- `softDelete` — happy + already-deleted=400 + 404 + fragrance=404
- `restore` — happy + not-in-trash=400 + 404 + fragrance=404
- `cleanTrash` — happy + empty→`{deleted:0}` + only non-fragrance deleted
- `exportCsv` — happy (count mock → CSV Buffer) + round-trip CSV parse → all rows valid + `visibleColumns` subset + EXPORT_MAX_ROWS exceeded → 400 (monkey-patch `prisma.supplier.count`)
- `race condition` — 2 parallel creates → 1 success + 1 BadRequestError
- `cross-contamination` — GET list tidak mengandung fragrance record; GET /:slug fragrance slug → 404

> **Export test note:** Count guard test monkey-patches `prisma.supplier.count` (return `SUPPLIER_EXPORT_MAX_ROWS + 1`) — tidak perlu insert 50k rows ke real DB.

---

## 8. Add-Feature Checklist

- [ ] Update `RequestSupplierSchema` / `ResponseSupplierSchema` di `supplier.schema.ts`
- [ ] Review apakah perubahan juga berlaku ke `fragrance.schema.ts` (re-export dari parent)
- [ ] Update FE mirror schema di `app/src/features/suppliers/supplier.schema.ts`
- [ ] Tambah migrasi Prisma jika ada perubahan model
- [ ] Tambah index jika ada kolom baru di `where`/`orderBy`
- [ ] Tambah/update unit test + cross-contamination test
- [ ] Update `frontend-integration.md` (schema, endpoint table, hooks)
- [ ] `rtk tsc --noEmit` → 0 error
- [ ] `bun test src/test/suppliers/` → semua hijau

---

## 9. Cross-references

- **Global conventions:** [`docs/CONVENTIONS.md`](../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../ERROR_HANDLING.md)
- **Auth & perms:** [`docs/AUTH.md`](../../AUTH.md)
- **Database ER:** [`docs/DATABASE.md`](../../DATABASE.md)
- **Fragrance sub-module:** [`docs/application/suppliers/fragrance/README.md`](./fragrance/README.md)
- **FE contract:** [`docs/application/suppliers/frontend-integration.md`](./frontend-integration.md)
- **Spec:** [`docs/superpowers/specs/2026-06-27-suppliers-design.md`](../../superpowers/specs/2026-06-27-suppliers-design.md)
- **is_fragrance spec:** [`docs/superpowers/specs/2026-07-01-supplier-is-fragrance-design.md`](../../superpowers/specs/2026-07-01-supplier-is-fragrance-design.md)
- **Import spec:** [`docs/superpowers/specs/2026-07-01-suppliers-import-design.md`](../../superpowers/specs/2026-07-01-suppliers-import-design.md)
- **Export spec:** [`docs/superpowers/specs/2026-07-01-suppliers-export-design.md`](../../superpowers/specs/2026-07-01-suppliers-export-design.md)
- **Export plan:** [`docs/superpowers/plans/2026-07-01-suppliers-export.md`](../../superpowers/plans/2026-07-01-suppliers-export.md)
- **Import sub-module:** [`docs/application/suppliers/import/README.md`](./import/README.md)
