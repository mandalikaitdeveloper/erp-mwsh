# Module: Inventory / RM / Supplier

> **Status:** ✅ **BACKEND IMPLEMENTED.** Kode di `api/src/modules/application/inventory/rm/supplier/` (schema/service/controller/route) + test `api/src/test/inventory/rm/supplier/` (22 test hijau, `rtk tsc` bersih). Sub-modul dari [RM](../README.md), di-mount `rm.route.ts` via `rmRoute.route("/suppliers", supplierRoute)`. Adaptasi dari `api_temp/.../rm/supplier/` ke konvensi `api/` (handler/service **fungsi terekspor**, `validate`/`getValidated`, `logActivity`). **FE belum** → `frontend-dev-flow`.

**Base path**: `/api/app/inventory/rm/suppliers` (di-mount oleh `rm.route.ts`)
**Source (rencana)**: `api/src/modules/application/inventory/rm/supplier/`
**Tests (rencana)**: `api/src/test/inventory/rm/supplier/*.test.ts`
**Prisma model**: `Supplier` (+ relasi `SupplierMaterial` → `RawMaterial`)

Supplier = master pemasok bahan baku. Scope ini menangani **CRUD master Supplier**: tambah/ubah/detail/list (paginated, search, sort) + hapus (hard-delete dengan FK-guard) + bulk-delete. Relasi `supplier_materials` (RM mana yang dipasok) ikut ditampilkan di list & detail.

> **Catatan khusus (baca sebelum integrasi):**
> 1. **Hard-delete + FK-guard, BUKAN soft-delete.** `Supplier` **tidak punya** kolom `deleted_at`. Delete permanen; ditolak **400** bila supplier masih direferensikan `SupplierMaterial` (dipakai RM). **Tidak ada** trash/restore/clean (beda dari RM & FG).
> 2. **Inline-create vs CRUD.** RM core sudah bisa inline-create supplier via `suppliers[]` (`getOrCreateSupplier`, upsert by slug, `addresses` default `""`). Scope ini = **CRUD penuh** master supplier. Keduanya berbagi tabel `Supplier` & keunikan `slug`/`phone`. **`addresses` wajib (`min(1)`) saat create di scope ini** (beda dari inline-create yang boleh kosong).
> 3. **`slug` diturunkan dari `name`** via `normalizeSlug` (server-side); FE tidak mengirim `slug`. `phone` & `slug` **unik** → P2002 → 400.
> 4. **`Decimal` → `Number`.** `supplier_materials[].unit_price`/`min_buy` di-coerce ke `number` sebelum response.

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List Supplier (paginated) | `GET /api/app/inventory/rm/suppliers` | `search` (name/phone/country), sort whitelist; nested `supplier_materials` |
| Detail Supplier | `GET /api/app/inventory/rm/suppliers/:id` | supplier + nested `supplier_materials` (RM terkait) |
| Tambah Supplier | `POST /api/app/inventory/rm/suppliers` | **201**; `slug` dari `name`; `phone`/`slug` unik |
| Update Supplier | `PUT /api/app/inventory/rm/suppliers/:id` | partial; `slug` di-recompute bila `name` berubah |
| Hapus Supplier | `DELETE /api/app/inventory/rm/suppliers/:id` | hard-delete; ditolak 400 bila dipakai RM |
| Bulk hapus | `DELETE /api/app/inventory/rm/suppliers/bulk` | `{ ids[] }`; ditolak 400 bila ada yang dipakai RM |

### Out of scope (tidak dihandle di sini)

- **Soft-delete / trash / restore / clean** — Supplier pakai hard-delete (lihat catatan #1).
- **Export CSV / import** — tidak ada di scope supplier sekarang.
- **Pengelolaan `supplier_materials` (harga/MOQ/lead_time)** — itu milik scope [RM](../README.md) via `suppliers[]`. Di sini relasi hanya **dibaca** (read-only) untuk konteks.
- **Status lifecycle** — `Supplier` tanpa kolom status.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌─ inventory/rm/rm.route.ts ────────────────────────────────┐
│ rmRoute.route("/suppliers", supplierRoute)  (sebelum /:id)│
│ gate authMiddleware + requireActive diwarisi dari parent  │
└───────────────────────┬────────────────────────────────────┘
                        ▼
┌─ supplier/supplier.route.ts ──────────────────────────────┐
│ Hono; path spesifik (/bulk) SEBELUM /:id                  │
└───────────────────────┬────────────────────────────────────┘
                        ▼
┌─ supplier.controller.ts (handler fn terekspor) ───────────┐
│ getValidated<T>(c, "json"|"query"|"param")                │
│ supplierService.*; logActivity(c, ...); sendSuccess       │
└───────────────────────┬────────────────────────────────────┘
                        ▼
┌─ supplier.service.ts (fungsi terekspor) ──────────────────┐
│ create/update (slug via normalizeSlug) · detail · list    │
│ deleteSupplier/bulkDelete (FK-guard via supplierMaterial) │
│ Decimal→Number · P2002 (phone/slug) → 400 · P2025 → 404   │
└───────────────────────┬────────────────────────────────────┘
                        ▼
              Prisma → PostgreSQL
```

### Mermaid: Create flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as supplier.route
    participant C as supplier.controller
    participant S as supplierService
    participant DB as Prisma/PG

    FE->>R: POST /api/app/inventory/rm/suppliers + Bearer
    R->>R: authMiddleware + requireActive (warisi)
    R->>R: validate("json", RequestSupplierSchema)
    R->>C: createHandler(c)
    C->>S: supplierService.create(body)
    S->>DB: supplier.create({ ...body, slug: normalizeSlug(name) })
    alt sukses
        DB-->>S: row
        S-->>C: ResponseSupplierDTO
        C->>DB: logActivity("CREATE", "Supplier: {name}")
        C-->>FE: 201 { status:"success", data }
    else phone/slug duplikat (P2002)
        S-->>C: throw ApiError(400, "Nomor telepon / Nama supplier sudah digunakan")
        C-->>FE: 400 { status:"error", message }
    end
```

### Mermaid: Delete (FK-guard)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as supplier.controller
    participant S as supplierService
    participant DB as Prisma/PG

    U->>C: DELETE /suppliers/:id
    C->>S: deleteSupplier(id)
    S->>DB: supplierMaterial.count({ supplier_id: id })
    alt count > 0 (masih dipakai RM)
        S-->>C: throw ApiError(400, "Supplier masih digunakan oleh beberapa Raw Material")
        C-->>U: 400
    else aman
        S->>DB: supplier.delete({ id })
        C->>DB: logActivity("DELETE", "Supplier #{id}")
        C-->>U: 200 { deleted: 1 }
    end
```

---

## 3. DTO / Schema (SSOT)

**Source (rencana)**: `api/src/modules/application/inventory/rm/supplier/supplier.schema.ts`. **FE wajib mirror 1:1** — lihat [`./frontend-integration.md`](./frontend-integration.md).

> Enum: `import { SupplierSource } from "../../../../../generated/prisma/enums.js";` (5 level — supplier lebih dalam 1 dari rm).

### 3.1 `RequestSupplierSchema` — POST / & (partial) PUT /:id

```ts
export const RequestSupplierSchema = z.object({
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().min(1, "Alamat supplier wajib diisi"),
    country: z.string().min(1, "Negara wajib diisi").max(100),
    phone: z.string().max(20).nullable().optional(),
    source: z.enum(SupplierSource).default("LOCAL"),
    currency: z.enum(SupplierCurrency, { error: "Currency wajib diisi" }),
});
export type RequestSupplierDTO = z.infer<typeof RequestSupplierSchema>; // BE; FE mirror pakai z.input
```

| Field | Type | Required | Default | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `name` | `string` | ✅ | — | `min(1)`, `max(100)` | `slug` diturunkan server-side; unik |
| `addresses` | `string` | ✅ | — | `min(1)` | wajib di CRUD (inline-create RM boleh `""`) |
| `country` | `string` | ✅ | — | `min(1)`, `max(100)` | — |
| `phone` | `string \| null` | ❌ | — | `max(20)` | unik (`@unique`) → P2002 |
| `source` | `enum SupplierSource` | ❌ | `LOCAL` | `LOCAL`/`IMPORT` | — |
| `currency` | `enum SupplierCurrency` | ✅ | — | `IDR`/`USD`/`CNY`/`EUR`/`JPY` | Kurs native supplier; wajib set sebelum link material |

> **PUT /:id** = `RequestSupplierSchema.partial()`; absent = tidak diubah. `name` berubah → `slug` di-recompute.

### 3.2 `QuerySupplierSchema` — GET /

```ts
export const SUPPLIER_SORT_KEYS = ["country", "name", "updated_at", "created_at"] as const;

export const QuerySupplierSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QuerySupplierDTO = z.infer<typeof QuerySupplierSchema>;
```

| Param | Default | Catatan |
| :--- | :--- | :--- |
| `page` / `take` | `1` / `25` | `take` max **100** (diturunkan dari 500 referensi — CONVENTIONS §5) |
| `search` | — | ILIKE `name`, `phone` (contains), `country` |
| `sortBy` | `updated_at` | whitelist `country`/`name`/`updated_at`/`created_at` |
| `sortOrder` | `desc` | `asc`/`desc` (referensi `desc`) |

### 3.3 `BulkIdsSupplierSchema` / param

```ts
export const BulkIdsSupplierSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 supplier harus dipilih"),
});
export type BulkIdsSupplierDTO = z.infer<typeof BulkIdsSupplierSchema>;

export const RequestSupplierParamSchema = z.object({
    id: z.coerce.number().int().positive("ID supplier tidak valid"),
});
export type RequestSupplierParamDTO = z.infer<typeof RequestSupplierParamSchema>;
```

### 3.4 `ResponseSupplierSchema` (+ nested link)

```ts
export const ResponseSupplierMaterialLinkSchema = z.object({
    id: z.number(),
    unit_price: z.number(),
    unit_price_idr: z.number(),
    exchange_rate_snapshot: z.number(),
    rate_snapshot_at: z.coerce.date(),
    min_buy: z.number().nullable().optional(),
    lead_time: z.number().nullable().optional(),
    is_preferred: z.boolean(),
    raw_material: z.object({
        id: z.number(),
        barcode: z.string().nullable(),
        name: z.string(),
        unit: z.object({ id: z.number(), name: z.string() }).nullable(),
    }),
});

export const ResponseSupplierSchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string().nullable(),
    addresses: z.string(),
    country: z.string(),
    phone: z.string().nullable(),
    source: z.enum(SupplierSource),
    currency: z.enum(SupplierCurrency).nullable(),
    needs_currency_review: z.boolean(),
    supplier_materials: z.array(ResponseSupplierMaterialLinkSchema).default([]),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;
```

**Transformasi service:** `supplier_materials[].unit_price`/`unit_price_idr`/`exchange_rate_snapshot` (Decimal) → `Number(...)`; `needs_currency_review` = `true` bila `currency` null atau pivot belum punya snapshot. List **dan** detail sama-sama menyertakan nested (sesuai keputusan rancangan).

### 3.5 Enum referensi (Prisma)

```prisma
enum SupplierSource { LOCAL IMPORT }
```

---

## 4. Routing

Semua protected (Bearer) + account `ACTIVE` (gate diwarisi dari `inventory.route.ts` lewat `rm.route.ts`).

> **Status code:** create = **201**; sisanya **200**.

| # | Method | Path | Body / Query | Resp (status) | Error utama |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/inventory/rm/suppliers` | `QuerySupplierDTO` | `{ data: ResponseSupplierDTO[], len }` (**200**) | 400 |
| 2 | POST | `/inventory/rm/suppliers` | `RequestSupplierDTO` | `ResponseSupplierDTO` (**201**) | 400 dup name/phone |
| 3 | DELETE | `/inventory/rm/suppliers/bulk` | `BulkIdsSupplierDTO` | `{ deleted }` (**200**) | 400 in-use / 404 |
| 4 | GET | `/inventory/rm/suppliers/:id` | — | `ResponseSupplierDTO` (**200**) | 404 |
| 5 | PUT | `/inventory/rm/suppliers/:id` | `Partial<RequestSupplierDTO>` | `ResponseSupplierDTO` (**200**) | 400 / 404 |
| 6 | DELETE | `/inventory/rm/suppliers/:id` | — | `{ deleted: 1 }` (**200**) | 400 in-use / 404 |
| 7 | POST | `/inventory/rm/suppliers/:id/materials/:material_id/refresh-snapshot` | — | `{ updated: 1 }` (**200**) | Refresh snapshot triplet pakai kurs current |
| 8 | POST | `/inventory/rm/suppliers/:id/materials/refresh-all-snapshots` | — | `{ updated: n }` (**200**) | Bulk refresh semua pivot supplier |

> **Urutan registrasi Hono:** `/bulk` **sebelum** `/:id`. `rm.route.ts` mendaftarkan `rmRoute.route("/suppliers", supplierRoute)` **sebelum** `rmRoute.get("/:id", …)`.

**Header klien:** `Authorization: Bearer <accessToken>`; `Content-Type: application/json` (endpoint berbody).

---

## 5. Database / Index

Model `Supplier` + `SupplierMaterial` (lihat juga [RM §5](../README.md)). **Sudah ada di `schema.prisma`** (dibuat saat RM init — tanpa `deleted_at`, tanpa kolom `status`).

```prisma
model Supplier {
  id                 Int                @id @default(autoincrement())
  name               String             @db.VarChar(100)
  addresses          String
  country            String             @db.VarChar(100)
  phone              String?            @unique @db.VarChar(20)
  slug               String?            @unique
  source             SupplierSource     @default(LOCAL)
  created_at         DateTime           @default(now())
  updated_at         DateTime           @updatedAt
  supplier_materials SupplierMaterial[]

  @@index([name])
  @@index([country])
  @@index([updated_at])
  @@index([source])
  @@map("suppliers")
}
```

**Pemetaan query → index:**

| Query | `where`/`orderBy` | Index |
| :--- | :--- | :--- |
| search `name` / `country` | ILIKE | `@@index([name])` / `@@index([country])` (eq) ⚠️ ILIKE belum GIN trgm |
| sort `updated_at` (default) | — | `@@index([updated_at])` ✅ |
| sort `country` | — | `@@index([country])` ✅ |
| `phone` / `slug` unik | create/update | `@unique` ✅ |
| FK-guard delete | `supplierMaterial.count({ supplier_id })` | `SupplierMaterial @@index([supplier_id])` ✅ |

> Tidak ada migration baru — model `Supplier`/`SupplierMaterial` sudah ter-migrate di `inventory_rm_init`.

---

## 6. Error catalog

Verbatim rancangan (adaptasi `supplier.service.ts`):

| HTTP | Class | Message | Trigger |
| :--- | :--- | :--- | :--- |
| 400 | `ValidationError` | `"Validation failed"` + `details.issues[]` | Body/query gagal Zod |
| 400 | `ApiError(400)` | `"Nomor telepon supplier sudah digunakan"` | P2002 target `phone` |
| 400 | `ApiError(400)` | `"Nama supplier sudah digunakan"` | P2002 target `slug` |
| 400 | `ApiError(400)` | `"Data supplier sudah digunakan"` | P2002 lain |
| 400 | `ApiError(400)` | `"Supplier masih digunakan oleh beberapa Raw Material"` | delete saat `supplierMaterial.count > 0` |
| 400 | `ApiError(400)` | `` `Beberapa supplier (${names}) masih digunakan oleh Raw Material` `` | bulk-delete saat ada yang dipakai |
| 401 | `UnauthorizedError` | `"Bearer token required"` / `"Invalid or expired access token"` | authMiddleware |
| 403 | `ForbiddenError` | `"Account is not active"` | account bukan `ACTIVE` |
| 404 | `ApiError(404)` | `"Supplier tidak ditemukan"` | detail/update/delete id tak ada / P2025 |
| 404 | `ApiError(404)` | `"Tidak ada supplier yang cocok dengan id terpilih"` | bulk `deleteMany` count 0 |
| 400 | `ApiError(400)` | `"Set currency supplier terlebih dahulu"` | refresh-snapshot saat `supplier.currency` null |
| 400 | `ApiError(400)` | `"Currency tidak didukung"` | `currency` enum tidak dalam whitelist `SupplierCurrency` |

---

## 7. Testing (rencana)

**Lokasi:** `api/src/test/inventory/rm/supplier/{supplier.service,supplier.route}.test.ts`. `bun test`.

**Cakupan minimum:**
- `create`: happy (201) + slug dari name; phone duplikat → 400; nama duplikat (slug) → 400.
- `update`: partial; recompute slug saat name berubah; id tak ada → 404.
- `detail`: supplier + nested supplier_materials; id tak ada → 404.
- `list`: pagination, search (name/phone/country), sort whitelist, nested + Decimal→Number.
- `deleteSupplier`: aman → `{deleted:1}`; dipakai RM → 400; id tak ada → 404.
- `bulkDelete`: aman → `{deleted:n}`; ada yang dipakai → 400; count 0 → 404.
- Auth gate: tanpa Bearer → 401; non-ACTIVE → 403.

**Contract test (gate §C):** response asli lolos `ResponseSupplierSchema.safeParse()`.

```bash
cd api && bun test src/test/inventory/rm/supplier
```

---

## 8. Konfigurasi baru (deps)

Tidak ada deps/env baru.

---

## 9. Activity log

| Operasi | `activity` | `description` |
| :--- | :--- | :--- |
| create | `CREATE` | `` `Supplier: ${name}` `` |
| update | `UPDATE` | `` `Supplier #${id}: ${name}` `` |
| deleteSupplier | `DELETE` | `` `Supplier #${id}` `` |
| bulkDelete | `DELETE` | `` `Bulk delete Supplier (${ids.length} items)` `` |

---

## 10. TODO — layer lengkap

Lihat **[`./TODO.md`](./TODO.md)**.

---

## 11. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md)
- **Parent scope RM:** [`../README.md`](../README.md) (inline-create supplier via `suppliers[]`) · [`../frontend-integration.md`](../frontend-integration.md)
- **Module index:** [`../../README.md`](../../README.md)
- **Exchange Rate module:** [`../../../../exchange-rate/README.md`](../../../../exchange-rate/README.md) (kurs IDR yang dipakai `convertToIdr` + snapshot pivot)
- **Konvensi global:** [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) · [`../../../../AUTH.md`](../../../../AUTH.md) · [`../../../../DATABASE.md`](../../../../DATABASE.md)
- **Skill:** `backend-dev-flow`, `frontend-dev-flow`, `module-documentation`.
- **Arsitektur referensi (porting):** `api_temp/src/module/application/inventory/rm/supplier/`.
</content>
