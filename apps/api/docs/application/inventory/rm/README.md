# Inventory: Raw Material (RM)

## 0. Meta

| | |
|---|---|
| **Base path** | `/api/app/inventory/rm` |
| **Source** | `src/modules/application/inventory/rm/` |
| **Tests** | `src/test/inventory/rm/` |
| **Prisma models** | `RawMaterial`, `RawMatCategories`, `SupplierMaterial`, `Unit`, `Supplier` |
| **Spec** | `docs/superpowers/specs/2026-06-29-inventory-rm-core-design.md` |
| **Plan** | `docs/superpowers/plans/2026-06-29-inventory-rm-core.md` |

Modul master data bahan baku (Raw Material). Menyediakan CRUD dengan soft-delete / restore / hard-delete / clean trash, dan relasi multi-supplier lewat pivot `SupplierMaterial`. Supplier bisa di-link via `supplier_slug` (existing) atau di-create inline via objek `supplier` (inline-create). Tidak ada status lifecycle — lifecycle hanya soft-delete.

---

## 1. Scope & Features

### Dalam scope

| Feature | Endpoint | Base path |
|---|---|---|
| List RM (aktif / trash) | `GET /` | `/api/app/inventory/rm` |
| Detail RM | `GET /:slug` | `/api/app/inventory/rm` |
| Create RM + inline supplier | `POST /` | `/api/app/inventory/rm` |
| Update RM + sync supplier | `PUT /:slug` | `/api/app/inventory/rm` |
| Soft delete | `DELETE /:slug` | `/api/app/inventory/rm` |
| Restore dari trash | `PATCH /restore/:slug` | `/api/app/inventory/rm` |
| Hard delete (dari trash) | `DELETE /force/:slug` | `/api/app/inventory/rm` |
| Bersihkan semua trash | `DELETE /clean` | `/api/app/inventory/rm` |
| Export CSV | `GET /export` | `/api/app/inventory/rm` |
| Import preview | `POST /import/preview` | `/api/app/inventory/rm` |
| Import execute | `POST /import/execute` | `/api/app/inventory/rm` |
| Import status | `GET /import/status/:id` | `/api/app/inventory/rm` |
| **Master — Units** | `GET /unit` | `/api/app/master` |
| **Master — RM Categories** | `GET /rm-category` | `/api/app/master` |

> Master endpoints adalah **thin-selector read-only** untuk `EnhancedCreatableCombobox` di form RM. Inline-create unit/kategori terjadi otomatis di service saat POST/PUT RM — tidak ada endpoint create terpisah.

### Di luar scope

- Bulk delete / bulk restore
- Sub-modul BOM / produksi
- CRUD admin untuk `RawMatCategories` dan `Unit`

---

## 2. Architecture & Flow

```
HTTP Request
  └─ authenticate (PASETO Bearer)
  └─ requireActive
  └─ requirePerm("inventory:rm:<action>")
  └─ validate (Zod)
  └─ rm.controller.ts
       ├─ getValidated<T>()          ← payload
       ├─ rmService.*()
       └─ logActivity()
            └─ rm.service.ts
                 ├─ prisma.$transaction()   ← create / update (≥2 mutations)
                 │    ├─ generateRMSlug(tx, name)
                 │    ├─ getOrCreateUnit(tx, unit)
                 │    ├─ getOrCreateRMCategory(tx, raw_mat_category)
                 │    ├─ rawMaterial.create / update
                 │    └─ syncSuppliers(tx, id, suppliers[])
                 │         ├─ resolveSupplierBySlug(tx, slug) ← existing supplier
                 │         └─ getOrCreateSupplier(tx, ref)   ← inline-create
                 └─ mapResponse() → ResponseRMDTO
```

```mermaid
sequenceDiagram
    participant FE
    participant Route
    participant Controller
    participant Service
    participant DB

    FE->>Route: POST /api/app/inventory/rm
    Route->>Route: requirePerm + validate(json, RequestRMSchema)
    Route->>Controller: createHandler(c)
    Controller->>Service: create(body, actorEmail)
    Service->>DB: $transaction { generateSlug, getOrCreate*, rm.create, syncSuppliers }
    DB-->>Service: RawMaterial + SupplierMaterial[]
    Service-->>Controller: ResponseRMDTO
    Controller->>Controller: logActivity(CREATE)
    Controller-->>FE: 201 { status:"success", data: ResponseRMDTO }
```

### Supplier resolution di syncSuppliers

```mermaid
flowchart TD
    A[suppliers array entry] --> B{supplier_slug ada?}
    B -- yes --> C[resolveSupplierBySlug]
    C --> D{found & not deleted?}
    D -- no --> E[NotFoundError 404]
    D -- yes --> F[supplier_id resolved]
    B -- no --> G[getOrCreateSupplier — upsert by slug]
    G --> H{deleted_at != null?}
    H -- yes --> I[BadRequestError 400]
    H -- no --> F
    F --> J[upsert SupplierMaterial]
    J --> K[deleteMany removed entries]
```

### Soft-delete lifecycle

```mermaid
stateDiagram-v2
    [*] --> Active : POST / (create)
    Active --> Trash : DELETE /:slug (soft delete)
    Trash --> Active : PATCH /restore/:slug
    Trash --> [*] : DELETE /force/:slug (hard delete per-record)
    Trash --> [*] : DELETE /clean (bulk hard delete semua trash)
```

Sejak 2026-11-11, RM pasangan (`paired_fg_id`) juga masuk trash saat FG-nya di-soft delete, dan kembali saat FG-nya di-restore. Delete RM langsung tidak memindahkan FG. Aturan terbaru ada di [docs modul FG](../../../../../../docs/modules/inventory/fg/README.md#business-rules) (T1–T6).

---

## 3. DTO / Schema (SSOT)

**File:** `src/modules/application/inventory/rm/rm.schema.ts`

> Schema berikut diambil verbatim dari `src/modules/application/inventory/rm/rm.schema.ts` (verified ✅).

```ts
import { z } from "zod";
import { SupplierSource, SupplierCurrency } from "@prisma/client";
import { zDate, zQueryBool, zQueryNumber } from "../../lib/boundary.js";

export const SupplierRefSchema = z.object({
    name:      z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    country:   z.string().trim().min(1, "Negara supplier wajib diisi").max(100),
    source:    z.enum(SupplierSource).default("LOCAL"),
    currency:  z.enum(SupplierCurrency).default("IDR"),
    addresses: z.string().trim().nullable().optional(),
    phone:     z.string().trim().max(20).nullable().optional(),
});

export const RequestSupplierMaterialSchema = z
    .object({
        supplier_slug: z.string().trim().min(1).optional(),
        supplier:      SupplierRefSchema.optional(),
        unit_price:    z.number().min(0),
        min_buy:       z.number().min(0).nullable().optional(),
        lead_time:     z.number().int().positive().nullable().optional(),
        is_preferred:  z.boolean().default(false),
    })
    .refine((v) => v.supplier_slug != null || v.supplier != null, {
        message: "Tiap entry butuh `supplier_slug` (existing) atau objek `supplier` (inline-create)",
    });
export type RequestSupplierMaterialDTO = z.input<typeof RequestSupplierMaterialSchema>;

export const RequestRMSchema = z.object({
    barcode:          z.string().trim().max(50).nullable().optional(),
    name:             z.string().trim().min(1, "Nama material wajib diisi").max(255),
    min_stock:        z.number().min(0).nullable().optional(),
    unit:             z.string().trim().min(1, "Unit tidak boleh kosong"),
    raw_mat_category: z.string().trim().optional(),
    suppliers:        z.array(RequestSupplierMaterialSchema).optional(),
});
export type RequestRMDTO = z.input<typeof RequestRMSchema>;

export const ResponseSupplierMaterialSchema = z.object({
    supplier_slug:     z.string(),
    supplier_name:     z.string(),
    supplier_country:  z.string().nullable(),
    supplier_source:   z.enum(SupplierSource),
    supplier_currency: z.enum(SupplierCurrency),
    unit_price:        z.number(),
    min_buy:           z.number().nullable(),
    lead_time:         z.number().nullable(),
    is_preferred:      z.boolean(),
});

export const ResponseRMSchema = z.object({
    slug:             z.string(),
    barcode:          z.string().nullable(),
    name:             z.string(),
    min_stock:        z.number().nullable(),
    unit:             z.string().nullable(),
    raw_mat_category: z.object({ slug: z.string(), name: z.string() }).nullable(),
    suppliers:        z.array(ResponseSupplierMaterialSchema).default([]),
    updated_by:       z.string().nullable(),
    created_at:       zDate,
    updated_at:       zDate.nullable(),
    deleted_at:       zDate.nullable(),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;

export const RM_SORT_KEYS = ["barcode", "name", "updated_at", "created_at", "category"] as const;

export const QueryRMSchema = z.object({
    category_slug: z.string().trim().optional(),
    unit_slug:     z.string().trim().optional(),
    supplier_slug: z.string().trim().optional(),
    trash:         zQueryBool.default(false).optional(),
    page:          zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
    take:          zQueryNumber.pipe(z.number().int().positive().max(100)).default(25).optional(),
    search:        z.string().trim().optional(),
    sortBy:         z.enum(RM_SORT_KEYS).default("updated_at").optional(),
    sortOrder:      z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().trim().optional(),
});
export type QueryRMDTO = z.infer<typeof QueryRMSchema>;

export const ParamRMSchema = z.object({
    slug: z.string().trim().min(1, "Slug raw material tidak valid"),
});
export type ParamRMDTO = z.infer<typeof ParamRMSchema>;
```

### Field table — Request (RequestRMSchema)

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `barcode` | `string \| null` | — | `null` | Max 50 char. Unique di DB. Opsional — boleh null |
| `name` | `string` | ✅ | — | Max 255 char. Sumber slug |
| `min_stock` | `number \| null` | — | `null` | Min 0. Desimal (Decimal 18,2) |
| `unit` | `string` | ✅ | — | Nama unit → getOrCreate |
| `raw_mat_category` | `string` | — | — | Nama kategori → getOrCreate. Opsional |
| `suppliers` | `array` | — | `[]` | Array entry supplier. Tiap entry wajib punya `supplier_slug` ATAU `supplier` |

### Field table — RequestSupplierMaterialSchema (per entry)

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `supplier_slug` | `string` | — | — | Slug supplier existing. XOR `supplier` |
| `supplier` | `object` | — | — | Inline-create data supplier. XOR `supplier_slug` |
| `supplier.name` | `string` | (jika inline) | — | Nama supplier baru |
| `supplier.country` | `string` | (jika inline) | — | Wajib diisi saat inline-create |
| `supplier.source` | `LOCAL\|IMPORT` | — | `LOCAL` | |
| `supplier.currency` | `IDR\|USD\|CNY\|EUR` | — | `IDR` | |
| `supplier.addresses` | `string \| null` | — | — | |
| `supplier.phone` | `string \| null` | — | — | Max 20 char |
| `unit_price` | `number` | ✅ | — | Min 0. Harga per unit dari supplier ini |
| `min_buy` | `number \| null` | — | `null` | Min order quantity |
| `lead_time` | `number (int) \| null` | — | `null` | Hari lead time |
| `is_preferred` | `boolean` | — | `false` | Tandai supplier utama |

### Field table — Response (ResponseRMSchema)

| Field | Type | Nullable | Notes |
|---|---|---|---|
| `slug` | `string` | ❌ | URL-safe. Dari `name`. Immutable setelah create |
| `barcode` | `string` | ✅ | Unique atau null |
| `name` | `string` | ❌ | |
| `min_stock` | `number` | ✅ | Decimal dikonversi ke `number` di service |
| `unit` | `string` | ✅ | Nama unit (bukan ID) |
| `raw_mat_category` | `{ slug, name } \| null` | ✅ | Object dengan slug + nama |
| `suppliers` | `array` | ❌ (default `[]`) | Daftar supplier material. Lihat tabel berikut |
| `updated_by` | `string` | ✅ | Email aktor terakhir mutasi (set saat create/update) |
| `created_at` | `Date` | ❌ | ISO 8601 UTC |
| `updated_at` | `Date` | ✅ | Nullable karena `DateTime? @updatedAt` di Prisma |
| `deleted_at` | `Date` | ✅ | Non-null = di trash |

### Field table — ResponseSupplierMaterialSchema (per entry)

| Field | Type | Nullable | Notes |
|---|---|---|---|
| `supplier_slug` | `string` | ❌ | |
| `supplier_name` | `string` | ❌ | |
| `supplier_country` | `string` | ✅ | |
| `supplier_source` | `LOCAL\|IMPORT` | ❌ | |
| `supplier_currency` | `IDR\|USD\|CNY\|EUR` | ❌ | |
| `unit_price` | `number` | ❌ | Decimal → number |
| `min_buy` | `number` | ✅ | Decimal → number |
| `lead_time` | `number` | ✅ | Integer |
| `is_preferred` | `boolean` | ❌ | |

### Enums

```ts
// Prisma enum — available from @prisma/client
enum SupplierSource   { LOCAL, IMPORT }
enum SupplierCurrency { IDR, USD, CNY, EUR }
```

---

## 4. Routing

| Method | Path | Permission | Body / Query | Status | Main errors |
|---|---|---|---|---|---|
| GET | `/` | `inventory:rm:read` | `QueryRMSchema` | 200 | 401, 403, 422 |
| POST | `/` | `inventory:rm:write` | `RequestRMSchema` | 201 | 400 dup barcode, 404 supplier, 401, 403, 422 |
| GET | `/:slug` | `inventory:rm:read` | — | 200 | 404, 401, 403 |
| PUT | `/:slug` | `inventory:rm:write` | `RequestRMSchema.partial()` | 200 | 400 dup barcode, 404 RM/supplier, 401, 403, 422 |
| DELETE | `/:slug` | `inventory:rm:delete` | — | 200 | 400 already deleted, 404, 401, 403 |
| PATCH | `/restore/:slug` | `inventory:rm:write` | — | 200 | 400 not in trash, 404, 401, 403 |
| DELETE | `/force/:slug` | `inventory:rm:delete` | — | 200 | 400 not in trash, 404, 401, 403 |
| DELETE | `/clean` | `inventory:rm:delete` | — | 200 | 400 trash empty, 401, 403 |
| GET | `/export` | `inventory:rm:read` | `QueryRMSchema` | 200 `text/csv` | 400 >50 000 rows, 401, 403 |
| POST | `/import/preview` | `inventory:rm:read` | multipart `file` | **201** | 400, 413, 401, 403 |
| POST | `/import/execute` | `inventory:rm:write` | `{ import_id, mode }` | **202** | 400, 409, 401, 403 |
| GET | `/import/status/:import_id` | `inventory:rm:read` | — | 200 | 404, 401, 403 |

**Route ordering (critical):** `/clean`, `/restore/:slug`, `/force/:slug` didaftarkan SEBELUM `/:slug` di Hono. Hono match top-down.

### Query params — GET /

| Param | Type | Default | Notes |
|---|---|---|---|
| `category_slug` | `string` | — | Filter by kategori slug |
| `unit_slug` | `string` | — | Filter by unit slug |
| `supplier_slug` | `string` | — | Filter RM yang punya supplier tertentu |
| `trash` | `boolean` | `false` | `true` = tampilkan yang sudah dihapus |
| `search` | `string` | — | Full-text: name, barcode, unit name, category name, supplier name |
| `sortBy` | `barcode\|name\|updated_at\|created_at\|category` | `updated_at` | |
| `sortOrder` | `asc\|desc` | `desc` | |
| `page` | `number` | `1` | |
| `take` | `number (max 100)` | `25` | |
| `visibleColumns` | `string` | — | **Export only.** Comma-separated key list (dari `RM_EXPORT_ALL_HEADERS`). Contoh: `slug,name,barcode,currency,priceIdr`. Jika tidak dikirim → semua kolom |

---

## 5. Database / Index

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

model SupplierMaterial {
  id              Int         @id @default(autoincrement())
  supplier_id     Int
  raw_material_id String
  unit_price      Decimal     @db.Decimal(20, 4)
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

**Migration:** `inventory_rm_init`

**Index rationale:**

| Index | Alasan |
|---|---|
| `@@index([deleted_at])` | Filter trash/aktif — query paling sering |
| `@@index([deleted_at, updated_at])` | Composite: trash mode + default sort |
| `@@index([updated_at])` | Default sort `sortBy=updated_at` |
| `@@index([created_at])` | Sort `sortBy=created_at` |
| `@@index([name])` | Sort `sortBy=name` + search |
| `@@index([unit_id])` | FK join + filter `unit_slug` |
| `@@index([raw_mat_categories_id])` | FK join + filter `category_slug` |
| `@@unique([supplier_id, raw_material_id])` | Upsert pivot tanpa duplikat |
| `@@index([raw_material_id])` | Lookup pivot per RM |
| `@@index([supplier_id])` | Lookup pivot per Supplier + filter `supplier_slug` |

**Catatan relasi:**
- `RawMaterial.unit_id` → `Unit.id` (`onDelete: SetNull`) — hapus Unit tidak hapus RM
- `RawMaterial.raw_mat_categories_id` → `RawMatCategories.id` (`onDelete: Restrict`) — hapus Kategori diblok jika masih ada RM
- `SupplierMaterial.raw_material_id` → `RawMaterial.id` (`onDelete: Cascade`) — hard-delete RM juga hapus pivot

---

## 6. Error Catalog

| HTTP | Kelas | Message | Trigger |
|---|---|---|---|
| 400 | `BadRequestError` | `Barcode telah digunakan, tolong ubah dengan barcode lainnya` | P2002 — `barcode` duplikat saat create/update |
| 404 | `NotFoundError` | `Raw material tidak ditemukan` | slug tidak ada, atau sudah di-hard-delete, atau `deleted_at` tidak null saat `detail()` |
| 404 | `NotFoundError` | `Supplier tidak ditemukan` | `supplier_slug` tidak ada atau sudah hard-deleted di DB saat resolve |
| 400 | `BadRequestError` | `Supplier sudah dihapus, restore dulu via halaman Supplier` | `supplier.deleted_at != null` setelah inline-create upsert |
| 400 | `BadRequestError` | `Raw material sudah berada pada status deleted` | `softDelete()` dipanggil saat `deleted_at` sudah non-null |
| 400 | `BadRequestError` | `Pindahkan ke trash dulu sebelum hapus permanen` | `forceDelete()` dipanggil saat `deleted_at` masih null |
| 400 | `BadRequestError` | `Tidak ada raw material yang akan dihapus` | `clean()` dipanggil saat tidak ada record dengan `deleted_at != null` |
| 401 | `UnauthorizedError` | `Bearer token required` | Tidak ada header Authorization |
| 403 | `ForbiddenError` | `Permission required: inventory:rm:<action>` | Tidak punya permission |
| 422 | `ValidationError` | _(Zod issues array)_ | Payload tidak valid |

---

## 7. Testing

**Unit tests (service):** `src/test/inventory/rm/rm.service.test.ts`

```bash
bun test src/test/inventory/rm/rm.service.test.ts
```

Suite:
- `rmService.list` — paginated shape, exclude deleted by default, include when `trash=true`, filter by `category_slug`, Decimal → number
- `rmService.detail` — returns RM with relations, 404 unknown slug
- `rmService.create` — slug dari name, collision append `-2`, inline-create unit+category, reuse existing unit, link existing supplier via `supplier_slug`, inline-create supplier via `supplier`, 400 dup barcode, 404 supplier_slug not found, 400 soft-deleted supplier
- `rmService.update` — partial update, absent suppliers not touched, `suppliers: []` clears all, 400 dup barcode, 404 unknown slug
- `rmService.softDelete` — sets `deleted_at`, 400 already deleted, 404 unknown
- `rmService.restore` — clears `deleted_at`, 400 not in trash, 404 unknown
- `rmService.forceDelete` — hard delete + cascade pivot, 400 not in trash, 404 unknown
- `rmService.clean` — deleteMany semua trash, returns count, 400 trash empty

**Integration tests (routes):** `src/test/inventory/rm/rm.routes.test.ts`

```bash
bun test src/test/inventory/rm/rm.routes.test.ts
```

Suite: semua endpoint CRUD + export + 401/403 gating + `ResponseRMSchema.safeParse()` contract test + `describe("Master endpoints")` untuk `/api/app/master/unit` dan `/api/app/master/rm-category`.

**Import tests:** `src/test/inventory/rm/import/` — lihat [import/README.md](./import/README.md#7-testing).

---

## 8. Add-Feature Checklist

Saat menambah endpoint atau field baru ke modul ini:

- [ ] Tambah field ke `RequestRMSchema` / `ResponseRMSchema` di `rm.schema.ts`
- [ ] Tulis failing test dulu (TDD)
- [ ] Update service — pastikan tidak ada N+1, gunakan `$transaction` jika ≥2 mutasi
- [ ] Tambah `@@index` di schema jika field baru dipakai di `where` / `orderBy`
- [ ] Update migration: `bunx prisma migrate dev --name <desc>`
- [ ] Update controller — tetap thin, pastikan `logActivity` terpanggil
- [ ] Update route — `validate()` pada setiap mutating route, perhatikan ordering spesifik-sebelum-dynamic
- [ ] `rtk tsc --noEmit` — zero errors
- [ ] `bun test src/test/inventory/rm/` — semua pass
- [ ] Update `frontend-integration.md` (field table + FE mirror schema)
- [ ] Update Postman collection
- [ ] Jika menyentuh import/export: update `import/README.md` dan `import/frontend-integration.md`

---

## 9. Cross-references

- [Global conventions](../../../CONVENTIONS.md)
- [Error handling](../../../ERROR_HANDLING.md)
- [Auth](../../../AUTH.md)
- [Spec (core)](../../../superpowers/specs/2026-06-29-inventory-rm-core-design.md)
- [Plan (core)](../../../superpowers/plans/2026-06-29-inventory-rm-core.md)
- [Spec (import SOP redesign)](../../../superpowers/specs/2026-07-04-rm-import-sop-redesign-design.md)
- [Plan (import SOP redesign)](../../../superpowers/plans/2026-07-04-rm-import-sop-redesign.md)
- [Spec (export redesign)](../../../superpowers/specs/2026-07-06-rm-export-redesign.md)
- [Plan (export redesign)](../../../superpowers/plans/2026-07-06-rm-export-redesign.md)
- [Frontend integration](./frontend-integration.md)
- [Import module docs](./import/README.md)
- [Import frontend integration](./import/frontend-integration.md)
- [Stock module docs](./stock/README.md)
- [Stock frontend integration](./stock/frontend-integration.md)
- [Supplier module docs](../../suppliers/README.md)
- [Inventory FG docs](../fg/README.md)
- Postman: folder `Inventory > RM`
## Forecast parameter write authorization

Master RM writes still require `inventory:rm:write`. POST create and PUT edit
additionally require `inventory:rm-forecast:write` when the request explicitly
supplies `z_value`, including zero or null. Missing permission returns standard
403 before any mutation. Omitted fields allow creation defaults or preserve
existing values on edits. System claims retain their existing bypass.

POST `/api/app/inventory/rm/import/execute` additionally requires Forecast write
when valid cached rows supply a Z-value; files omitting it remain available to
Master writers. Permission denial releases the import lock and does not enqueue
a worker job. Preview and status permissions are unchanged. Read masking remains
independent under `inventory:rm-forecast:read`.

## FG paired RM link

`GET /api/app/inventory/rm` takes the optional `paired` filter and an exact `barcode` (which also finds an RM in Trash), and each row carries the optional `is_paired`. A paired RM keeps the unit of its paired FG and cannot become Others in RM edit, the RM Others bulk action, and RM import (422 `PAIR_UNIT_LOCKED`, or a row error). The rules live in [docs/modules/inventory/fg](../../../../../../docs/modules/inventory/fg/README.md) (P11–P15).
