# Design: Inventory — Raw Material (Core)

**Date**: 2026-06-29
**Branch**: `feature/raw-material-core`
**Scope**: `api/src/modules/application/inventory/rm/`
**Tests**: `api/src/test/inventory/rm/`
**Base path**: `/api/app/inventory/rm`
**Status**: Design approved, pending implementation

---

## 1. Scope & Fitur

Core CRUD + trash lifecycle untuk master data Raw Material. Tidak termasuk: export CSV (scope terpisah), sheet sync, bulk operations, import pipeline.

| #   | Method | Path                          | Response            | Notes                                |
| --- | ------ | ----------------------------- | ------------------- | ------------------------------------ |
| 1   | GET    | `/inventory/rm`               | 200 paginated list  | filter/sort/search/trash             |
| 2   | POST   | `/inventory/rm`               | 201 `ResponseRMDTO` | inline-create unit/category/supplier |
| 3   | PATCH  | `/inventory/rm/restore/:slug` | 200 `{}`            | restore from trash                   |
| 4   | DELETE | `/inventory/rm/force/:slug`   | 200 `{}`            | hard-delete (wajib dari trash)       |
| 5   | DELETE | `/inventory/rm/clean`         | 200 `{ deleted }`   | hard-delete semua trash              |
| 6   | PUT    | `/inventory/rm/:slug`         | 200 `ResponseRMDTO` | partial update                       |
| 7   | GET    | `/inventory/rm/:slug`         | 200 `ResponseRMDTO` | detail                               |
| 8   | DELETE | `/inventory/rm/:slug`         | 200 `{}`            | soft-delete                          |

> **Route ordering (Hono):** path spesifik (`/restore/:slug`, `/force/:slug`, `/clean`) WAJIB didaftarkan sebelum `/:slug`.

---

## 2. Keputusan Desain (Deviasi dari Reference `_temp`)

| #                                     | Reference `_temp`                     | Design ini                                  | Alasan                                                        |
| ------------------------------------- | ------------------------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| `RawMaterial.id`                      | `Int @id @default(autoincrement())`   | `String @id @default(uuid())`               | Konsisten dengan FG dan semua business entity                 |
| `RawMatCategories.id`                 | `Int`                                 | `String @id @default(uuid())`               | Konsisten dengan lookup tables (`Unit`, `FinishGoodCategory`) |
| `SupplierMaterial.raw_material_id`    | `Int`                                 | `String`                                    | FK ke `RawMaterial.id` (UUID)                                 |
| `unit_id` di `RawMaterial`            | `Int?`                                | `String?`                                   | FK ke `Unit.id` (UUID)                                        |
| `raw_mat_categories_id`               | `Int?`                                | `String?`                                   | FK ke `RawMatCategories.id` (UUID)                            |
| `supplier_id` di request              | `supplier_id: number`                 | `supplier_slug: string`                     | Tidak expose internal Int ID                                  |
| `supplier_id` di response             | `supplier_id: number`                 | `supplier_slug: string`                     | Konsisten — slug sebagai identifier                           |
| Query filters                         | `category_id`/`unit_id`/`supplier_id` | `category_slug`/`unit_slug`/`supplier_slug` | Slug-based API, Prisma nested where                           |
| `id` di response                      | `z.number()`                          | ❌ dihapus                                  | Tidak expose ID, slug cukup                                   |
| `BulkIdsRMSchema`                     | ada                                   | ❌ dihapus                                  | Bulk di-skip scope ini                                        |
| `SupplierRefSchema.currency`          | tidak ada                             | `z.enum(SupplierCurrency).default("IDR")`   | Konsisten dengan Supplier CRUD                                |
| `RawMaterial.slug`                    | tidak ada                             | `String @unique`                            | Diperlukan untuk slug-param API                               |
| `RawMaterial.updated_by`              | tidak ada                             | `String?`                                   | Project convention — actor tracking                           |
| Soft-deleted supplier + inline-create | tidak didefine                        | throw `400`                                 | Supplier perlu di-restore dulu                                |
| `SupplierMaterial.id`                 | `Int`                                 | `Int @id @default(autoincrement())`         | Pivot table — Int autoincrement standar                       |
| Export CSV                            | in scope                              | ❌ defer scope terpisah                     | —                                                             |
| Bulk operations                       | in scope                              | ❌ defer atau skip                          | Tidak diperlukan                                              |
| Sheet sync                            | in scope                              | ❌ skip                                     | —                                                             |

---

## 3. Database / Prisma Models

### 3.1 `RawMaterial` (model baru)

```prisma
model RawMaterial {
  id                    String    @id @default(uuid())
  barcode               String?   @unique @db.VarChar(50)
  slug                  String    @unique @db.VarChar(255)
  name                  String    @db.VarChar(255)
  min_stock             Decimal?  @db.Decimal(18, 2)
  unit_id               String?
  raw_mat_categories_id String?
  updated_by            String?
  created_at            DateTime  @default(now())
  updated_at            DateTime? @updatedAt
  deleted_at            DateTime?

  unit               Unit?              @relation(fields: [unit_id], references: [id], onDelete: SetNull)
  raw_mat_category   RawMatCategories?  @relation(fields: [raw_mat_categories_id], references: [id], onDelete: Restrict)
  supplier_materials SupplierMaterial[]

  @@index([deleted_at])
  @@index([unit_id])
  @@index([raw_mat_categories_id])
  @@index([updated_at])
  @@index([created_at])
  @@index([name])
  @@index([deleted_at, updated_at])
  @@map("raw_materials")
}
```

> `slug` dan `barcode` tidak butuh `@@index` terpisah — sudah covered oleh `@unique` (Prisma auto-index).
> `updated_at DateTime? @updatedAt` — nullable; null saat create, auto-set saat pertama update.

### 3.2 `RawMatCategories` (model baru)

```prisma
model RawMatCategories {
  id         String        @id @default(uuid())
  name       String        @db.VarChar(255)
  slug       String        @unique @db.VarChar(255)
  created_at DateTime      @default(now())
  updated_at DateTime      @updatedAt
  raw_mat    RawMaterial[]

  @@index([name])
  @@index([updated_at])
  @@map("raw_mat_categories")
}
```

### 3.3 `SupplierMaterial` (model baru — pivot)

```prisma
model SupplierMaterial {
  id              Int         @id @default(autoincrement())
  supplier_id     Int
  raw_material_id String
  unit_price      Decimal     @db.Decimal(18, 2)
  min_buy         Decimal?    @db.Decimal(18, 2)
  lead_time       Int?
  is_preferred    Boolean     @default(false)
  created_at      DateTime    @default(now())
  updated_at      DateTime    @updatedAt

  supplier     Supplier    @relation(fields: [supplier_id], references: [id], onDelete: Restrict)
  raw_material RawMaterial @relation(fields: [raw_material_id], references: [id], onDelete: Cascade)

  @@unique([supplier_id, raw_material_id])
  @@index([raw_material_id])
  @@index([supplier_id])
  @@map("supplier_materials")
}
```

> `onDelete: Restrict` pada `supplier` — proteksi DB-level, supplier tidak bisa dihapus selama dipakai.
> `onDelete: Cascade` pada `raw_material` — hard-delete/clean RM otomatis hapus pivot.

### 3.4 Perubahan model existing

```prisma
// Unit — tambah relation
model Unit {
  // ...existing fields...
  rawMaterials RawMaterial[]
}

// Supplier — tambah relation
model Supplier {
  // ...existing fields...
  supplier_materials SupplierMaterial[]
}
```

### 3.5 Index rationale

| Query pattern                                                       | Index                                          |
| ------------------------------------------------------------------- | ---------------------------------------------- |
| `where: { deleted_at: null }` (default list)                        | `@@index([deleted_at])`                        |
| `where: { deleted_at != null }` + `orderBy: { updated_at }` (trash) | `@@index([deleted_at, updated_at])`            |
| `where: { unit_id }`                                                | `@@index([unit_id])`                           |
| `where: { raw_mat_categories_id }`                                  | `@@index([raw_mat_categories_id])`             |
| `orderBy: { updated_at }` (default sort)                            | `@@index([updated_at])`                        |
| `orderBy: { created_at }`                                           | `@@index([created_at])`                        |
| `orderBy: { name }`                                                 | `@@index([name])`                              |
| `barcode` unique check                                              | `@unique` auto-index                           |
| `slug` lookup                                                       | `@unique` auto-index                           |
| filter `supplier_slug` via `supplier_materials.some`                | `SupplierMaterial @@index([supplier_id])`      |
| search `name ILIKE '%q%'`                                           | GIN trigram — **deferred** sampai volume besar |

---

## 4. Zod Schema & DTO

**File**: `api/src/modules/application/inventory/rm/rm.schema.ts`

```ts
import { z } from "zod";
import { SupplierSource, SupplierCurrency } from "@prisma/client";

// Supplier inline-create (nested dalam suppliers[])
export const SupplierRefSchema = z.object({
    name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    country: z.string().trim().min(1, "Negara supplier wajib diisi").max(100),
    source: z.enum(SupplierSource).default("LOCAL"),
    currency: z.enum(SupplierCurrency).default("IDR"),
    addresses: z.string().trim().nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
});

// Elemen suppliers[] di Request
export const RequestSupplierMaterialSchema = z
    .object({
        supplier_slug: z.string().trim().min(1).optional(),
        supplier: SupplierRefSchema.optional(),
        unit_price: z.number().min(0),
        min_buy: z.number().min(0).nullable().optional(),
        lead_time: z.number().int().positive().nullable().optional(),
        is_preferred: z.boolean().default(false),
    })
    .refine((v) => v.supplier_slug != null || v.supplier != null, {
        message:
            "Tiap entry butuh `supplier_slug` (existing) atau objek `supplier` (inline-create)",
    });
export type RequestSupplierMaterialDTO = z.input<
    typeof RequestSupplierMaterialSchema
>;

// Pair 1: Request
export const RequestRMSchema = z.object({
    barcode: z
        .string()
        .trim()
        .max(50, "Barcode tidak boleh lebih dari 50 karakter")
        .nullable()
        .optional(),
    name: z
        .string()
        .trim()
        .min(1, "Nama material wajib diisi")
        .max(255, "Nama material tidak boleh lebih dari 255 karakter"),
    min_stock: z.number().min(0).nullable().optional(),
    unit: z.string().trim().min(1, "Unit tidak boleh kosong"),
    raw_mat_category: z.string().trim().optional(),
    suppliers: z.array(RequestSupplierMaterialSchema).optional(),
});
export type RequestRMDTO = z.input<typeof RequestRMSchema>;

// Pair 2: Response
export const ResponseSupplierMaterialSchema = z.object({
    supplier_slug: z.string(),
    supplier_name: z.string(),
    supplier_country: z.string().nullable(),
    supplier_source: z.enum(SupplierSource),
    supplier_currency: z.enum(SupplierCurrency),
    unit_price: z.number(),
    min_buy: z.number().nullable(),
    lead_time: z.number().nullable(),
    is_preferred: z.boolean(),
});

export const ResponseRMSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    min_stock: z.number().nullable(),
    unit: z.string().nullable(),
    raw_mat_category: z
        .object({ slug: z.string(), name: z.string() })
        .nullable(),
    suppliers: z.array(ResponseSupplierMaterialSchema).default([]),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date().nullable(),
    deleted_at: z.date().nullable(),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;

// Pair 3: Query
export const RM_SORT_KEYS = [
    "barcode",
    "name",
    "updated_at",
    "created_at",
    "category",
] as const;

export const QueryRMSchema = z.object({
    category_slug: z.string().trim().optional(),
    unit_slug: z.string().trim().optional(),
    supplier_slug: z.string().trim().optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(RM_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryRMDTO = z.input<typeof QueryRMSchema>;

// Pair 4: Param
export const ParamRMSchema = z.object({
    slug: z.string().trim().min(1, "Slug raw material tidak valid"),
});
export type ParamRMDTO = z.input<typeof ParamRMSchema>;
```

> **Iron Law (R005):** tidak ada `RequestCreateRM*` / `RequestUpdateRM*`. Consumer pakai `RequestRMSchema.partial()`.

---

## 5. Service Layer

**File**: `api/src/modules/application/inventory/rm/rm.service.ts`

### Function signatures

```ts
export const list        = async (query: QueryRMDTO): Promise<PaginatedResponse<ResponseRMDTO, QueryRMDTO>>
export const detail      = async (slug: string): Promise<ResponseRMDTO>
export const create      = async (data: RequestRMDTO, actorEmail: string): Promise<ResponseRMDTO>
export const update      = async (slug: string, data: Partial<RequestRMDTO>, actorEmail: string): Promise<ResponseRMDTO>
export const softDelete  = async (slug: string, actorEmail: string): Promise<void>
export const restore     = async (slug: string, actorEmail: string): Promise<void>
export const forceDelete = async (slug: string, actorEmail: string): Promise<void>
export const clean       = async (actorEmail: string): Promise<{ deleted: number }>
```

### Key helpers (private)

**`buildRMWhere(query)`** — Prisma nested where, tidak resolve slug ke ID:

```ts
{
    deleted_at: query.trash ? { not: null } : null,
    ...(query.category_slug && { raw_mat_category: { slug: query.category_slug } }),
    ...(query.unit_slug     && { unit: { slug: query.unit_slug } }),
    ...(query.supplier_slug && { supplier_materials: { some: { supplier: { slug: query.supplier_slug } } } }),
    ...(query.search && { OR: [
        { name:    { contains: query.search, mode: "insensitive" } },
        { barcode: { startsWith: query.search, mode: "insensitive" } },
        { unit:    { name: { contains: query.search, mode: "insensitive" } } },
        { raw_mat_category: { name: { contains: query.search, mode: "insensitive" } } },
        { supplier_materials: { some: { supplier: { name: { contains: query.search, mode: "insensitive" } } } } },
    ]}),
}
```

**`generateRMSlug(tx, name)`** — collision suffix `-2`, `-3` (inside transaction, TOCTOU safe):

```ts
const base = normalizeSlug(name);
let slug = base,
    counter = 2;
while (await tx.rawMaterial.findFirst({ where: { slug } }))
    slug = `${base}-${counter++}`;
return slug;
```

**`getOrCreateSlug(tx, model, name)`** — Unit dan RawMatCategories lookup/create by slug.

**`getOrCreateSupplier(tx, ref)`** — `upsert` dengan `update: {}` (atomic get-or-create); throw `400` jika hasil `deleted_at != null`.

**`syncSuppliers(tx, rawMaterialId, suppliers)`** — resolve `supplier_slug` → `supplier_id` atau inline-create; upsert `SupplierMaterial`; `deleteMany` removed entries.

**`mapResponse(row)`** — `Decimal → Number()` untuk `min_stock`, `unit_price`, `min_buy`; flatten `supplier.*`; flat `unit?.name`.

> **`updated_by` update rules:** di-set ke `actorEmail` pada `create` dan `update` saja. `softDelete`/`restore`/`forceDelete` tidak menyentuh `updated_by` — operasi ini hanya mengubah `deleted_at`, bukan data RM.

### Transaction boundaries (R003)

| Function                                 | Pattern                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `create`                                 | `$transaction` — generateSlug + getOrCreateSlug × 2 + syncSuppliers                              |
| `update`                                 | `$transaction` — getOrCreateSlug (if changed) + rawMaterial.update + syncSuppliers (if supplied) |
| `softDelete` / `restore` / `forceDelete` | single mutation → try/catch P2025                                                                |
| `clean`                                  | `deleteMany` — no try/catch                                                                      |

### Error catalog

| HTTP | Trigger                                                  | Message                                                         |
| ---- | -------------------------------------------------------- | --------------------------------------------------------------- |
| 400  | create/update P2002 barcode                              | `"Barcode telah digunakan, tolong ubah dengan barcode lainnya"` |
| 400  | softDelete — sudah `deleted_at != null`                  | `"Raw material sudah berada pada status deleted"`               |
| 400  | restore — `deleted_at == null`                           | `"Raw material tidak berada pada status deleted"`               |
| 400  | forceDelete — `deleted_at == null`                       | `"Pindahkan ke trash dulu sebelum hapus permanen"`              |
| 400  | clean — tidak ada soft-deleted                           | `"Tidak ada raw material yang akan dihapus"`                    |
| 400  | getOrCreateSupplier — supplier soft-deleted              | `"Supplier sudah dihapus, restore dulu via halaman Supplier"`   |
| 404  | detail/update/softDelete/restore/forceDelete — not found | `"Raw material tidak ditemukan"`                                |
| 404  | supplier_slug tidak ada                                  | `"Supplier tidak ditemukan"`                                    |

---

## 6. Controller & Routes

**Files**: `rm.controller.ts` + `rm.route.ts`

### Handler signatures

```ts
export const listHandler; // GET /
export const detailHandler; // GET /:slug
export const createHandler; // POST /  → logActivity CREATE
export const updateHandler; // PUT /:slug → logActivity UPDATE
export const softDeleteHandler; // DELETE /:slug → logActivity DELETE
export const restoreHandler; // PATCH /restore/:slug → logActivity UPDATE
export const forceDeleteHandler; // DELETE /force/:slug → logActivity DELETE
export const cleanHandler; // DELETE /clean → logActivity CLEAN
```

### logActivity map

| Handler            | activity | description                       |
| ------------------ | -------- | --------------------------------- |
| createHandler      | `CREATE` | `` `RM: ${data.name}` ``          |
| updateHandler      | `UPDATE` | `` `RM #${slug}: ${data.name}` `` |
| softDeleteHandler  | `DELETE` | `` `Soft-delete RM #${slug}` ``   |
| restoreHandler     | `UPDATE` | `` `Restore RM #${slug}` ``       |
| forceDeleteHandler | `DELETE` | `` `Hard-delete RM #${slug}` ``   |
| cleanHandler       | `CLEAN`  | `"RM"`                            |

### Route registration order (`rm.route.ts`)

```
1. DELETE /clean           ← specific, sebelum /:slug
2. PATCH  /restore/:slug   ← specific, sebelum /:slug
3. DELETE /force/:slug     ← specific, sebelum /:slug
── dynamic (harus paling bawah) ──
4. GET    /
5. POST   /
6. PUT    /:slug
7. GET    /:slug
8. DELETE /:slug
```

### Permissions

```ts
requirePerm("inventory:rm:read"); // GET /, GET /:slug
requirePerm("inventory:rm:write"); // POST /, PUT /:slug, PATCH /restore/:slug
requirePerm("inventory:rm:delete"); // DELETE /:slug, DELETE /force/:slug, DELETE /clean
```

> Permission keys perlu didaftarkan di permission registry — check pattern dari Supplier/FG route.

### `inventory.route.ts` update

```ts
import rmRoute from "./rm/rm.route.js";
inventoryRoute.route("/rm", rmRoute);
```

---

## 7. Testing Plan

**Lokasi**: `api/src/test/inventory/rm/`

### Unit — `rm.service.test.ts`

- `create`: happy path; inline-create unit/category; link `supplier_slug`; inline-create supplier; barcode P2002 → 400; supplier soft-deleted → 400; supplier_slug not found → 404; slug collision suffix
- `update`: partial skip; suppliers absent = tidak disentuh; suppliers `[]` = clear semua; barcode P2002 → 400; slug not found → 404
- `softDelete`: set `deleted_at`; sudah deleted → 400; not found → 404
- `restore`: clear `deleted_at`; belum deleted → 400; not found → 404
- `forceDelete`: hapus permanent; belum di trash → 400; not found → 404; `SupplierMaterial` cascade
- `clean`: hapus semua trashed; tidak ada trash → 400; return `{ deleted: count }`
- `list`: pagination (`GetPagination`), filter slug-based, sort whitelist, `Decimal→Number`
- `detail`: RM + unit + category + suppliers[]; not found → 404
- **Race condition**: 2 parallel create barcode sama → 1 success + 1 error 400 (P2002)
- **Race condition**: 2 parallel inline-create supplier sama → keduanya success (upsert idempotent)

### Integration — `rm.routes.test.ts`

- Auth: tanpa Bearer → 401; non-ACTIVE → 403
- Semua 8 endpoint: assert `res.status` eksplisit
- Contract test setiap `ResponseRMDTO`: `ResponseRMSchema.safeParse(body.data).success === true`
- Error cases: 404 slug tidak ada; 400 invalid state (sudah deleted, belum di trash, dll.)

---

## 8. SOP Compliance

| Rule (ID)                                                        | Applies? | How satisfied                                                                      |
| ---------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | ✅       | 4 pairs: Request/Response/Query/Param. `.partial()` hanya di route.                |
| Mutation handler logActivity (R002)                              | ✅       | 6 mutating handlers semua call `logActivity`                                       |
| ≥2 mutations → $transaction (R003)                               | ✅       | `create` dan `update` wrapped `$transaction`                                       |
| Single mutation try/catch (R007)                                 | ✅       | `softDelete`/`restore`/`forceDelete` try/catch P2025                               |
| ApiResponse not c.json (R004)                                    | ✅       | `sendSuccess` named export                                                         |
| Route default export (R006)                                      | ✅       | `export default rmRoute`                                                           |
| DB-isolation — only service touches prisma (D1)                  | ✅       | Controller hanya call `rmService.*`                                                |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | ✅       | route→controller→service→schema                                                    |
| Index design (backend-database)                                  | ✅       | Semua where/orderBy columns indexed; composite `@@index([deleted_at, updated_at])` |
| Raw SQL safety (backend-service §B)                              | N/A      | Tidak ada raw SQL                                                                  |
| HTTP status codes                                                | ✅       | 201 create, 200 sisanya                                                            |
| Type safety — no any (backend-type-safety)                       | ✅       | Internal `any` di `getOrCreateSlug` dengan alasan teknis; semua public API typed   |
| Testing — unit + integration (backend-testing)                   | ✅       | 2 test files; race condition; contract test                                        |
| Import pipeline (backend-import-pipeline)                        | N/A      | Tidak ada import di scope ini                                                      |
| Export CSV (backend-export-csv)                                  | N/A      | Export defer ke scope terpisah                                                     |

---

## 9. Referensi

- Reference docs: `_temp/inventory/rm/README.md`, `_temp/inventory/rm/frontend-integration.md`
- Pola referensi: `api/src/modules/application/suppliers/` (slug-based param, actor tracking)
- FG pola: `api/src/modules/application/inventory/fg/` (trash lifecycle, inline create)
- Konvensi: `docs/conventions/sop-design-rules.md`
