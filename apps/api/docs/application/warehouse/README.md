# Module: Warehouse

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history. The tables stay dormant until a later cleanup.

## 0. Meta

|                  |                                                              |
| ---------------- | ------------------------------------------------------------ |
| **Base path**    | `/api/app/warehouse`                                         |
| **Source**       | `src/modules/application/warehouse/`                         |
| **Tests**        | `src/test/warehouse/`                                        |
| **Prisma model** | `Warehouse` (+ enum `WarehouseType`)                         |
| **Spec**         | `docs/superpowers/specs/2026-07-07-warehouse-crud-design.md` |
| **Plan**         | `docs/superpowers/plans/2026-07-07-warehouse-crud.md`        |
| **Sub-modules**  | — (flat module, no import/sheet/export scopes)               |

Module master data gudang fisik. Top-level, sibling dari `suppliers` & `inventory`. Satu warehouse melayani satu atau lebih tipe stok via `type WarehouseType[]` — `[FINISH_GOODS]`, `[RAW_MATERIAL]`, atau keduanya. Identity pakai `uuid` (internal) + `slug` write-once (public, di-generate dari `name`). **Tanpa stok di sini** — relasi balik ke inventory ditunda sampai modul stock dibangun.

**Relasi QC Incoming (2026-10-19):** dokumen QC (Incoming, Goods Issue, penyerahan) memakai gudang dengan FK `ON DELETE RESTRICT`. Konsekuensi di module ini: (1) `softDelete` tertolak 400 `WAREHOUSE_QC_DOCUMENT_ACTIVE` selama gudang punya dokumen QC aktif atau saldo QC, (2) `clean` tertolak 409 selama trashed warehouse masih direferensikan dokumen QC, (3) `stock_role` terkunci setelah ada referensi dokumen QC. `softDelete` mengunci baris gudang (`FOR UPDATE`) sebelum cek, sehingga dokumen QC baru tidak dapat masuk selama cek. Reversal QC ke gudang di trash ditolak 409 `WAREHOUSE_ARCHIVED` (lihat [`../qc/issue/README.md`](../qc/issue/README.md) dan [`../qc/handover/README.md`](../qc/handover/README.md)).

**Relasi Outlet (sejak modul Outlet):** warehouse FG bisa jadi pemasok outlet via junction `OutletWarehouse` (dikelola dari sisi outlet, lihat [`../outlet/README.md`](../outlet/README.md)). Konsekuensi di module ini: (1) response **detail/create/update** punya field `outlets` (list outlet yang di-supply; **list meng-omit field ini**), (2) `softDelete` tertolak 400 kalau masih pemasok outlet aktif, (3) `clean` tertolak 409 kalau trashed warehouse masih direferensikan junction.

`latitude`/`longitude` disediakan (nullable) untuk kebutuhan HRIS radius ke depan — **belum ada endpoint/query geo**.

---

## 1. Scope & Features

| Feature                      | Endpoint               |
| ---------------------------- | ---------------------- |
| List warehouse aktif / trash | `GET /`                |
| Detail warehouse             | `GET /:slug`           |
| Create warehouse             | `POST /`               |
| Update warehouse (partial)   | `PUT /:slug`           |
| Soft delete                  | `DELETE /:slug`        |
| Restore dari trash           | `PATCH /restore/:slug` |
| Empty trash (clean)          | `DELETE /clean`        |

### Di luar scope

- **Force delete per-record** (single hard-delete) — hanya `clean` (kuras seluruh trash).
- **Bulk delete / bulk force** — tidak dirancang fase ini.
- **Import (CSV/XLSX) & Export CSV** — jumlah gudang kecil, CRUD manual cukup.
- **Google Sheet sync** — tidak dirancang.
- **Stok per gudang** (`FGInventory`, `RMInventory`, dst.) — relasi balik ditunda ke modul stock.
- **Geo/radius query** pada `latitude`/`longitude` — reserved untuk HRIS; butuh bounding-box / PostGIS saat dibangun.

---

## 2. Architecture & Flow

```
HTTP Request
  └─ authenticate (PASETO Bearer)        ← app.routes.ts
  └─ requireActive                       ← app.routes.ts
  └─ requirePerm("warehouse:<action>")   ← per route
  └─ validate (Zod)                      ← per route
  └─ warehouse.controller.ts
       ├─ getValidated<T>()
       ├─ warehouseService.*()
       └─ logActivity()
            └─ warehouse.service.ts
                 ├─ generateWarehouseSlug(name) → slug write-once (loop -2,-3,…)
                 ├─ prisma.warehouse.*()  (satu-satunya layer sentuh prisma)
                 └─ mapResponse(Warehouse) → ResponseWarehouseDTO (Decimal→number)
```

### Create flow

```mermaid
sequenceDiagram
    participant FE
    participant Route
    participant Controller
    participant Service
    participant DB

    FE->>Route: POST /api/app/warehouse
    Route->>Route: requirePerm("warehouse:create") + validate(json, RequestWarehouseSchema)
    Route->>Controller: createHandler(c)
    Controller->>Controller: getValidated<RequestWarehouseDTO>(c, "json")
    Controller->>Service: warehouseService.create(body, actorEmail)
    Service->>Service: generateWarehouseSlug(name)
    Service->>DB: prisma.warehouse.create({ data: {..., slug, type[], updated_by} })
    alt slug bentrok (race, P2002)
        DB-->>Service: P2002
        Service-->>Controller: throw BadRequestError("Nama/slug gudang sudah digunakan")
        Controller-->>FE: 400
    else sukses
        DB-->>Service: Warehouse
        Service-->>Controller: ResponseWarehouseDTO
        Controller->>Controller: logActivity(c, "CREATE", "Warehouse: {name}")
        Controller-->>FE: sendSuccess(c, data, 201)
    end
```

### Soft-delete / Trash flow

```mermaid
flowchart LR
    A[active\ndeleted_at = null] -- DELETE /:slug --> B[trash\ndeleted_at = now]
    B -- PATCH /restore/:slug --> A
    B -- DELETE /clean --> C[permanently deleted]
```

> `clean` mengosongkan **seluruh** trash sekaligus. Tidak ada force-delete per-record.

---

## 3. DTO / Schema (SSOT)

File: `src/modules/application/warehouse/warehouse.schema.ts`

```ts
import { z } from "zod";
import { WarehouseType, OutletType } from "@prisma/client";

export const RequestWarehouseSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Nama gudang minimal 2 karakter")
        .max(100, "Nama gudang maksimal 100 karakter"),
    type: z
        .array(z.enum(WarehouseType))
        .min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address: z.string().trim().nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
});
export type RequestWarehouseDTO = z.input<typeof RequestWarehouseSchema>;

export const ResponseWarehouseSchema = z.object({
    slug: z.string(),
    name: z.string(),
    type: z.array(z.enum(WarehouseType)),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
    deleted_at: z.date().nullable(),
    outlets: z.array(
        z.object({
            slug: z.string(),
            code: z.string(),
            name: z.string(),
            type: z.enum(OutletType),
            priority: z.number(),
        }),
    ), // supplied outlets (active only — trashed outlets excluded), sorted asc by name; list endpoint omits this field
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

export const WAREHOUSE_SORT_KEYS = [
    "name",
    "created_at",
    "updated_at",
] as const;

export const QueryWarehouseSchema = z.object({
    search: z.string().trim().optional(),
    type: z.enum(WarehouseType).optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryWarehouseDTO = z.input<typeof QueryWarehouseSchema>;

export const ParamWarehouseSchema = z.object({
    slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamWarehouseDTO = z.input<typeof ParamWarehouseSchema>;
```

### Field table

| Field        | Type                                                    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`       | `string` (min 2, max 100)                               | Wajib; sumber `slug`                                                                                                                                                                                                                                                                                                                                                                                                    |
| `type`       | `WarehouseType[]` (min 1)                               | `FINISH_GOODS` dan/atau `RAW_MATERIAL`. Request kirim array; disimpan sebagai enum array                                                                                                                                                                                                                                                                                                                                |
| `address`    | `string?`                                               | Nullable; alamat fisik gudang                                                                                                                                                                                                                                                                                                                                                                                           |
| `latitude`   | `number?` (-90..90)                                     | Nullable; reserved HRIS radius (belum dipakai query)                                                                                                                                                                                                                                                                                                                                                                    |
| `longitude`  | `number?` (-180..180)                                   | Nullable; reserved HRIS radius                                                                                                                                                                                                                                                                                                                                                                                          |
| `slug`       | `string` (response only)                                | Public identifier; auto-generate dari `name` saat create; **write-once, tidak pernah diubah**                                                                                                                                                                                                                                                                                                                           |
| `updated_by` | `string?` (response only)                               | Email aktor terakhir mutasi                                                                                                                                                                                                                                                                                                                                                                                             |
| `created_at` | `DateTime`                                              | Auto                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `updated_at` | `DateTime`                                              | Auto                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `deleted_at` | `DateTime?`                                             | Null = aktif; not null = di trash                                                                                                                                                                                                                                                                                                                                                                                       |
| `outlets`    | `Array<{slug,code,name,type,priority}>` (response only) | Outlet yang di-supply warehouse ini, sorted asc by `name`; `priority` = posisi warehouse ini di supply route outlet tsb (1 = utama); **outlet trashed di-exclude** (sejak 2026-07-09 — sebelumnya ikut tampil dengan `deleted_at` terisi, ternyata bocorin timestamp hapus outlet ke siapapun `warehouse:read`). **Hanya di detail/create/update — list meng-omit field ini** (`Omit<ResponseWarehouseDTO, "outlets">`) |

> `id` (uuid) **tidak di-expose** — gunakan `slug` untuk semua operasi CRUD.

### Query param table

| Param       | Type             | Default      | Notes                                         |
| ----------- | ---------------- | ------------ | --------------------------------------------- |
| `search`    | `string?`        | —            | ILIKE `name` (case-insensitive, GIN trigram)  |
| `type`      | `WarehouseType?` | —            | Filter `type: { has: <value> }` (satu nilai)  |
| `trash`     | `boolean`        | `false`      | `true` → `deleted_at != null`                 |
| `page`      | `number`         | `1`          | —                                             |
| `take`      | `number`         | `25`         | max `100`                                     |
| `sortBy`    | enum             | `updated_at` | whitelist: `name`, `created_at`, `updated_at` |
| `sortOrder` | `asc`/`desc`     | `desc`       | —                                             |

### Slug generation

`generateWarehouseSlug(name)` = `normalizeSlug(name)`; jika sudah ada, tambah suffix `-2`, `-3`, … Race pada slug ditangkap via `@unique` + P2002 → `BadRequestError`.

### Enum (Prisma)

```prisma
enum WarehouseType {
  FINISH_GOODS
  RAW_MATERIAL
}
```

FE re-derive dari `@/shared/types` — jangan duplikasi literal.

---

## 4. Routing

Semua endpoint protected (Bearer) + account `ACTIVE` (gate diwarisi dari `app.routes.ts`).

| Method | Path             | Body / Query                          | Status sukses                                      | Error utama                                                          |
| ------ | ---------------- | ------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| DELETE | `/clean`         | —                                     | 200 `{ deleted: number }`                          | 400 (trash kosong), **409 (masih direferensikan outlet atau dokumen QC)**, 401, 403  |
| PATCH  | `/restore/:slug` | —                                     | 200 `{ restored: true }`                           | 400 (tidak di trash), 401, 403, 404                                  |
| GET    | `/`              | `QueryWarehouseDTO` (query)           | 200 `PaginatedResponse` (item **tanpa** `outlets`) | 401, 403                                                             |
| POST   | `/`              | `RequestWarehouseDTO` (json)          | 201 `ResponseWarehouseDTO` (`outlets: []`)         | 400 (dup slug), 401, 403                                             |
| PUT    | `/:slug`         | `Partial<RequestWarehouseDTO>` (json) | 200 `ResponseWarehouseDTO` (incl. `outlets`)       | 401, 403, 404                                                        |
| GET    | `/:slug`         | —                                     | 200 `ResponseWarehouseDTO` (incl. `outlets`)       | 401, 403, 404                                                        |
| DELETE | `/:slug`         | —                                     | 200 `{ deleted: true }`                            | 400 (sudah di trash / **masih pemasok outlet aktif** / **dokumen QC aktif**), 401, 403, 404 |

**Route ordering:** `/clean` dan `/restore/:slug` di-register **sebelum** `/:slug` (Hono match top-down).

> **Return note:** `softDelete`/`restore`/`clean` mengembalikan objek ringan (`{ deleted }` / `{ restored }` / `{ deleted: number }`), **bukan** `ResponseWarehouseDTO`. FE cukup refetch list setelah aksi ini.

### Permission keys

| Action                    | Permission key      |
| ------------------------- | ------------------- |
| Read list / detail        | `warehouse:read`    |
| Create                    | `warehouse:create`  |
| Update                    | `warehouse:update`  |
| Soft delete / clean trash | `warehouse:delete`  |
| Restore                   | `warehouse:restore` |

---

## 5. Database / Index

```prisma
enum WarehouseType {
  FINISH_GOODS
  RAW_MATERIAL
}

model Warehouse {
  id         String          @id @default(uuid())
  slug       String          @unique @db.VarChar(255)
  name       String          @db.VarChar(100)
  type       WarehouseType[]
  address    String?
  latitude   Decimal?        @db.Decimal(9, 6)
  longitude  Decimal?        @db.Decimal(9, 6)
  updated_by String?
  created_at DateTime        @default(now())
  updated_at DateTime        @updatedAt
  deleted_at DateTime?

  outlet_supplies OutletWarehouse[] // junction ke Outlet (FK Restrict di sisi warehouse)

  @@index([deleted_at])
  @@index([deleted_at, updated_at])
  @@index([updated_at])
  @@index([name])
  @@index([created_at])
  @@index([type], type: Gin)
  @@map("warehouses")
}
```

### Index rationale

| Index                      | Query pattern                                        |
| -------------------------- | ---------------------------------------------------- |
| `[deleted_at]`             | Filter trash/active                                  |
| `[deleted_at, updated_at]` | List default (aktif + sort `updated_at desc`)        |
| `[updated_at]`             | Sort trash view                                      |
| `[name]`                   | Sort by `name` (b-tree)                              |
| `[created_at]`             | Sort by `created_at`                                 |
| `[type]` (GIN)             | Filter `type: { has: <WarehouseType> }` (enum array) |
| `slug @unique`             | Lookup detail/update/delete + guard slug write-once  |

### GIN trigram index (raw SQL migration)

Migration `20260707041804_warehouse_name_trgm`:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "warehouses_name_trgm" ON "warehouses" USING GIN (name gin_trgm_ops);
```

Search `search` param memakai `contains` (ILIKE `%term%`) — B-tree tidak sargable untuk leading wildcard.

---

## 6. Error Catalog

Verbatim dari `warehouse.service.ts`:

| HTTP | Message                                                                          | Trigger                                                                                                                    |
| ---- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 400  | "Nama/slug gudang sudah digunakan"                                               | `create` P2002 pada `slug` (race)                                                                                          |
| 400  | "Gudang sudah berada di trash"                                                   | `softDelete` saat `deleted_at` sudah terisi                                                                                |
| 400  | "Gudang masih menjadi pemasok outlet aktif: {codes}. Lepas dulu di edit outlet." | `softDelete` saat masih ada junction ke outlet `deleted_at = null`                                                         |
| 400  | "Gudang tidak di trash"                                                          | `restore` saat `deleted_at = null`                                                                                         |
| 400  | "Tidak ada gudang di trash"                                                      | `clean` saat tak ada soft-deleted                                                                                          |
| 409  | "Gudang masih direferensikan outlet: {slugs}"                                    | `clean` saat trashed warehouse masih direferensikan junction (outlet apa pun, termasuk trashed) — clean/detach outlet dulu |
| 400  | `WAREHOUSE_QC_DOCUMENT_ACTIVE` "Gudang masih memiliki dokumen QC aktif (Incoming, stok QC, pinjaman, atau penyerahan)" | `softDelete` saat gudang masih dipakai Incoming QC aktif (`AWAITING_RECEIPT`, `QUANTITY_CHECK`, `QUALITY_CHECK`), lot QC dengan saldo GOOD/HOLD/REJECT/pinjaman, pinjaman QC terbuka, atau penyerahan QC yang belum diterima |
| 409  | `CONFLICT` "Gudang masih direferensikan dokumen QC: {slugs}"                     | `clean` saat trashed warehouse masih direferensikan Incoming, Goods Issue, atau penyerahan QC (status apa pun) |
| 400  | `WAREHOUSE_STOCK_ROLE_LOCKED` "Peran stok gudang tidak dapat diubah setelah ada histori stok atau referensi PO" | `update` `stock_role` saat sudah ada histori stok, referensi PO/receipt, atau referensi dokumen QC |
| 404  | "Gudang tidak ditemukan"                                                         | `detail`/`update`/`softDelete`/`restore` slug tak ada (termasuk race-delete P2025)                                         |
| 401  | (dari authenticate)                                                              | No/invalid Bearer token                                                                                                    |
| 403  | (dari requireActive / requirePerm)                                               | Account bukan `ACTIVE`, atau tanpa perm key                                                                                |

---

## 7. Testing

| File                                           | Type                             | Command                                                 |
| ---------------------------------------------- | -------------------------------- | ------------------------------------------------------- |
| `src/test/warehouse/warehouse.schema.test.ts`  | Unit — Zod parse (valid/invalid) | `bun test src/test/warehouse/warehouse.schema.test.ts`  |
| `src/test/warehouse/warehouse.service.test.ts` | Unit — business logic + race     | `bun test src/test/warehouse/warehouse.service.test.ts` |
| `src/test/warehouse/warehouse.routes.test.ts`  | Integration — HTTP full-flow     | `bun test src/test/warehouse/warehouse.routes.test.ts`  |

Coverage:

- `schema` — Request valid, type array kosong ditolak, name < 2 ditolak, latitude out-of-range ditolak, Query coerce+default, Response full-row parse
- `create` — slug dari name + type array persist; sequential dup name → suffix `-2`; **race** (parallel create same name) → 1 success + 1 `BadRequestError`
- `detail` — unknown slug → `NotFoundError`
- `update` — ganti name, slug tetap (write-once)
- `list` — filter `type` (has), `search`, default exclude trash, `trash=true` include
- `softDelete` — happy + double → `BadRequestError`; **guard**: blocked saat pemasok outlet aktif, lolos setelah outlet trashed
- `restore` — happy + not-in-trash → `BadRequestError`
- `clean` — kuras trash + empty → `BadRequestError`; **409 `ConflictError`** saat masih direferensikan junction
- `detail outlets` — expose `outlets` sorted name asc (incl. trashed + `priority`); list meng-omit field
- routes — 403 tanpa perm, 201 create + `ResponseWarehouseSchema.safeParse`, 200 detail/update/softDelete/restore/clean, 404 detail miss

Full suite: `bun test src/test/warehouse` → **23 pass**.

---

## 8. Add-Feature Checklist

- [ ] Update `RequestWarehouseSchema` / `ResponseWarehouseSchema` di `warehouse.schema.ts`
- [ ] Update FE mirror schema di `app/src/features/warehouse/warehouse.schema.ts`
- [ ] Tambah migrasi Prisma jika ada perubahan model
- [ ] Tambah index jika ada kolom baru di `where`/`orderBy` (GIN trigram untuk kolom search)
- [ ] Tambah/update unit + integration test (termasuk race jika ada unique baru)
- [ ] Update `frontend-integration.md` (schema, endpoint table, hooks)
- [ ] `bun run gate` → 0 error / 0 warn (conventions + arch + typecheck)
- [ ] `bun test src/test/warehouse/` → semua hijau

---

## 9. Cross-references

- **Global conventions:** [`docs/CONVENTIONS.md`](../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../ERROR_HANDLING.md)
- **Auth & perms:** [`docs/AUTH.md`](../../AUTH.md)
- **Database ER:** [`docs/DATABASE.md`](../../DATABASE.md)
- **FE contract:** [`docs/application/warehouse/frontend-integration.md`](./frontend-integration.md)
- **Spec:** [`docs/superpowers/specs/2026-07-07-warehouse-crud-design.md`](../../superpowers/specs/2026-07-07-warehouse-crud-design.md)
- **Plan:** [`docs/superpowers/plans/2026-07-07-warehouse-crud.md`](../../superpowers/plans/2026-07-07-warehouse-crud.md)
