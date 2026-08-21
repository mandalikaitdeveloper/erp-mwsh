# Outlet CRUD — Design Spec

**Date:** 2026-07-08
**Branch:** `feature/outlet-crud`
**Status:** Approved design, pre-implementation
**Scope:** Backend only — modul `src/modules/application/outlet/` + guard di modul `warehouse`.

---

## 1. Context & Decisions

Modul Outlet belum ada sama sekali di codebase. Dokumen `_temp/outlet/*` (StockLocation parent-child, int id, `code` global, 10 endpoint, import async) adalah desain iterasi lama dan **tidak diikuti** — dipakai hanya sebagai referensi fitur. Pola acuan = modul `warehouse` live.

Keputusan yang sudah dikunci bersama user:

| #   | Keputusan        | Pilihan                                                                                                                                                                                                                               |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Data model       | Standalone `Outlet` mirror Warehouse (uuid + slug), **bukan** StockLocation parent-child                                                                                                                                              |
| 2   | Identity         | `slug` = URL identity, auto-generate immutable dari `name`. `code` = business key unik, atribut terpisah                                                                                                                              |
| 3   | `code`           | Input user opsional; absent/null → auto-generate `OUT-` + inisial kata `name` (Pakuwon Mall Surabaya → `OUT-PMS`; 1 kata → 3 huruf pertama; collision → suffix `-2`, `-3`, …). `code` **boleh diupdate** via PUT; `slug` tidak pernah |
| 4   | Tipe             | Single enum `OutletType { RETAIL, ONLINE, POPUP }`, default `RETAIL`                                                                                                                                                                  |
| 5   | Field tambahan   | `phone?` (VarChar 20), `address?`, `latitude?`/`longitude?` (Decimal 9,6)                                                                                                                                                             |
| 6   | Endpoint         | 7 endpoint mirror warehouse (tanpa bulk/force per-item)                                                                                                                                                                               |
| 7   | Supply route     | **Wajib fase ini**: junction `OutletWarehouse`, min 1 max 20 warehouse FG, priority = urutan array, replace strategy di update, guard delete di modul warehouse                                                                       |
| 8   | Referensi supply | `supply_warehouse_slugs: string[]` (slug, bukan uuid — uuid warehouse tidak di-expose di response DTO)                                                                                                                                |
| 9   | Detail warehouse | Response detail warehouse menampilkan `outlets: [...]` (semua outlet yang di-supply, termasuk trashed). **List warehouse meng-omit field ini** — `Omit<>`/`.omit()` di consumer, `ResponseWarehouseSchema` tetap satu base schema     |

**Out of scope fase ini:** bulk soft-delete, force delete per-item, import CSV/XLSX, master picker outlet, sheet sync, export, frontend.

---

## 2. Database (Step A — `backend-database`)

### 2.1 Prisma models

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

`Warehouse` mendapat relasi balik `outlet_supplies OutletWarehouse[]` — satu-satunya perubahan pada model existing.

### 2.2 FK semantics

- `outlet_id` → **Cascade**: hard-delete outlet (clean) menyapu junction otomatis.
- `warehouse_id` → **Restrict**: DB-level guard; hard-delete warehouse gagal selama masih direferensikan.

### 2.3 GIN trigram migration (search `contains insensitive`)

Search list meliputi `name` + `code` via `contains, mode: "insensitive"`. SOP mewajibkan GIN trgm. Buat via `prisma migrate dev --create-only` lalu edit manual:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "outlets_name_trgm" ON "outlets" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "outlets_code_trgm" ON "outlets" USING GIN (code gin_trgm_ops);
```

### 2.4 Index rationale

| Query pattern                                   | Index                                 |
| ----------------------------------------------- | ------------------------------------- |
| trash toggle `deleted_at`                       | `[deleted_at]`                        |
| filter deleted_at + sortBy updated_at (default) | `[deleted_at, updated_at]`            |
| filter deleted_at + sortBy name                 | `[deleted_at, name]`                  |
| filter deleted_at + sortBy created_at           | `[deleted_at, created_at]`            |
| filter `type`                                   | `[type]`                              |
| search name/code contains                       | GIN trgm (§2.3)                       |
| detail by slug / dup check code                 | `@unique`                             |
| guard: junction by warehouse                    | `[warehouse_id]`                      |
| junction by outlet                              | PK prefix `[outlet_id, warehouse_id]` |

**Deviasi beralasan:** `sortBy=type` dan `sortBy=code` tidak diberi composite `[deleted_at, X]` — kardinalitas type rendah (3 nilai) dan code sudah unique; tabel outlet kecil (puluhan–ratusan row), planner cukup pakai `[deleted_at]`. Verifikasi `EXPLAIN ANALYZE` di checklist commit.

### 2.5 Migration steps

1. `bunx prisma migrate dev --name outlet_crud --create-only` → tambah SQL trgm §2.3 → `bunx prisma migrate dev`.
2. `bunx prisma generate`.

---

## 3. Schema / DTO (Step B — `backend-schema-dto`)

File: `src/modules/application/outlet/outlet.schema.ts`. **Tepat 4 pasang export** (R005), tanpa derived variant — konsumen panggil `.partial()` sendiri.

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
    ), // sorted asc by priority — inline object, BUKAN export schema terpisah (jaga R005)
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

Catatan:

- `id` uuid internal **tidak** di-expose (konsisten warehouse).
- `z.input` untuk Request/Query/Param, `z.infer` untuk Response.
- `OUTLET_SORT_KEYS` bukan `XSchema` → tidak kena aturan pasangan DTO (preseden `WAREHOUSE_SORT_KEYS`).

---

## 4. Service (Step C — `backend-service`)

File: `src/modules/application/outlet/outlet.service.ts`. Functional exports; satu-satunya layer yang import `config/prisma` (D1). Tidak ada raw SQL — ORM cukup.

### 4.1 Helpers

- `mapResponse(row)` — Prisma row (include supplies+warehouse) → `ResponseOutletDTO`; supplies sorted asc priority, `latitude/longitude` via `Number()`.
- `generateOutletSlug(name)` — `normalizeSlug` + counter loop (pola `generateWarehouseSlug`).
- `generateOutletCode(name)` — `OUT-` + inisial tiap kata uppercase (1 kata → 3 huruf pertama); collision → suffix `-2`, `-3`, … TOCTOU pada kedua generator tertutup catch P2002 di create.
- `resolveSupplyWarehouses(tx, slugs)` — satu `findMany` `slug IN (...)`, `deleted_at: null`:
    - slug tidak ketemu → `BadRequestError("Warehouse berikut tidak ditemukan / sudah dihapus: <slugs>")`
    - warehouse tanpa `type has FINISH_GOODS` → `BadRequestError("Warehouse berikut bukan tipe FINISH_GOODS: <slugs>")`
    - return array id terurut sesuai input (priority = idx + 1).

### 4.2 Fungsi

| Fungsi                           | Perilaku                                                                                                                                                                                                                                                                                                                                                                                                                     | SOP        |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `list(query)`                    | `GetPagination`; where: trash toggle `deleted_at`, `type`, search OR `name`/`code` contains insensitive; `include supplies { include warehouse, orderBy priority asc }`; `Promise.all([findMany, count])`; return `PaginatedResponse` echo `query`                                                                                                                                                                           | no N+1     |
| `detail(slug)`                   | `findFirst` + include supplies; null → `NotFoundError("Outlet tidak ditemukan")`                                                                                                                                                                                                                                                                                                                                             |            |
| `create(data, actorEmail)`       | Satu `$transaction`: (1) `resolveSupplyWarehouses`, (2) generate slug + code (kalau `code` absent/null), (3) `outlet.create` dengan `updated_by: actorEmail`, (4) `outletWarehouse.createMany` priority idx+1, (5) refetch include. try/catch: P2002 → `BadRequestError("Kode/slug outlet sudah digunakan")`                                                                                                                 | R003       |
| `update(slug, data, actorEmail)` | `findFirst` → 404. Satu `$transaction`: update field yang present (`code`/`name`/`type`/`phone`/`address`/`latitude`/`longitude`; **slug TIDAK diregenerate saat name berubah**); kalau `supply_warehouse_slugs` present → `resolveSupplyWarehouses` + **replace** (`deleteMany` + `createMany`); absent → junction tidak disentuh; `updated_by` selalu diset. try/catch: P2002 → 400, P2025 (`isPrismaNotFoundError`) → 404 | R003, R007 |
| `softDelete(slug, actorEmail)`   | `findFirst` → 404; sudah trashed → `BadRequestError("Outlet sudah berada di trash")`; update `deleted_at: now()` + `updated_by`; try/catch P2025 → 404. Junction tetap utuh                                                                                                                                                                                                                                                  | R007       |
| `restore(slug, actorEmail)`      | `findFirst` → 404; tidak di trash → `BadRequestError("Outlet tidak di trash")`; clear `deleted_at`; try/catch P2025 → 404. Edge: supplies bisa berisi warehouse yang sementara itu sudah trashed — diterima, FE yang menampilkan                                                                                                                                                                                             | R007       |
| `clean(actorEmail)`              | count trashed; 0 → `BadRequestError("Tidak ada outlet di trash")`; `deleteMany` trashed; junction tersapu FK Cascade                                                                                                                                                                                                                                                                                                         |            |

### 4.3 Perubahan modul `warehouse`

#### 4.3.1 Detail warehouse menampilkan outlets

`ResponseWarehouseSchema` (di `warehouse.schema.ts`) mendapat field baru:

```ts
outlets: z.array(
    z.object({
        slug:       z.string(),
        code:       z.string(),
        name:       z.string(),
        type:       z.enum(OutletType),
        priority:   z.number(),  // posisi warehouse ini di supply route outlet tsb (1 = utama)
        deleted_at: z.date().nullable(), // trashed outlet tetap tampil — FE gray-out
    }),
), // sorted asc by outlet name — inline object, bukan export schema terpisah
```

- `warehouse.service.detail(slug)`: `include: { outlet_supplies: { include: { outlet: true } } }` → map ke `outlets` (sorted `name` asc). Satu query, no N+1.
- `warehouse.service.list(query)`: **tidak** include junction; item bertipe `Omit<ResponseWarehouseDTO, "outlets">` — utility type di consumer (service return type), schema file tetap satu base pair (Iron Law R005 aman).
- `mapResponse` warehouse dipecah: base mapper (list) + detail mapper yang menambah `outlets`.
- Konsekuensi kontrak: FE mirror `ResponseWarehouseSchema` + test warehouse existing harus disesuaikan (list item tanpa `outlets`, detail dengan `outlets`).

#### 4.3.2 Delete guard

- `softDelete(slug, actorEmail)`: sebelum trash, hitung junction ke outlet **aktif** — `outletWarehouse.count({ where: { warehouse_id: w.id, outlet: { deleted_at: null } } })`. > 0 → ambil daftar code outlet → `BadRequestError("Gudang masih menjadi pemasok outlet aktif: <codes>. Lepas dulu di edit outlet.")`.
- `clean(actorEmail)`: pre-check — trashed warehouse yang masih direferensikan junction (outlet apa pun, termasuk trashed) → `ConflictError` **409** (aturan project: FK Restrict → 409). User harus clean/detach outlet dulu.

Modifikasi ini di dalam modul warehouse sendiri — bukan cross-feature service import (S1 aman; akses junction via prisma langsung).

---

## 5. Controller + Routes (Steps D/E — `backend-controller-routes`)

Files: `outlet.controller.ts` + `outlet.route.ts`. Mirror warehouse persis.

### 5.1 Controller

- Payload via `getValidated<T>(c, "json"|"query"|"param")`.
- `actorEmail = (c.get("user") as RequestUser).email` di semua mutasi → diteruskan ke service (`updated_by`).
- `logActivity` setelah service sukses, sebelum `sendSuccess` (R002); GET tidak pernah log.
- Return `sendSuccess(c, data, status)` — named export dari `lib/api.response.ts` (R004).

| Handler             | Activity | Description                  |
| ------------------- | -------- | ---------------------------- |
| `createHandler`     | `CREATE` | `Outlet: <code>`             |
| `updateHandler`     | `UPDATE` | `Outlet #<slug>: <name>`     |
| `softDeleteHandler` | `DELETE` | `Soft-delete Outlet #<slug>` |
| `restoreHandler`    | `UPDATE` | `Restore Outlet #<slug>`     |
| `cleanHandler`      | `CLEAN`  | `Outlet`                     |

### 5.2 Routes

`export default` Hono instance (R006). Specific path SEBELUM `/:slug`. `requirePerm` eksplisit per route + `validate()` middleware.

| Urutan | Method | Path             | Perm             | Validate                                     | Status  |
| ------ | ------ | ---------------- | ---------------- | -------------------------------------------- | ------- |
| 1      | DELETE | `/clean`         | `outlet:delete`  | —                                            | 200     |
| 2      | PATCH  | `/restore/:slug` | `outlet:restore` | param                                        | 200     |
| 3      | GET    | `/`              | `outlet:read`    | query                                        | 200     |
| 4      | POST   | `/`              | `outlet:create`  | json `RequestOutletSchema`                   | **201** |
| 5      | PUT    | `/:slug`         | `outlet:update`  | param + json `RequestOutletSchema.partial()` | 200     |
| 6      | GET    | `/:slug`         | `outlet:read`    | param                                        | 200     |
| 7      | DELETE | `/:slug`         | `outlet:delete`  | param                                        | 200     |

### 5.3 Wiring

- `src/lib/permissions.ts`: blok `OUTLET` baru — `outlet:{read,create,update,delete,restore}` (deskripsi Bahasa Indonesia, pola blok WAREHOUSE). Perlu re-seed RBAC setelah merge.
- `src/modules/application/app.routes.ts`: `appRoutes.route("/outlet", outletRoute)` setelah `/warehouse`. Gate `authenticate + requireActive` diwarisi parent; `requirePerm` tetap eksplisit per route.

---

## 6. Error catalog

| HTTP | Pesan                                                                            | Trigger                                                                                            |
| ---- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 422  | Validation failed                                                                | Body/query/param gagal Zod (termasuk supply <1, >20, duplikat) — `ValidationError` standar project |
| 400  | `Kode/slug outlet sudah digunakan`                                               | P2002 create/update                                                                                |
| 400  | `Warehouse berikut tidak ditemukan / sudah dihapus: <slugs>`                     | Supply slug tidak match warehouse aktif                                                            |
| 400  | `Warehouse berikut bukan tipe FINISH_GOODS: <slugs>`                             | Supply ke warehouse non-FG                                                                         |
| 400  | `Outlet sudah berada di trash`                                                   | softDelete pada row trashed                                                                        |
| 400  | `Outlet tidak di trash`                                                          | restore pada row aktif                                                                             |
| 400  | `Tidak ada outlet di trash`                                                      | clean dengan trash kosong                                                                          |
| 400  | `Gudang masih menjadi pemasok outlet aktif: <codes>. Lepas dulu di edit outlet.` | warehouse.softDelete guard                                                                         |
| 404  | `Outlet tidak ditemukan`                                                         | detail/update/delete/restore slug tidak match; P2025                                               |
| 409  | `Gudang masih direferensikan outlet`                                             | warehouse.clean tertahan referensi junction                                                        |
| 500  | Internal Server Error                                                            | Unhandled — global error handler, tidak pernah dilempar manual                                     |

---

## 7. Testing (Step F — `backend-testing`)

Lokasi: `src/test/outlet/`. Runtime `bun test`, `mock()` dari `bun:test`, preload `src/test/setup.ts` (mock prisma/redis/logger/env). Route test file mock `config/redis.js` langsung (bukan hanya via setup).

### 7.1 Unit — `outlet.service.test.ts`

| Suite              | Cases                                                                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| create             | happy + DTO shape; auto-code inisial multi-kata (`OUT-PMS`); auto-code 1 kata (3 huruf); collision code → suffix `-2`; code manual dipakai verbatim; dup code/slug P2002 → 400 |
| supply validation  | slug tidak ditemukan → 400 + daftar; warehouse trashed → 400; non-FG → 400 + daftar; priority = urutan array                                                                   |
| update             | partial field; **slug tidak berubah saat name berubah**; code updatable; supply present → replace; supply absent → junction preserved; unknown slug → 404                      |
| soft/restore/clean | round-trip soft→restore (supplies utuh); softDelete trashed → 400; restore aktif → 400; clean kosong → 400; clean menyapu junction                                             |
| list               | filter type; search name+code; trash toggle; sort; pagination echo query                                                                                                       |
| race               | 2 create paralel code sama → 1 sukses + 1 error 400                                                                                                                            |

### 7.2 Integration — `outlet.routes.test.ts`

`app.request()` full-flow; assert `res.status` eksplisit. Token PASETO via `encryptAccess` dengan `sub = TEST_SUPERADMIN_ID` / `TEST_STAFF_ID` (string arbitrer → 401 `requireActive`).

- 7 route happy path (200/201).
- Tanpa token → 401; tanpa perm (`TEST_STAFF_ID` tanpa `outlet:*`) → 403.
- POST body invalid (supply kosong) → 400.
- Route order: `GET /clean`-like collision tidak terjadi (restore/clean match sebelum `/:slug`).

### 7.3 Warehouse guard + detail outlets — tambah di `src/test/warehouse/`

- softDelete warehouse yang supply outlet aktif → 400 + daftar code.
- softDelete lolos setelah semua outlet pemasoknya trashed.
- clean warehouse yang masih direferensikan junction → 409.
- detail warehouse mengembalikan `outlets` lengkap (sorted name asc, trashed outlet ikut dengan `deleted_at` terisi, `priority` benar).
- list warehouse TIDAK menyertakan field `outlets`.

---

## 8. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                                                                |
| ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Schema 4-pair + Iron Law (R005)                                  | yes      | §3: tepat `Request/Response/Query/ParamOutletSchema` + DTO; `.partial()` inline di route; supplies inline object, bukan export ke-5. §4.3.1: `outlets` di warehouse juga inline; list pakai `Omit<>` di consumer, bukan schema varian baru |
| Mutation handler logActivity (R002)                              | yes      | §5.1: 5 handler mutasi log CREATE/UPDATE/DELETE/CLEAN; GET tidak                                                                                                                                                                           |
| ≥2 mutations → $transaction (R003)                               | yes      | §4.2: create (insert + createMany + refetch) dan update (update + deleteMany + createMany) masing-masing satu `$transaction`                                                                                                               |
| Single mutation try/catch (R007)                                 | yes      | §4.2: update/softDelete/restore try/catch P2025 → 404 via `isPrismaNotFoundError`; P2002 → 400 via `isPrismaUniqueError`                                                                                                                   |
| ApiResponse not c.json (R004)                                    | yes      | §5.1: `sendSuccess` named export, tidak ada `c.json`                                                                                                                                                                                       |
| Route default export (R006)                                      | yes      | §5.2: `export default outletRoute`                                                                                                                                                                                                         |
| DB-isolation — only service touches prisma (D1)                  | yes      | §4: hanya `outlet.service.ts` (dan `warehouse.service.ts` existing) import `config/prisma`                                                                                                                                                 |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes      | §4-§5: file flat `outlet.{schema,service,controller,route}.ts`; route→controller→service→schema; guard di modul warehouse sendiri, tanpa cross-feature import; tidak ada perubahan `src/lib` yang import modules                           |
| Index design (backend-database)                                  | yes      | §2.4: semua kolom where/orderBy ter-index; composite `[deleted_at, {updated_at,name,created_at}]`; GIN trgm untuk search; deviasi `sortBy=type/code` dicatat + `EXPLAIN ANALYZE` di checklist                                              |
| Raw SQL safety (backend-service §B)                              | N/A      | Tidak ada raw SQL — ORM mencukupi semua query (satu-satunya SQL manual = migration trgm, statis tanpa input user)                                                                                                                          |
| HTTP status codes (backend-controller-routes)                    | yes      | §5.2 + §6: 201 create; P2002 → 400; FK Restrict warehouse.clean → 409; 500 tidak dilempar manual                                                                                                                                           |
| Type safety — no any (backend-type-safety)                       | yes      | DTO dari Zod; `getValidated<T>`; error narrowing via `isPrisma*` helpers; tidak ada raw SQL rows; `rtk tsc --noEmit` di checklist                                                                                                          |
| Testing — unit + integration (backend-testing)                   | yes      | §7: unit business rules + race; integration `app.request` + assert status + token `TEST_SUPERADMIN_ID`; guard warehouse                                                                                                                    |
| Import pipeline (backend-import-pipeline)                        | N/A      | Import CSV/XLSX out of scope fase ini                                                                                                                                                                                                      |
| Export CSV (backend-export-csv)                                  | N/A      | Export out of scope fase ini                                                                                                                                                                                                               |

---

## 9. Cross-references

- Pola acuan: `src/modules/application/warehouse/*` + spec [`2026-07-07-warehouse-crud-design.md`](./2026-07-07-warehouse-crud-design.md)
- Referensi fitur (iterasi lama, tidak diikuti): `_temp/outlet/README.md`, `_temp/outlet/frontend-integration.md`
- SOP gate: `docs/conventions/sop-design-rules.md`
- Memory rules: slug write-once; `updated_by` actor tracking wajib
