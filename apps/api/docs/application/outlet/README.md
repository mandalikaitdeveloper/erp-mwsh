# Module: Outlet

## 0. Meta

|                  |                                                             |
| ---------------- | ----------------------------------------------------------- |
| **Base path**    | `/api/app/outlet`                                           |
| **Source**       | `src/modules/application/outlet/`                           |
| **Tests**        | `src/test/outlet/`                                          |
| **Prisma model** | `Outlet` + junction `OutletWarehouse` (+ enum `OutletType`) |
| **Spec**         | `docs/superpowers/specs/2026-07-08-outlet-crud-design.md`   |
| **Plan**         | `docs/superpowers/plans/2026-07-08-outlet-crud.md`          |
| **Sub-modules**  | — (flat module, no import/sheet/export scopes)              |

Module master data outlet penjualan FG ke end-customer. Top-level, sibling dari `warehouse`. Identity pakai `uuid` (internal) + `slug` write-once (public, di-generate dari `name`) + `code` business key unik (input user atau auto-generate). **Supply route wajib**: setiap outlet harus di-supply minimal 1 warehouse `FINISH_GOODS` via `supply_warehouse_slugs` — junction `OutletWarehouse` dengan `priority` = urutan array. **Tanpa stok di sini** — relasi ke inventory ditunda sampai modul stock dibangun.

---

## 1. Scope & Features

| Feature                                 | Endpoint               |
| --------------------------------------- | ---------------------- |
| List outlet aktif / trash               | `GET /`                |
| Detail outlet (+ supplies)              | `GET /:slug`           |
| Create outlet (+ supply route wajib)    | `POST /`               |
| Update outlet (partial; supply replace) | `PUT /:slug`           |
| Soft delete                             | `DELETE /:slug`        |
| Restore dari trash                      | `PATCH /restore/:slug` |
| Empty trash (clean)                     | `DELETE /clean`        |

### Di luar scope

- **Force delete per-record / bulk delete / bulk force** — hanya `clean` (kuras seluruh trash).
- **Import (CSV/XLSX) & Export CSV** — tidak dirancang fase ini.
- **Master picker outlet** (`/master/outlet`) — fase berikutnya.
- **Stok per outlet** — ditunda ke modul stock.
- **Endpoint junction terpisah** (`/outlet/:slug/supply/*`) — supply dikelola embedded via field `supply_warehouse_slugs` di body create/update (replace strategy).

---

## 2. Architecture & Flow

```
HTTP Request
  └─ authenticate (PASETO Bearer)        ← app.routes.ts
  └─ requireActive                       ← app.routes.ts
  └─ requirePerm("outlet:<action>")      ← per route
  └─ validate (Zod)                      ← per route
  └─ outlet.controller.ts
       ├─ getValidated<T>()
       ├─ outletService.*()
       └─ logActivity()
            └─ outlet.service.ts
                 ├─ generateOutletSlug(name)  → slug write-once (loop -2,-3,…)
                 ├─ generateOutletCode(name)  → "OUT-" + inisial kata (fallback saat code absent)
                 ├─ resolveSupplyWarehouses(tx, slugs) → validasi FG aktif + map slug→id
                 ├─ prisma.outlet / outletWarehouse (satu-satunya layer sentuh prisma)
                 └─ mapResponse(row+supplies) → ResponseOutletDTO (Decimal→number)
```

### Create flow

```mermaid
sequenceDiagram
    participant FE
    participant Route
    participant Controller
    participant Service
    participant DB

    FE->>Route: POST /api/app/outlet { name, supply_warehouse_slugs, ... }
    Route->>Route: requirePerm("outlet:create") + validate(json, RequestOutletSchema)
    Route->>Controller: createHandler(c)
    Controller->>Service: outletService.create(body, actorEmail)
    Service->>Service: generateOutletSlug(name) + generateOutletCode(name) bila code absent
    Service->>DB: BEGIN $transaction
    Service->>DB: resolveSupplyWarehouses — findMany slug IN (aktif)
    alt slug tidak ketemu / non-FG
        Service-->>Controller: throw BadRequestError (daftar slug pelanggar)
        Controller-->>FE: 400
    else valid
        Service->>DB: outlet.create({ slug, code, ..., updated_by })
        Service->>DB: outletWarehouse.createMany(priority = idx+1)
        Service->>DB: refetch include supplies (orderBy priority asc)
        DB-->>Service: COMMIT
        Service-->>Controller: ResponseOutletDTO
        Controller->>Controller: logActivity(c, "CREATE", "Outlet: {name}")
        Controller-->>FE: sendSuccess(c, data, 201)
    end
```

### Soft-delete / Trash flow

```mermaid
flowchart LR
    A[active\ndeleted_at = null] -- DELETE /:slug --> B[trash\ndeleted_at = now]
    B -- PATCH /restore/:slug --> A
    B -- DELETE /clean --> C[permanently deleted\njunction ikut cascade]
```

> `softDelete`/`restore` tidak menyentuh junction — supply route utuh setelah restore. `clean` hard-delete → junction tersapu FK Cascade.

---

## 3. DTO / Schema (SSOT)

File: `src/modules/application/outlet/outlet.schema.ts`

```ts
import { z } from "zod";
import { OutletType } from "@prisma/client";

export const RequestOutletSchema = z.object({
    code: z
        .string()
        .trim()
        .max(50, "Kode outlet maksimal 50 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi")
        .nullable()
        .optional(),
    name: z
        .string()
        .trim()
        .min(2, "Nama outlet minimal 2 karakter")
        .max(100, "Nama outlet maksimal 100 karakter"),
    type: z.enum(OutletType).default("RETAIL"),
    phone: z
        .string()
        .trim()
        .max(20, "Nomor telepon maksimal 20 karakter")
        .nullable()
        .optional(),
    address: z.string().trim().nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    supply_warehouse_slugs: z
        .array(z.string().trim().min(1))
        .min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG")
        .max(20, "Maksimal 20 warehouse pemasok per outlet")
        .refine(
            (a) => new Set(a).size === a.length,
            "Warehouse pemasok tidak boleh duplikat",
        ),
});
export type RequestOutletDTO = z.input<typeof RequestOutletSchema>;

export const ResponseOutletSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OutletType),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
    deleted_at: z.date().nullable(),
    supplies: z.array(
        z.object({
            warehouse_slug: z.string(),
            name: z.string(),
            priority: z.number(),
        }),
    ),
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;

export const OUTLET_SORT_KEYS = [
    "code",
    "name",
    "type",
    "created_at",
    "updated_at",
] as const;

export const QueryOutletSchema = z.object({
    search: z.string().trim().optional(),
    type: z.enum(OutletType).optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryOutletDTO = z.input<typeof QueryOutletSchema>;

export const ParamOutletSchema = z.object({
    slug: z.string().trim().min(1, "Slug outlet tidak valid"),
});
export type ParamOutletDTO = z.input<typeof ParamOutletSchema>;
```

### Field table

| Field                                  | Type                                                    | Notes                                                                                                                                                                                                                    |
| -------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `code`                                 | `string?` (max 50, no-spasi)                            | Opsional di request; absent/null → auto-generate `OUT-` + inisial kata `name` (`Pakuwon Mall Surabaya` → `OUT-PMS`; 1 kata → 3 huruf pertama; collision → suffix `-2`). Unik global. **Boleh diupdate** via PUT          |
| `name`                                 | `string` (min 2, max 100)                               | Wajib; sumber `slug` dan auto-`code`                                                                                                                                                                                     |
| `type`                                 | `OutletType`                                            | Single enum `RETAIL`/`ONLINE`/`POPUP`; default `RETAIL`                                                                                                                                                                  |
| `phone`                                | `string?` (max 20)                                      | Nullable; outlet ONLINE boleh `null`                                                                                                                                                                                     |
| `address`                              | `string?`                                               | Nullable                                                                                                                                                                                                                 |
| `latitude`                             | `number?` (-90..90)                                     | Nullable                                                                                                                                                                                                                 |
| `longitude`                            | `number?` (-180..180)                                   | Nullable                                                                                                                                                                                                                 |
| `supply_warehouse_slugs`               | `string[]` (min 1, max 20, no dup)                      | **Wajib di create.** Slug warehouse `FINISH_GOODS` aktif. Urutan array = `priority` (1 = utama). Di PUT: present → **replace penuh**; absent → junction tidak berubah                                                    |
| `slug`                                 | `string` (response only)                                | Public identifier; auto dari `name`; **write-once**                                                                                                                                                                      |
| `supplies`                             | `Array<{warehouse_slug,name,priority}>` (response only) | Sorted asc by `priority`; **warehouse trashed di-exclude** (sejak 2026-07-09 — defense-in-depth, normal flow sudah blokir warehouse trashed sambil masih supply outlet aktif via guard di `warehouseService.softDelete`) |
| `updated_by`                           | `string?` (response only)                               | Email aktor terakhir mutasi                                                                                                                                                                                              |
| `created_at`/`updated_at`/`deleted_at` | `DateTime`                                              | `deleted_at` null = aktif                                                                                                                                                                                                |

> `id` (uuid) **tidak di-expose** — gunakan `slug` untuk semua operasi CRUD. `warehouse_id` uuid junction juga internal — kontrak pakai `warehouse_slug`.

### Query param table

| Param       | Type          | Default      | Notes                                                         |
| ----------- | ------------- | ------------ | ------------------------------------------------------------- |
| `search`    | `string?`     | —            | ILIKE `name` **+ `code`** (OR, case-insensitive, GIN trigram) |
| `type`      | `OutletType?` | —            | Filter equality (single enum)                                 |
| `trash`     | `boolean`     | `false`      | `true` → `deleted_at != null`                                 |
| `page`      | `number`      | `1`          | —                                                             |
| `take`      | `number`      | `25`         | max `100`                                                     |
| `sortBy`    | enum          | `updated_at` | whitelist: `code`, `name`, `type`, `created_at`, `updated_at` |
| `sortOrder` | `asc`/`desc`  | `desc`       | —                                                             |

### Slug & code generation

- `generateOutletSlug(name)` = `normalizeSlug(name)`; collision → suffix `-2`, `-3`, …
- `generateOutletCode(name)` = `OUT-` + inisial tiap kata uppercase (multi-kata) atau 3 huruf pertama (1 kata); non-alfanumerik dibuang; collision → suffix `-2`, `-3`, …
- Race pada slug/code ditangkap via `@unique` + P2002 → `BadRequestError("Kode/slug outlet sudah digunakan")`.

### Enum (Prisma)

```prisma
enum OutletType {
  RETAIL
  ONLINE
  POPUP
}
```

FE re-derive dari `@/shared/types` — jangan duplikasi literal.

---

## 4. Routing

Semua endpoint protected (Bearer) + account `ACTIVE` (gate diwarisi dari `app.routes.ts`).

| Method | Path             | Body / Query                       | Status sukses             | Error utama                                        |
| ------ | ---------------- | ---------------------------------- | ------------------------- | -------------------------------------------------- |
| DELETE | `/clean`         | —                                  | 200 `{ deleted: number }` | 400 (trash kosong), 401, 403                       |
| PATCH  | `/restore/:slug` | —                                  | 200 `{ restored: true }`  | 400 (tidak di trash), 401, 403, 404                |
| GET    | `/`              | `QueryOutletDTO` (query)           | 200 `PaginatedResponse`   | 401, 403, 422                                      |
| POST   | `/`              | `RequestOutletDTO` (json)          | 201 `ResponseOutletDTO`   | 400 (dup code/slug, supply invalid), 401, 403, 422 |
| PUT    | `/:slug`         | `Partial<RequestOutletDTO>` (json) | 200 `ResponseOutletDTO`   | 400, 401, 403, 404, 422                            |
| GET    | `/:slug`         | —                                  | 200 `ResponseOutletDTO`   | 401, 403, 404                                      |
| DELETE | `/:slug`         | —                                  | 200 `{ deleted: true }`   | 400 (sudah di trash), 401, 403, 404                |

**Route ordering:** `/clean` dan `/restore/:slug` di-register **sebelum** `/:slug` (Hono match top-down) — terverifikasi test route-ordering.

> **Return note:** `softDelete`/`restore`/`clean` mengembalikan objek ringan (`{ deleted }` / `{ restored }` / `{ deleted: number }`), **bukan** `ResponseOutletDTO`. FE cukup refetch list setelah aksi ini.

### Permission keys

| Action                    | Permission key   |
| ------------------------- | ---------------- |
| Read list / detail        | `outlet:read`    |
| Create                    | `outlet:create`  |
| Update                    | `outlet:update`  |
| Soft delete / clean trash | `outlet:delete`  |
| Restore                   | `outlet:restore` |

> Perm baru — perlu re-seed RBAC (`SEED_TARGET_DB=<database name> bun run db:seed:rbac`) saat deploy.

---

## 5. Database / Index

```prisma
enum OutletType {
  RETAIL
  ONLINE
  POPUP
}

model Outlet {
  id         String     @id @default(uuid())
  slug       String     @unique @db.VarChar(255)
  code       String     @unique @db.VarChar(50)
  name       String     @db.VarChar(100)
  type       OutletType @default(RETAIL)
  phone      String?    @db.VarChar(20)
  address    String?
  latitude   Decimal?   @db.Decimal(9, 6)
  longitude  Decimal?   @db.Decimal(9, 6)
  updated_by String?
  created_at DateTime   @default(now())
  updated_at DateTime   @updatedAt
  deleted_at DateTime?

  supplies OutletWarehouse[]

  @@index([deleted_at])
  @@index([deleted_at, updated_at])
  @@index([deleted_at, name])
  @@index([deleted_at, created_at])
  @@index([updated_at])
  @@index([created_at])
  @@index([name])
  @@index([type])
  @@map("outlets")
}

model OutletWarehouse {
  outlet_id    String
  warehouse_id String
  priority     Int
  created_at   DateTime @default(now())

  outlet    Outlet    @relation(fields: [outlet_id], references: [id], onDelete: Cascade)
  warehouse Warehouse @relation(fields: [warehouse_id], references: [id], onDelete: Restrict)

  @@id([outlet_id, warehouse_id])
  @@index([warehouse_id])
  @@map("outlet_warehouses")
}
```

### FK semantics

- `outlet_id` → **Cascade**: hard-delete outlet (`clean`) menyapu junction otomatis.
- `warehouse_id` → **Restrict**: hard-delete warehouse tertahan selama masih direferensikan; `warehouse.clean` pre-check → 409 (lihat guard di module warehouse).

### Index rationale

| Index                                             | Query pattern                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `[deleted_at]`                                    | Filter trash/active                                                                               |
| `[deleted_at, updated_at]`                        | List default (aktif + sort `updated_at desc`)                                                     |
| `[deleted_at, name]` / `[deleted_at, created_at]` | Filter aktif + sort `name`/`created_at`                                                           |
| `[type]`                                          | Filter `type` (kardinalitas rendah; tanpa composite — tabel kecil, deviasi tercatat di spec §2.4) |
| `slug @unique` / `code @unique`                   | Lookup + dup guard                                                                                |
| `[warehouse_id]` (junction)                       | Guard delete warehouse (lookup by warehouse)                                                      |
| PK `[outlet_id, warehouse_id]`                    | Lookup supplies per outlet (prefix)                                                               |

### GIN trigram index (raw SQL migration)

Migration `20260708062748_outlet_crud` (bagian manual):

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "outlets_name_trgm" ON "outlets" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "outlets_code_trgm" ON "outlets" USING GIN (code gin_trgm_ops);
```

Search memakai `contains` (ILIKE `%term%`) di `name` OR `code` — B-tree tidak sargable untuk leading wildcard.

---

## 6. Error Catalog

Verbatim dari `outlet.service.ts` (+ guard di `warehouse.service.ts`):

| HTTP | Message                                                      | Trigger                                                                                     |
| ---- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 422  | "Validation failed"                                          | Body/query/param gagal Zod — termasuk supply <1 / >20 / duplikat (`ValidationError` global) |
| 400  | "Kode/slug outlet sudah digunakan"                           | `create`/`update` P2002 pada `code` atau `slug` (race)                                      |
| 400  | "Warehouse berikut tidak ditemukan / sudah dihapus: {slugs}" | Supply slug tak match warehouse aktif                                                       |
| 400  | "Warehouse berikut bukan tipe FINISH_GOODS: {slugs}"         | Supply ke warehouse non-FG                                                                  |
| 400  | "Outlet sudah berada di trash"                               | `softDelete` saat `deleted_at` sudah terisi                                                 |
| 400  | "Outlet tidak di trash"                                      | `restore` saat `deleted_at = null`                                                          |
| 400  | "Tidak ada outlet di trash"                                  | `clean` saat tak ada soft-deleted                                                           |
| 404  | "Outlet tidak ditemukan"                                     | `detail`/`update`/`softDelete`/`restore` slug tak ada (termasuk race-delete P2025)          |
| 401  | (dari authenticate)                                          | No/invalid Bearer token                                                                     |
| 403  | (dari requireActive / requirePerm)                           | Account bukan `ACTIVE`, atau tanpa perm key                                                 |

**Efek samping di module Warehouse** (lihat [`../warehouse/README.md`](../warehouse/README.md)):

| HTTP | Message                                                                          | Trigger                                                                |
| ---- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 400  | "Gudang masih menjadi pemasok outlet aktif: {codes}. Lepas dulu di edit outlet." | `warehouse.softDelete` saat masih supply outlet aktif                  |
| 409  | "Gudang masih direferensikan outlet: {slugs}"                                    | `warehouse.clean` saat trashed warehouse masih direferensikan junction |

---

## 7. Testing

| File                                     | Type                             | Command                                           |
| ---------------------------------------- | -------------------------------- | ------------------------------------------------- |
| `src/test/outlet/outlet.schema.test.ts`  | Unit — Zod parse (valid/invalid) | `bun test src/test/outlet/outlet.schema.test.ts`  |
| `src/test/outlet/outlet.service.test.ts` | Unit — business logic + race     | `bun test src/test/outlet/outlet.service.test.ts` |
| `src/test/outlet/outlet.routes.test.ts`  | Integration — HTTP full-flow     | `bun test src/test/outlet/outlet.routes.test.ts`  |

Coverage:

- `schema` — Request valid + default RETAIL, code spasi ditolak, supply kosong/duplikat/>20 ditolak, latitude out-of-range ditolak, Query coerce+default, Response full-row parse dengan supplies
- `create` — slug + auto-code inisial multi-kata / 3-huruf 1-kata / collision `-2`; code manual verbatim + dup → `BadRequestError`; supply unknown/trashed/non-FG → 400 dengan daftar; **race** (parallel same code) → 1 success + 1 error
- `detail`/`update` — unknown slug → `NotFoundError`; rename keeps slug (write-once); code updatable; phone null round-trip; supply present → replace penuh; absent → preserved
- `list` — filter `type`, search `name`+`code`, default exclude trash, `trash=true`, echo-back query
- `softDelete`/`restore`/`clean` — round-trip preserve supplies; double ops → `BadRequestError`; clean menyapu junction
- routes — 401 anon, 403 tanpa perm, 422 zod, 400 supply invalid, CRUD happy 201/200, concurrency 201+400, route ordering `/clean` vs `/:slug`

Full suite: `bun test src/test/outlet` → **27 pass**. Guard warehouse: `bun test src/test/warehouse` → **23 pass**.

---

## 8. Add-Feature Checklist

- [ ] Update `RequestOutletSchema` / `ResponseOutletSchema` di `outlet.schema.ts`
- [ ] Update FE mirror schema di `app/src/features/outlet/outlet.schema.ts` (saat FE ada)
- [ ] Tambah migrasi Prisma jika ada perubahan model
- [ ] Tambah index jika ada kolom baru di `where`/`orderBy` (GIN trigram untuk kolom search)
- [ ] Tambah/update unit + integration test (termasuk race jika ada unique baru)
- [ ] Update `frontend-integration.md` (schema, endpoint table, hooks)
- [ ] Update folder `Outlet` di `docs/postman/erp-flamboyan.postman_collection.json`
- [ ] `bun run gate` → 0 error / 0 warn (conventions + arch + typecheck)
- [ ] `bun test src/test/outlet/` → semua hijau

---

## 9. Cross-references

- **Read-only Sales/BARDAT JSON grids:** [View contract](view/README.md)
- **Read-only FG stock per outlet:** [Stock contract](stock/README.md)

- **Global conventions:** [`docs/CONVENTIONS.md`](../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../ERROR_HANDLING.md)
- **Auth & perms:** [`docs/AUTH.md`](../../AUTH.md)
- **Database ER:** [`docs/DATABASE.md`](../../DATABASE.md)
- **Sibling (pola + guard):** [`docs/application/warehouse/README.md`](../warehouse/README.md)
- **FE contract:** [`docs/application/outlet/frontend-integration.md`](./frontend-integration.md)
- **Spec:** [`docs/superpowers/specs/2026-07-08-outlet-crud-design.md`](../../superpowers/specs/2026-07-08-outlet-crud-design.md)
- **Plan:** [`docs/superpowers/plans/2026-07-08-outlet-crud.md`](../../superpowers/plans/2026-07-08-outlet-crud.md)
