# Module: Inventory / RM (Raw Material)

> **Status:** ✅ **BACKEND IMPLEMENTED.** Kode ada di `api/src/modules/application/inventory/rm/` (schema/service/controller/route) + migration `inventory_rm_init` + test `api/src/test/inventory/rm/` (22 test hijau, `rtk tsc` bersih untuk scope ini). Dokumen ini = source of truth kontrak BE↔FE. Arsitektur diadaptasi dari `api_temp/src/module/application/inventory/rm/` ke konvensi `api/` sekarang (handler/service **fungsi terekspor**, `validate`/`getValidated`, `logActivity`). **FE belum dibuat** → `frontend-dev-flow`.

**Base path**: `/api/app/inventory/rm`
**Source (rencana)**: `api/src/modules/application/inventory/rm/`
**Tests (rencana)**: `api/src/test/inventory/rm/*.test.ts`
**Prisma model**: `RawMaterial` + `Unit` (shared dengan FG — CRUD master di [`../unit/`](../unit/README.md)), `RawMatCategories` (lookup, inline-create) + `Supplier`, `SupplierMaterial` (relasi harga/sumber)

Raw Material = bahan baku (mis. fragrance oil, packaging) yang dipakai produksi. Scope ini menangani **master data RM**: CRUD bahan baku, relasi multi-supplier (harga/MOQ/lead time), soft-delete (trash) + restore + clean permanen, pencarian/filter/sort + pagination, dan export CSV.

> **Catatan khusus (baca sebelum integrasi):**
> 0. **(2026-06-05) Unit jadi optional + flat string** — mirror pola FG. Request `unit` nullable+optional, Response `unit: string | null`, DB `unit_id Int?` dengan `onDelete: SetNull`. Sub-module Unit CRUD pindah ke [`../unit/README.md`](../unit/README.md) (route `/api/app/inventory/units`), karena `Unit` shared dengan FG.
> 1. **Soft-delete via `deleted_at`, BUKAN status.** `RawMaterial` **tidak punya** kolom status sama sekali (berbeda dari referensi `api_temp` yang memetakan bulk-status `ACTIVE`/`DELETE` ke `deleted_at`). Lifecycle murni trash. Trash view = `?trash=true`. Delete/restore/clean = endpoint sendiri (lihat §4). **Tidak ada** endpoint `status`/`bulk-status`.
> 2. **`suppliers[]` = multi-supplier inline.** Tiap entry me-link supplier yang **sudah ada** (`supplier_id`) **atau** membuat supplier baru inline (`supplier: { name, country, source }`). CRUD Supplier mandiri **di-skip** (sub-module). `unit` & `raw_mat_category` di request = string (nama) → service `getOrCreateSlug` jadi `*_id`; di response = objek `{ id, name(, slug) }`.
> 3. **Legacy single-supplier dibuang.** Field root `supplier_id`/`price`/`min_buy`/`lead_time` dari `api_temp` **tidak** dibawa — sumber tunggal `suppliers[]` (kontrak bersih untuk `api`/`app` baru).
> 4. **`Decimal` → `Number`.** `min_stock`, `unit_price`, `min_buy` disimpan `Decimal` di DB; service meng-coerce ke `number` (JSON-safe) sebelum response.
>
> 🔁 **Picker untuk modul lain → pakai `master/rm`, BUKAN list di sini.** Form yang butuh select RM (recipes, BOM, purchase-order, transfer, stock-adjustment) konsumsi [`/api/app/master/rm`](../../master/rm/README.md) — payload ramping & cache stabil + dukungan scanner barcode (search startsWith). Mutasi di `inventory/rm` ini **wajib** invalidate `["master.rm"]` di FE (lihat [`../../master/README.md` §3](../../master/README.md)).

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List RM (paginated) | `GET /api/app/inventory/rm` | filter `category_id`/`unit_id`/`supplier_id`, `search`, sort whitelist, `trash` toggle |
| Detail RM | `GET /api/app/inventory/rm/:id` | RM + unit + category + suppliers[] |
| Tambah RM | `POST /api/app/inventory/rm` | **201**; inline-create `Unit` (shared FG)/`RawMatCategories`; `suppliers[]` link/inline-create supplier; `barcode` unik |
| Update RM | `PUT /api/app/inventory/rm/:id` | partial; inline-create unit/category bila berubah; sync `suppliers[]` (upsert/clear) |
| Soft-delete | `DELETE /api/app/inventory/rm/:id` | set `deleted_at = now()` |
| Bulk soft-delete | `DELETE /api/app/inventory/rm/bulk` | `{ ids[] }` → set `deleted_at` |
| Hard-delete (permanen) | `DELETE /api/app/inventory/rm/force/:id` | hapus permanen 1 RM; **wajib sudah di trash** (`deleted_at != null`) |
| Bulk hard-delete (permanen) | `DELETE /api/app/inventory/rm/bulk/force` | `{ ids[] }` → hapus permanen; **hanya** yang di trash |
| Restore | `PATCH /api/app/inventory/rm/restore/:id` | clear `deleted_at` (keluar dari trash) |
| Clean (hapus permanen) | `DELETE /api/app/inventory/rm/clean` | hard-delete semua yang `deleted_at != null` |
| Export CSV | `GET /api/app/inventory/rm/export` | filter sama dgn list; header roundtrip-ready; `visibleColumns` + grup supplier |
| Google Sheet sync | sub-modul [`./sheet/`](./sheet/README.md) | outbound DB→Sheet via BullMQ; mutasi RM auto-enqueue; 2 endpoint resync (`/sheet/resync/:id`, `/sheet/resync-failed`). Off-by-default (`RM_SHEET_SYNC_ENABLED=false`). |

### Out of scope (tidak dihandle di sini, fase berikutnya)

- **Sub-modul CRUD mandiri `units` / `categories` / `suppliers`** — di-skip. RM create/update meng-_inline-create_ unit & category via `getOrCreateSlug`, dan inline-create/link supplier via `suppliers[]`. Endpoint CRUD lookup terpisah menyusul (lihat [`../README.md`](../README.md)).
- **Import file (CSV/XLSX async, BullMQ + Redis)** — ✅ **sudah dibangun** di sub-modul [`./import/`](./import/README.md). Export RM core kini memakai `RM_IMPORT_HEADERS` (dari `import/import.schema.ts`) → **round-trip export→import aktif** (file hasil export langsung importable tanpa edit header).
- **`clean()` cascade lintas modul** — referensi `clean()` cek FK ke `Recipes`/`PurchaseOrderItem`/`ProductionOrderItem` (409 bila terpakai) + hapus `StockMovement`. Model-model itu **belum ada** di `api`, jadi pre-check FK & cleanup stock **ditunda**. `clean()` RM sekarang **hanya** hard-delete `RawMaterial` yang sudah soft-deleted. Pre-check 409 ditambah saat modul Recipe/Purchase/Production ada.
- **Stok gudang** (`RawMaterialInventory`, `Warehouse`) & **relasi turunan** (`recipes`, `po_items`, `production_order_items`, dst.) — tidak diikutkan di kontrak RM sekarang; disambung saat modul terkait dibangun.
- **Endpoint `status` / `bulk-status`** — tidak ada (RawMaterial tanpa kolom status).

---

## 2. Arsitektur & Flow

### Layer map

```text
┌──────────── inventory/rm/rm.route.ts ────────────────────┐
│ Hono router, base /api/app/inventory/rm                   │
│ gate: authMiddleware + requireActive (warisi dari parent  │
│ inventory.route.ts → app.route("/api/app/inventory", …))  │
│ specific paths (export, bulk, bulk/force, restore/:id,    │
│   force/:id, clean)                                        │
│ DIDAFTAR SEBELUM "/:id" (urutan Hono penting)             │
└──────────────────────┬────────────────────────────────────┘
                       ▼
┌──────────── rm.controller.ts (handler fn terekspor) ─────┐
│ getValidated<T>(c, "json"|"query"|"param")                │
│ panggil rmService.*                                       │
│ logActivity(c, "CREATE|UPDATE|DELETE|CLEAN", desc)        │
│ ApiResponse.sendSuccess(c, data, <code>, query?)          │
└──────────────────────┬────────────────────────────────────┘
                       ▼
┌──────────── rm.service.ts (fungsi terekspor) ────────────┐
│ buildRMWhere / buildRMOrderBy (helpers)                   │
│ normalizeSuppliers (set/clear/skip) + syncSuppliers       │
│ $transaction: getOrCreateSlug(unit/category) +            │
│   getOrCreateSupplier(inline) + supplier_materials upsert │
│ Decimal → Number coercion (JSON-safe)                     │
│ P2002 → 400 (barcode); P2003/P2025 → 404 (supplier)       │
│ soft-delete via deleted_at                                │
└──────────────────────┬────────────────────────────────────┘
                       ▼  (export: ExcelJS csv.writeBuffer)
              Prisma → PostgreSQL
```

### Mermaid: Create flow (dengan inline supplier)

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as rm.route
    participant C as rm.controller
    participant S as rmService
    participant DB as Prisma/PG

    FE->>R: POST /api/app/inventory/rm + Bearer
    R->>R: authMiddleware + requireActive
    R->>R: validate("json", RequestRMSchema)
    R->>C: createHandler(c)
    C->>S: rmService.create(body)
    S->>DB: BEGIN TX
    S->>DB: getOrCreateSlug(unit) + getOrCreateSlug(raw_mat_category?)
    loop tiap suppliers[]
        alt entry pakai supplier (inline-create)
            S->>DB: getOrCreateSupplier({ name, country, source })
        else entry pakai supplier_id (existing)
            S->>DB: pakai supplier_id apa adanya
        end
    end
    S->>DB: rawMaterial.create({ ...rest, unit_id, raw_mat_categories_id, supplier_materials.createMany })
    alt sukses
        DB-->>S: row (include unit, category, supplier_materials.supplier)
        S-->>C: ResponseRMDTO (Decimal→Number)
        C->>DB: logActivity("CREATE", "RM {name}")
        C-->>FE: 201 { status:"success", data }
    else barcode duplikat (P2002)
        S-->>C: throw ApiError(400, "Barcode telah digunakan, …")
        C-->>FE: 400 { status:"error", message }
    else supplier_id tak ada (P2003/P2025)
        S-->>C: throw ApiError(404, "Supplier tidak ditemukan")
        C-->>FE: 404 { status:"error", message }
    end
```

### Mermaid: Soft-delete → Restore → Clean

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as rm.controller
    participant S as rmService
    participant DB as Prisma/PG

    U->>C: DELETE /:id  (soft-delete)
    C->>S: softDelete(id)
    S->>DB: rawMaterial.update { deleted_at: now() }
    C-->>U: 200 (masuk trash, ?trash=true)

    U->>C: PATCH /restore/:id
    C->>S: restore(id)
    S->>DB: rawMaterial.update { deleted_at: null }
    C-->>U: 200 (kembali aktif)

    U->>C: DELETE /clean
    C->>S: clean()
    S->>DB: rawMaterial.deleteMany { deleted_at: { not: null } }
    C-->>U: 200 { deleted: count } (permanen)
```

---

## 3. DTO / Schema (SSOT)

**Source (rencana)**: `api/src/modules/application/inventory/rm/rm.schema.ts`. Semua DTO ditarik dari Zod yang sama. **FE wajib mirror 1:1** — lihat [`./frontend-integration.md`](./frontend-integration.md).

> Enum di-import dari Prisma generated: `import { SupplierSource } from "../../../../generated/prisma/enums.js";` (Prisma v6 const-object enum; `z.enum(SupplierSource)` valid di Zod v4).

### 3.1 `RequestSupplierMaterialSchema` — elemen `suppliers[]`

**Zod chain (verbatim rancangan)**:

```ts
// Supplier inline-create: dipakai saat entry tidak punya supplier_id.
export const SupplierRefSchema = z.object({
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    country: z.string().min(1, "Negara supplier wajib diisi").max(100),
    source: z.enum(SupplierSource).default("LOCAL").optional(),
    addresses: z.string().optional(),          // default "" saat create (kolom DB non-null)
    phone: z.string().max(20).nullable().optional(),
});

export const RequestSupplierMaterialSchema = z
    .object({
        supplier_id: z.coerce.number().int().positive().optional(), // link existing
        supplier: SupplierRefSchema.optional(),                     // inline-create
        unit_price: z.coerce.number().min(0),
        min_buy: z.coerce.number().min(0).nullable().optional(),
        lead_time: z.coerce.number().int().positive().nullable().optional(),
        is_preferred: z.boolean().default(false),
    })
    .refine((v) => v.supplier_id != null || v.supplier != null, {
        message: "Tiap supplier butuh `supplier_id` (existing) atau objek `supplier` (inline-create)",
    });
export type RequestSupplierMaterialDTO = z.input<typeof RequestSupplierMaterialSchema>;
```

| Field | Type | Required | Default | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `supplier_id` | `number` | ⚠️ salah satu | — | link supplier existing (FK). Wajib **jika** `supplier` absent. |
| `supplier` | `SupplierRef` | ⚠️ salah satu | — | inline-create supplier baru. Wajib **jika** `supplier_id` absent. |
| `supplier.name` | `string` | ✅ (bila inline) | — | `min(1)`, `max(100)`; service slugify → upsert by slug |
| `supplier.country` | `string` | ✅ (bila inline) | — | `min(1)`, `max(100)` |
| `supplier.source` | `enum SupplierSource` | ❌ | `LOCAL` | `LOCAL`/`IMPORT` |
| `supplier.addresses` | `string` | ❌ | `""` | kolom DB non-null → service default `""` bila absent |
| `supplier.phone` | `string \| null` | ❌ | — | `max(20)` |
| `unit_price` | `number` | ✅ | — | coerce, `min(0)`; Decimal(18,2) di DB |
| `min_buy` | `number \| null` | ❌ | — | coerce, `min(0)`; MOQ |
| `lead_time` | `number \| null` | ❌ | — | int, `>0`; hari |
| `is_preferred` | `boolean` | ❌ | `false` | supplier utama |

### 3.2 `RequestRMSchema` — POST / & (partial) PUT /:id

```ts
export const RequestRMSchema = z.object({
    barcode: z
        .string({ error: "Barcode tidak valid" })
        .max(50, "Barcode material tidak boleh lebih dari 50 karakter")
        .nullable()
        .optional(),
    name: z
        .string({ error: "Nama material tidak boleh kosong" })
        .max(255, "Nama material tidak boleh lebih dari 255 karakter"),
    min_stock: z.coerce.number().min(0).nullable().optional(),
    unit: z.string().min(1, "Unit tidak boleh kosong"),
    raw_mat_category: z.string().optional(),
    suppliers: z.array(RequestSupplierMaterialSchema).optional(),
});
export type RequestRMDTO = z.infer<typeof RequestRMSchema>; // BE: service konsumsi data ter-parse (FE mirror pakai z.input)
```

| Field | Type | Required | Default | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `barcode` | `string \| null` | ❌ | — | `max(50)` | unik (`@unique`); P2002 → 400 |
| `name` | `string` | ✅ | — | `max(255)` | — |
| `min_stock` | `number \| null` | ❌ | — | coerce, `min(0)` | Decimal(18,2) |
| `unit` | `string` | ✅ | — | `min(1)` | nama unit; service `getOrCreateSlug` → `unit_id` |
| `raw_mat_category` | `string` | ❌ | — | — | nama kategori; service `getOrCreateSlug` → `raw_mat_categories_id` |
| `suppliers` | `RequestSupplierMaterial[]` | ❌ | — | — | absent = skip (PUT) / kosong array = clear semua |

> **PUT /:id** memakai `RequestRMSchema.partial()` → semua field optional; absent = tidak diubah (CONVENTIONS §6). `suppliers` absent → relasi supplier tidak disentuh; `suppliers: []` → hapus semua relasi supplier RM ini.

### 3.3 `ResponseRMSchema` / `ResponseRMDTO`

```ts
export const ResponseSupplierMaterialSchema = z.object({
    supplier_id: z.number(),
    supplier_name: z.string(),
    supplier_country: z.string(),
    supplier_source: z.enum(SupplierSource).nullable().optional(),
    unit_price: z.number(),
    min_buy: z.number().nullable().optional(),
    lead_time: z.number().nullable().optional(),
    is_preferred: z.boolean(),
});

export const ResponseRMSchema = z.object({
    id: z.number(),
    barcode: z.string().nullable(),
    name: z.string(),
    min_stock: z.number().nullable().optional(),
    unit: z.string().nullable(),
    raw_mat_category: z.object({ id: z.number(), name: z.string(), slug: z.string() }).optional(),
    suppliers: z.array(ResponseSupplierMaterialSchema).default([]),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date().nullable(),
    deleted_at: z.coerce.date().nullable(),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;
```

**Transformasi service** (post-processing — FE harus tahu):

| Field response | Sumber Prisma | Transformasi service |
| :--- | :--- | :--- |
| `min_stock` | `RawMaterial.min_stock` (Decimal) | `Number(...)` (`null` bila kosong) |
| `unit` | `RawMaterial.unit?.name` | flat string (mirror FG; `null` kalau tak ada) |
| `raw_mat_category` | `RawMaterial.raw_mat_category?` | `{ id, name, slug }` (absent bila null) |
| `suppliers[].unit_price` / `min_buy` | `SupplierMaterial.*` (Decimal) | `Number(...)` |
| `suppliers[].supplier_name/country/source` | `SupplierMaterial.supplier.{name,country,source}` | flatten |

> **Detail (GET /:id)** = `ResponseRMSchema` (RM + unit + category + suppliers[]). Relasi `recipes`/stok/PO **ditunda** (lihat §1 Out of scope).

### 3.4 `QueryRMSchema` — GET / & GET /export

```ts
export const RM_SORT_KEYS = ["barcode", "name", "updated_at", "created_at", "category"] as const;

export const QueryRMSchema = z.object({
    category_id: z.coerce.number().int().positive().optional(),
    unit_id: z.coerce.number().int().positive().optional(),
    supplier_id: z.coerce.number().int().positive().optional(),
    trash: z.coerce.boolean().default(false).optional(),

    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),

    search: z.string().optional(),
    sortBy: z.enum(RM_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().optional(),
});
export type QueryRMDTO = z.infer<typeof QueryRMSchema>;
```

| Param | Type | Default | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `category_id` | `number` | — | `>0` | filter FK kategori |
| `unit_id` | `number` | — | `>0` | filter FK unit |
| `supplier_id` | `number` | — | `>0` | filter `supplier_materials.some` |
| `trash` | `boolean` | `false` | — | `true` → `deleted_at != null`; default `false` → `deleted_at: null` |
| `page` | `number` | `1` | `>0` | — |
| `take` | `number` | `25` | `1..100` | diturunkan dari max 500 (referensi) ke **100** (CONVENTIONS §5) |
| `search` | `string` | — | — | ILIKE `name`, `barcode` (startsWith), `unit.name`, `category.name`, `supplier.name` |
| `sortBy` | `enum` | `updated_at` | whitelist | map di service (`category`→`raw_mat_category.name`) |
| `sortOrder` | `enum` | `desc` | `asc`/`desc` | — |
| `visibleColumns` | `string` | — | CSV string | hanya untuk export — pilih kolom (`id1,id2,…`) |

> **Adaptasi penting (vs referensi `api_temp`):**
> - Param `status: actived|deleted` **diganti** `trash: boolean` (FG-style; RawMaterial tanpa kolom status).
> - `take` max 500 → **100** (CONVENTIONS §5); `sortOrder` default `asc` → **`desc`** (harmonisasi dengan FG).

### 3.5 `BulkIdsRMSchema` / param

```ts
// bulk soft-delete (FG-style, tanpa status karena RawMaterial tak punya kolom status)
export const BulkIdsRMSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 raw material harus dipilih"),
});
export type BulkIdsRMDTO = z.infer<typeof BulkIdsRMSchema>;

// path :id (validate("param"))
export const RequestRMParamSchema = z.object({
    id: z.coerce.number().int().positive("ID raw material tidak valid"),
});
export type RequestRMParamDTO = z.infer<typeof RequestRMParamSchema>;
```

### 3.6 Enum referensi (Prisma — rancangan)

```prisma
enum SupplierSource {
  LOCAL
  IMPORT
}
```

Lokasi: `api/prisma/schema.prisma`. FE re-derive dari `@/shared/types` — **jangan duplikasi literal**.

> **Adaptasi enum (vs `api_temp`):** referensi memakai `STATUS { PENDING ACTIVE FAVOURITE BLOCK DELETE }` untuk `SupplierMaterial.status` & `RawMatCategories.status`. Field `status` itu **dibuang seluruhnya** dari rancangan RM — tidak pernah dipakai untuk logika apa pun (cuma disimpan, default `ACTIVE`), dan lifecycle sudah konsisten lewat `deleted_at` di `RawMaterial`. Relasi supplier hidup/mati mengikuti array `suppliers[]` (upsert + hard-delete via sync), jadi pivot `SupplierMaterial` **tidak butuh** kolom status maupun `deleted_at` sendiri.

---

## 4. Routing

Semua endpoint protected (Bearer) + account `ACTIVE` (gate diwarisi dari `inventory.route.ts`). Envelope & error → [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) / [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md).

> **Status code (match controller):** create = **201**; sisanya **200**. Tidak ada 202 (tak ada async/BullMQ — import di-skip). Tidak ada `status`/`bulk-status` (RawMaterial tanpa kolom status).

| # | Method | Path | Body / Query | Body type | Resp (status) | Error utama |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/inventory/rm` | `QueryRMDTO` | — | `{ data: ResponseRMDTO[], len }` (**200**) | 400 |
| 2 | POST | `/inventory/rm` | `RequestRMDTO` | JSON | `ResponseRMDTO` (**201**) | 400 dup barcode / 404 supplier |
| 3 | GET | `/inventory/rm/export` | `QueryRMDTO` | — | `text/csv` blob (**200**) | 400 too many rows |
| 4 | DELETE | `/inventory/rm/bulk` | `BulkIdsRMDTO` | JSON | `{ affected }` (**200**) | 400 / 404 |
| 5 | DELETE | `/inventory/rm/bulk/force` | `BulkIdsRMDTO` | JSON | `{ deleted }` (**200**) | 400 / 404 (tak ada di trash) |
| 6 | PATCH | `/inventory/rm/restore/:id` | — | — | `{}` (**200**) | 400 / 404 |
| 7 | DELETE | `/inventory/rm/force/:id` | — | — | `{}` (**200**) | 400 (belum di trash) / 404 |
| 8 | DELETE | `/inventory/rm/clean` | — | — | `{ deleted }` (**200**) | 400 kosong |
| 9 | PUT | `/inventory/rm/:id` | `Partial<RequestRMDTO>` | JSON | `ResponseRMDTO` (**200**) | 400 / 404 |
| 10 | GET | `/inventory/rm/:id` | — | — | `ResponseRMDTO` (**200**) | 404 |
| 11 | DELETE | `/inventory/rm/:id` | — | — | `{}` (**200**) | 400 / 404 |

> **Urutan registrasi Hono (wajib):** path spesifik (`/export`, `/bulk`, `/bulk/force`, `/restore/:id`, `/force/:id`, `/clean`) **didaftar sebelum** `/:id` agar tidak ter-_match_ ke handler `:id`. Mirror pola `rm.routes.ts` referensi.

**Header klien:** `Authorization: Bearer <accessToken>` (wajib semua); `Content-Type: application/json` (endpoint berbody JSON).

---

## 5. Database / Index

Model `RawMaterial` + lookup `Unit` (shared FG — model di file utama, CRUD di [`../unit/`](../unit/README.md)), `RawMatCategories` + relasi `Supplier`, `SupplierMaterial` di `api/prisma/schema.prisma`. Relasi ke modul belum-ada (`recipes`, `po_items`, `production_*`, `*_inventories`, dst.) **dibuang dulu**, disambung saat modul terkait dibangun.

```prisma
model RawMaterial {
  id                    Int       @id @default(autoincrement())
  barcode               String?   @unique @db.VarChar(50)
  name                  String    @db.VarChar(255)
  min_stock             Decimal?  @db.Decimal(18, 2)
  unit_id               Int?
  raw_mat_categories_id Int?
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
  @@index([name])
  @@index([deleted_at, updated_at])
  @@map("raw_materials")
}

// `Unit` model definisi utama ada di file `api/prisma/schema.prisma` — shared dengan FG.
// CRUD master Unit lihat [`../unit/README.md`](../unit/README.md) (route `/api/app/inventory/units`).

model RawMatCategories {
  id         Int           @id @default(autoincrement())
  name       String        @db.VarChar(255)
  slug       String        @unique @db.VarChar(255)
  created_at DateTime      @default(now())
  updated_at DateTime      @updatedAt
  raw_mat    RawMaterial[]

  @@index([name])
  @@index([updated_at])
  @@map("raw_mat_categories")
}

model Supplier {
  id                 Int                @id @default(autoincrement())
  name               String             @db.VarChar(100)
  addresses          String
  country            String             @db.VarChar(100)
  phone              String?            @unique @db.VarChar(20)
  slug               String?            @unique
  source             SupplierSource  @default(LOCAL)
  created_at         DateTime           @default(now())
  updated_at         DateTime           @updatedAt
  supplier_materials SupplierMaterial[]

  @@index([name])
  @@index([country])
  @@index([updated_at])
  @@index([source])
  @@map("suppliers")
}

model SupplierMaterial {
  id              Int         @id @default(autoincrement())
  supplier_id     Int
  raw_material_id Int
  unit_price      Decimal     @db.Decimal(18, 2)
  min_buy         Decimal?    @db.Decimal(18, 2)
  lead_time       Int?
  is_preferred    Boolean     @default(false)
  created_at      DateTime    @default(now())
  updated_at      DateTime    @updatedAt
  supplier        Supplier    @relation(fields: [supplier_id], references: [id], onDelete: Restrict)
  raw_material    RawMaterial @relation(fields: [raw_material_id], references: [id], onDelete: Cascade)

  @@unique([supplier_id, raw_material_id])
  @@index([raw_material_id])
  @@index([supplier_id])
  @@map("supplier_materials")
}
```

**Adaptasi vs referensi `api_temp`:**
- `RawMatCategories.status` (`STATUS`) **dibuang** — tak dipakai di kontrak RM (dan `STATUS` di `api` = enum akun). `RawMatCategories` jadi pure lookup slug-based.
- `SupplierMaterial.status` (`STATUS`) **dibuang seluruhnya** — tak pernah dipakai untuk logika; lifecycle konsisten via `deleted_at` di `RawMaterial`, relasi supplier mengikuti array `suppliers[]`. `Supplier.source` pakai enum `SupplierSource` — lihat §3.6.
- Semua relasi RawMaterial ke modul belum-ada (`recipes`, `po_items`, `production_order_items`, `transfer_items`, `rfq_items`, `receipt_items`, `vendor_return_items`, `rawmaterial_inventories`, `open_pos`, `need_overrides`, `purchase_drafts`) **dibuang dari rancangan**; disambung per modul saat dibangun.
- `@@index([deleted_at, updated_at])` dipertahankan (query trash + sort default).
- **FK referential action (migration `rm_fk_restrict`):** `unit`/`category`/`supplier` master pakai **`onDelete: Restrict`** — proteksi DB-level agar master tak terhapus selama dipakai (berdampingan dgn FK-guard di service; bukan `Cascade` yang berisiko menghapus RM/pivot tak sengaja). `SupplierMaterial.raw_material` tetap **`Cascade`** — hard-delete/`clean()` RawMaterial sengaja menghapus pivot-nya. Delete master yang masih dipakai → 400 (guard service; P2003 di-map ke 400 sebagai jaring pengaman).

**Pemetaan query → index:**

| Query (service) | `where`/`orderBy` | Index |
| :--- | :--- | :--- |
| list default | `deleted_at: null` | `@@index([deleted_at])` ✅ |
| trash + sort | `deleted_at != null` + `updated_at` | `@@index([deleted_at, updated_at])` ✅ |
| filter `unit_id` / `category_id` | FK | `@@index([unit_id])` / `@@index([raw_mat_categories_id])` ✅ |
| filter `supplier_id` | `supplier_materials.some` | `SupplierMaterial @@index([supplier_id])` ✅ |
| sort `updated_at` (default) | — | `@@index([updated_at])` ✅ |
| `barcode` unik (create/update) | `barcode` | `@unique` ✅ |
| search `name`/`unit.name`/`category.name`/`supplier.name` | ILIKE | ⚠️ belum ada GIN trigram — tambah saat volume besar (skill `backend-database`) |

**Util baru yang dibutuhkan** (belum ada di `api/src/lib/`): `GetPagination(page, take)`, `getOrCreateSlug(tx.<unit|category>, name)` (slugify + upsert by slug), `getOrCreateSupplier(tx, { name, country, source })` (slugify nama → upsert by slug, default `addresses: ""`), `normalizeSlug(name)`. Diadaptasi dari `api_temp/src/lib/utils/`.

---

## 6. Error catalog

Semua `ApiError(...)` verbatim rancangan (diadaptasi dari referensi `rm.service.ts`):

| HTTP | Class | Message | Trigger |
| :--- | :--- | :--- | :--- |
| 400 | `ValidationError` | `"Validation failed"` + `details.issues[]` | Body/query gagal Zod (termasuk refine `suppliers[]`) |
| 400 | `ApiError(400)` | `"Barcode telah digunakan, tolong ubah dengan barcode lainnya"` | create/update P2002 (barcode duplikat) |
| 400 | `ApiError(400)` | `"Raw material sudah berada pada status deleted"` | soft-delete item yang sudah `deleted_at != null` |
| 400 | `ApiError(400)` | `"Raw material tidak berada pada status deleted"` | restore item yang `deleted_at == null` |
| 400 | `ApiError(400)` | `"Pindahkan ke trash dulu sebelum hapus permanen"` | hard-delete (`force/:id`) item yang `deleted_at == null` |
| 400 | `ApiError(400)` | `` `Data terlalu besar (${len} baris). Gunakan filter untuk membatasi maksimal ${EXPORT_MAX_ROWS} baris.` `` | export > `EXPORT_MAX_ROWS` (50.000) |
| 400 | `ApiError(400)` | `"Tidak ada raw material yang akan dihapus"` | `clean()` saat tak ada soft-deleted |
| 401 | `UnauthorizedError` | `"Bearer token required"` / `"Invalid or expired access token"` | authMiddleware |
| 403 | `ForbiddenError` | `"Account is not active"` | account bukan `ACTIVE` |
| 404 | `ApiError(404)` | `"Raw material tidak ditemukan"` | update/detail/soft-delete/restore/force-delete id tak ada |
| 404 | `ApiError(404)` | `"Supplier tidak ditemukan"` | P2003/P2025 — `supplier_id` di `suppliers[]` tak ada |
| 404 | `ApiError(404)` | `"Tidak ada raw material yang cocok dengan id terpilih"` | bulk `updateMany` count 0 |
| 404 | `ApiError(404)` | `"Tidak ada raw material di trash yang cocok dengan id terpilih"` | bulk hard-delete `deleteMany` count 0 |

> **Ditunda (fase berikutnya, saat modul terkait ada):** `clean()` referensi melempar **409** bila RM masih dipakai Recipe/PurchaseOrder/ProductionOrder. Pre-check itu belum berlaku karena modelnya belum ada (lihat §1 Out of scope). Saat ditambah: `409 "Raw material masih dipakai pada Recipe. Hapus permanen ditolak."` (+ varian PO/Production).

---

## 7. Testing (rencana)

**Lokasi (rencana):** `api/src/test/inventory/rm/{rm.service,rm.route}.test.ts`. Pakai `bun test` (bukan vitest/jest), mock global di `src/test/setup.ts`. Lihat skill `backend-testing`.

**Cakupan minimum:**
- `create`: happy (201) + inline-create unit/category; `suppliers[]` link existing + inline-create supplier; barcode duplikat → 400; `supplier_id` tak ada → 404.
- `update`: partial (absent skip); pertahankan unit/category lama; `suppliers` absent = tak disentuh, `[]` = clear; barcode duplikat → 400; id tak ada → 404.
- `softDelete`/`bulkDelete`: `deleted_at` di-set; sudah deleted → 400; list default exclude, `trash=true` include; bulk count 0 → 404.
- `hardDelete`/`bulkHardDelete`: hapus permanen hanya yang di trash; belum di trash → 400; bulk count 0 (tak ada di trash) → 404; `supplier_materials` ikut terhapus via Cascade.
- `restore`: `deleted_at` clear; belum deleted → 400; id tak ada → 404.
- `clean`: hapus permanen hanya yang soft-deleted; kosong → 400. (Cascade lintas-modul ditunda.)
- `list`: pagination, filter (category_id/unit_id/supplier_id), sort whitelist, `Decimal→Number`, flatten suppliers.
- `detail`: RM + unit + category + suppliers[]; id tak ada → 404.
- `export`: CSV buffer, header roundtrip, `visibleColumns` + grup supplier, > `EXPORT_MAX_ROWS` → 400.
- Auth gate: tanpa Bearer → 401; non-ACTIVE → 403.

**Contract test (gate §C [`./frontend-integration.md`](./frontend-integration.md)):** response asli lolos `ResponseRMSchema.safeParse()`.

```bash
cd api && bun test src/test/inventory/rm
```

---

## 8. Konfigurasi baru (deps)

- `bun add exceljs` — generate CSV via `workbook.csv.writeBuffer()` (sudah dibutuhkan FG; reuse). Lihat skill `backend-export-csv`.
- Tidak ada env baru untuk RM (import async/BullMQ di-skip → tanpa Redis tambahan).

---

## 9. Activity log

Tiap mutasi sukses → `logActivity(c, <LogActivities>, <desc>)` (email pelaku dari token):

| Operasi | `activity` | `description` |
| :--- | :--- | :--- |
| create | `CREATE` | `` `RM: ${name}` `` |
| update | `UPDATE` | `` `RM #${id}: ${name}` `` |
| softDelete | `DELETE` | `` `Soft-delete RM #${id}` `` |
| bulkDelete | `DELETE` | `` `Bulk delete RM (${ids.length} items)` `` |
| forceDelete | `DELETE` | `` `Hard-delete RM #${id}` `` |
| bulkForceDelete | `DELETE` | `` `Bulk hard-delete RM (${ids.length} items)` `` |
| restore | `UPDATE` | `` `Restore RM #${id}` `` |
| clean | `CLEAN` | `"RM"` |

`LogActivities` (sudah ada): `CREATE` \| `UPDATE` \| `DELETE` \| `CLEAN` \| `LOGIN` \| `LOGOUT`. Tabel `logging_activities` (model `LoggingActivity`).

---

## 10. TODO — layer lengkap

Checklist implementasi layer-by-layer (DB → schema → service → controller/route → test) ada di file terpisah: **[`./TODO.md`](./TODO.md)**.

---

## 11. Referensi silang

- **Frontend integration (kontrak BE→FE):** [`./frontend-integration.md`](./frontend-integration.md)
- **Sub-modul:** [`./sheet/README.md`](./sheet/README.md) (Google Sheet sync — DB→Sheet outbound) · [`./import/README.md`](./import/README.md)
- **Module index:** [`../README.md`](../README.md) (inventory = grouping routing, tanpa FE doc level-modul)
- **Scope lain:** [`../fg/README.md`](../fg/README.md) (FG — pola adaptasi yang sama)
- **Konvensi global:** [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md) · [`../../../AUTH.md`](../../../AUTH.md) · [`../../../DATABASE.md`](../../../DATABASE.md)
- **Skill:** `backend-dev-flow` (+ `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-export-csv`), `frontend-dev-flow`, `module-documentation`.
- **Arsitektur referensi (porting):** `api_temp/src/module/application/inventory/rm/`.
</content>
</invoke>
