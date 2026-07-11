# Module: Outlet

> **Status:** 🟢 **BACKEND v2 SELESAI + import async (long-format) live di `/api/app/outlet/import`.** Schema/service/controller/route/test live di `/api/app/outlet` dengan `supply_warehouse_ids` wajib + supplies di response + WH delete guard. Dokumen ini = source of truth kontrak BE↔FE; **FE belum dibuat** (mirror via `frontend-dev-flow`). Spec: [`../../superpowers/specs/2026-05-29-outlet-mandatory-supply-warehouse-design.md`](../../superpowers/specs/2026-05-29-outlet-mandatory-supply-warehouse-design.md).

**Base path**: `/api/app/outlet` (modul application top-level, **sibling** dari `warehouse`/`inventory`/`me`).
**Source**: `api/src/modules/application/outlet/` — file flat (`outlet.{schema,service,controller,route}.ts`), tidak ada sub-modul.
**Mount**: `appRoutes.route("/outlet", outletRoute)` di `api/src/modules/application/app.routes.ts` (setelah `/warehouse`, sebelum `/inventory`). Gate `authMiddleware + requireActive` diwarisi dari `app.routes.ts`.
**Tests**: `api/src/test/outlet/outlet.service.test.ts`.
**Prisma model**: `StockLocation` (parent, `kind=OUTLET`) + `Outlet` (child 1:1, `outlet_type` + `phone?`) + enum `OutletType { RETAIL, ONLINE, POPUP }`.

Outlet = master data outlet penjualan FG ke end-customer. Scope ini menangani **CRUD master outlet**: list/detail/create/update, soft-delete (trash) + restore + clean permanen, bulk soft-delete & bulk force-delete, pencarian/filter/sort + pagination. **Tidak ada stok** di sini — relasi balik (`fg_inventories` outlet) ditunda sampai modul stock dibangun.

> **Catatan khusus (baca sebelum integrasi):**
> 1. **Parent-child schema**: identity (id/code/name/timestamps/deleted_at) di `StockLocation`; atribut `outlet_type` + `phone` di child `Outlet`. Semua mutasi atomic via `$transaction` di service.
> 2. **Soft-delete via `StockLocation.deleted_at`** (selaras Warehouse/RM/FG). Trash view = `?trash=true`. Delete/restore = endpoint sendiri.
> 3. **`code`** = business key unik **global lintas Warehouse + Outlet** (`@unique` di `StockLocation`, `VarChar(50)`), no-spasi → pakai `_`. Konvensi prefix `OUT_*`.
> 4. **`type`** = enum `OutletType` (`RETAIL` / `ONLINE` / `POPUP`). Default = `RETAIL`. Filter list via `?type=`.
> 5. **`phone`** opsional & nullable di payload (outlet `ONLINE` mungkin tidak punya nomor dedicated). Validasi max 20 char di Zod.
> 6. **Supply route wajib (v2)**: setiap outlet WAJIB ter-attach ≥ 1 warehouse FG via field `supply_warehouse_ids: number[]` di body create/update. Junction `OutletWarehouse` ditulis atomic dalam `$transaction` outlet. Update = **replace strategy** (kalau field present). Priority auto-assign by array order (idx+1). Validasi: warehouse harus `warehouse_type=FINISH_GOODS`, tidak boleh duplikat, tidak boleh refer warehouse yg soft-deleted.
> 7. **WH delete guard (v2)**: `warehouse.softDelete` & `bulkDelete` tertolak 400 kalau warehouse target masih jadi supply outlet aktif. User wajib detach di edit outlet dulu.
> 8. **POS integrasi**: outlet jadi node first-class untuk stok FG (POS project terpisah konsumsi via `/api/app/outlet/:id` detail + `master/outlet` picker + future `inventory/fg/stock?location_id=...`).
>
> 🔁 **Picker untuk modul lain → pakai `master/outlet`, BUKAN list di sini.** Form yang butuh select Outlet (transfer, POS HQ dashboard, stock-adjustment FG outlet) konsumsi [`/api/app/master/outlet`](../master/outlet/README.md) — payload ramping. Mutasi di sini **wajib** invalidate `["master.outlet"]` di FE.

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List outlet (paginated) | `GET /api/app/outlet` | filter `type`, `search`, sort whitelist, `trash` toggle |
| Detail outlet | `GET /api/app/outlet/:id` | row mentah → DTO (parent+child join) |
| Tambah outlet | `POST /api/app/outlet` | **201**; `code` unik global (P2002 → 400). `$transaction` insert StockLocation + Outlet + OutletWarehouse[]. Body wajib `supply_warehouse_ids` min 1, max 20. |
| Update outlet | `PUT /api/app/outlet/:id` | partial; absent = skip. Bisa update code/name (parent), type/phone (child), atau supply_warehouse_ids (junction replace). |
| Soft-delete | `DELETE /api/app/outlet/:id` | set `StockLocation.deleted_at = now()` |
| Bulk soft-delete | `DELETE /api/app/outlet/bulk` | `{ ids[] }` → updateMany kind=OUTLET |
| Restore | `PATCH /api/app/outlet/restore/:id` | clear `deleted_at` |
| Force delete | `DELETE /api/app/outlet/force/:id` | **harus di trash dulu**; cascade hapus child Outlet/Address/junction |
| Bulk force delete | `DELETE /api/app/outlet/bulk/force` | `{ ids[] }` hanya yang `deleted_at != null` |
| Clean (kuras trash) | `DELETE /api/app/outlet/clean` | hard-delete semua outlet `deleted_at != null` |
| Import outlet (CSV/XLSX) | `/api/app/outlet/import/*` | Pipeline async (BullMQ); long-format header. Detail: [`./import/README.md`](./import/README.md). |

### Out of scope (fase berikutnya)

- **Address Outlet** (`LocationAddress`) — schema sudah ada (FK ke StockLocation 1:0..1), endpoint CRUD belum. Akan ditambahkan saat ada kebutuhan UI form.
- **Endpoint junction terpisah** (`/outlet/:id/supply/*`) — keputusan v2: TIDAK. Supply dikelola embedded via field `supply_warehouse_ids` di body outlet create/update (replace strategy).
- **Stok per outlet** — relasi balik ke `fg_inventories` di outlet ditunda; akan diset saat modul stock dibangun.
- **Cascade FK pre-check** sebelum hard-delete (cek stock/transfer/junction). Sekarang `hardDelete` cuma hapus row StockLocation; Cascade FK bawaan menyapu child (Outlet, LocationAddress, OutletWarehouse junction). Tambah pre-check saat relasi inventory hidup.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌──────────── outlet/outlet.route.ts ──────────────────────┐
│ Hono router, base /api/app/outlet                         │
│ specific paths (/bulk, /bulk/force, /restore/:id,         │
│ /force/:id, /clean) DIDAFTAR SEBELUM "/:id"               │
└──────────────────────┬────────────────────────────────────┘
                       ▼
┌──────────── outlet.controller.ts (handler fn) ────────────┐
│ getValidated<T>(c, "json"|"query"|"param")                │
│ panggil outletService.*                                   │
│ logActivity(c, "CREATE|UPDATE|DELETE|CLEAN", desc)        │
│ ApiResponse.sendSuccess(c, data, <code>, query?)          │
└──────────────────────┬────────────────────────────────────┘
                       ▼
┌──────────── outlet.service.ts (fungsi terekspor) ────────┐
│ create / update         → $transaction (StockLoc + Outlet)│
│ detail / list           → stockLocation.findMany +        │
│                            include outlet                 │
│ softDelete / restore    → update StockLocation.deleted_at │
│ hardDelete / bulkHard   → delete StockLocation (cascade)  │
│ bulkDelete / clean      → updateMany / $transaction       │
│ P2002 → ApiError(400) via rethrowPrismaError              │
│ buildWhere lock kind=OUTLET (scope isolation)             │
└──────────────────────┬────────────────────────────────────┘
                       ▼
              Prisma → PostgreSQL (StockLocation + Outlet child)
```

### Mermaid: Create flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as outlet.route
    participant V as validate("json", RequestOutletSchema)
    participant C as outlet.controller.createHandler
    participant S as outlet.service.create
    participant DB as Prisma/PG

    FE->>R: POST /api/app/outlet { code, name, type, phone }
    R->>V: Zod parse
    V->>C: c.set("validated:json", parsed)
    C->>S: create(body)
    S->>DB: BEGIN TX
    S->>DB: stockLocation.create({ code, name, kind:"OUTLET" })
    S->>DB: outlet.create({ location_id, outlet_type, phone })
    S->>DB: stockLocation.findUniqueOrThrow(include:{outlet:true})
    DB-->>S: row { id, code, name, kind, deleted_at, outlet:{outlet_type,phone} }
    S-->>C: ResponseOutletDTO
    C->>DB: logActivity (CREATE Outlet: <code>)
    C-->>FE: 201 { status:"success", data:{...} }
```

---

## 3. DTO / Schema (SSOT)

**Source**: `api/src/modules/application/outlet/outlet.schema.ts`. Block Zod **verbatim**:

```ts
import { z } from "zod";
import { OutletType } from "../../../generated/prisma/enums.js";

export const RequestOutletParamSchema = z.object({
    id: z.coerce.number().int().positive("ID outlet tidak valid"),
});
export type RequestOutletParamDTO = z.infer<typeof RequestOutletParamSchema>;

export const RequestOutletSchema = z.object({
    code: z
        .string({ error: "Kode outlet tidak boleh kosong" })
        .max(50, "Kode outlet maksimal 50 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z
        .string({ error: "Nama outlet tidak boleh kosong" })
        .min(2, "Nama outlet minimal 2 karakter")
        .max(100, "Nama outlet maksimal 100 karakter"),
    type: z.enum(OutletType).default("RETAIL"),
    phone: z
        .string()
        .trim()
        .max(20, "Nomor telepon maksimal 20 karakter")
        .nullable()
        .optional(),
    // v2: supply route wajib min 1 warehouse FG, max 20.
    supply_warehouse_ids: z
        .array(z.number().int().positive())
        .min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG")
        .max(20, "Maksimal 20 warehouse pemasok per outlet"),
});
export type RequestOutletDTO = z.infer<typeof RequestOutletSchema>;

export const OUTLET_SORT_KEYS = ["code", "name", "type", "created_at", "updated_at"] as const;

export const QueryOutletSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    type: z.enum(OutletType).optional(),
    trash: z
        .preprocess((v) => (typeof v === "string" ? v === "true" : v), z.boolean())
        .default(false)
        .optional(),
    sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryOutletDTO = z.infer<typeof QueryOutletSchema>;

export const BulkIdsOutletSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 outlet harus dipilih"),
});
export type BulkIdsOutletDTO = z.infer<typeof BulkIdsOutletSchema>;

export const SupplyWarehouseSchema = z.object({
    warehouse_id: z.number(),  // = StockLocation.id (kind=WAREHOUSE)
    code: z.string(),
    name: z.string(),
    priority: z.number(),
});
export type SupplyWarehouseDTO = z.infer<typeof SupplyWarehouseSchema>;

export const ResponseOutletSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OutletType),
    phone: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    supplies: z.array(SupplyWarehouseSchema),  // sorted asc by priority
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;
```

### 3.1 Request field table

| Field | Tipe | Required | Default | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `code` | `string` | ✅ | — | `max(50)`, `regex(/^\S+$/)` | Unique global di `StockLocation.code`. Prefix konvensi `OUT_*`. |
| `name` | `string` | ✅ | — | `min(2)`, `max(100)` | — |
| `type` | `enum` | ❌ | `"RETAIL"` | `OutletType` | RETAIL / ONLINE / POPUP. |
| `phone` | `string \| null` | ❌ | — | `max(20)`, trim | Nullable; ONLINE outlet boleh `null`. |
| `supply_warehouse_ids` | `number[]` | ✅ | — | `min(1)`, `max(20)`, semua harus `kind=WAREHOUSE` + `warehouse_type=FINISH_GOODS` + `deleted_at=null` + tanpa duplikat | v2. Replace strategy di PUT (kalau present). Priority auto idx+1. |

### 3.2 Response field table

| Field | Tipe | Sumber Prisma | Catatan |
| :--- | :--- | :--- | :--- |
| `id` | `number` | `StockLocation.id` | = `Outlet.location_id` (1:1) |
| `code` | `string` | `StockLocation.code` | |
| `name` | `string` | `StockLocation.name` | |
| `type` | `enum` | `Outlet.outlet_type` | |
| `phone` | `string \| null` | `Outlet.phone` | |
| `created_at` | `Date` | `StockLocation.created_at` | |
| `updated_at` | `Date` | `StockLocation.updated_at` | Diupdate saat parent kena update; **tidak** auto saat child-only update (lihat catatan §3.4). |
| `deleted_at` | `Date \| null` | `StockLocation.deleted_at` | |
| `supplies` | `SupplyWarehouseDTO[]` | `OutletWarehouse` join `StockLocation(warehouse)` | v2. Sorted asc by `priority`. Tiap elemen = `{ warehouse_id, code, name, priority }`. |

### 3.3 Query field table

| Param | Tipe | Default | Catatan |
| :--- | :--- | :--- | :--- |
| `page` | `number` | `1` | 1-based |
| `take` | `number` | `25` (max 500) | |
| `search` | `string` | — | ILIKE pada `name` + `code` |
| `type` | `enum` | — | Filter `OutletType` |
| `trash` | `boolean` | `false` | `?trash=true` = lihat soft-deleted |
| `sortBy` | `enum` | `"updated_at"` | code/name/type/created_at/updated_at |
| `sortOrder` | `enum` | `"desc"` | asc / desc |

### 3.4 Catatan transaksi parent-child

- `create()`: dalam 1 `$transaction` — (1) validate `supply_warehouse_ids` (exist + FG + no dup), (2) insert StockLocation, (3) insert Outlet, (4) `outletWarehouse.createMany` dengan priority idx+1, (5) re-fetch dengan include junction.
- `update()`: kondisional — kalau body punya `code`/`name` update parent; kalau punya `type`/`phone` update child; kalau punya `supply_warehouse_ids` **replace strategy** (deleteMany + createMany junction dengan priority baru). Bisa kombinasi mana saja dalam TX yang sama. Absent `supply_warehouse_ids` = junction tidak berubah.
- `detail()`/`list()`: query parent dengan `kind=OUTLET` + include child + include `outlet_supply_routes` (join warehouse, sort by priority asc).
- `softDelete()`/`restore()`: cuma update `StockLocation.deleted_at` (child + junction tidak disentuh). Restore mengembalikan supply route utuh.
- `hardDelete()`: delete StockLocation → Cascade ke Outlet / LocationAddress / OutletWarehouse junction.

### 3.5 Enum referensi (Prisma)

```prisma
enum OutletType {
    RETAIL
    ONLINE
    POPUP
}
```

Lokasi: `prisma/schema.prisma`. FE re-derive dari `@/shared/types`.

---

## 4. Routing

Semua endpoint terproteksi `authMiddleware + requireActive` lewat parent `app.routes.ts`.

| # | Method | Path | Body / Query | Status (success) | Error utama |
| :-- | :--- | :--- | :--- | :---: | :--- |
| 1 | GET | `/` | `QueryOutletDTO` | **200** | 400 |
| 2 | POST | `/` | `RequestOutletDTO` | **201** | 400 (code dup) |
| 3 | GET | `/:id` | — | **200** | 404 |
| 4 | PUT | `/:id` | `Partial<RequestOutletDTO>` | **200** | 400 / 404 |
| 5 | DELETE | `/:id` | — | **200** | 400 (already trashed) / 404 |
| 6 | DELETE | `/bulk` | `{ ids[] }` | **200** | 400 / 404 |
| 7 | PATCH | `/restore/:id` | — | **200** | 400 (not trashed) / 404 |
| 8 | DELETE | `/force/:id` | — | **200** | 400 (not in trash) / 404 |
| 9 | DELETE | `/bulk/force` | `{ ids[] }` | **200** | 400 / 404 |
| 10 | DELETE | `/clean` | — | **200** | 400 (trash kosong) |

### Response envelope

```jsonc
{ "status": "success", "data": <payload>, "query": <echo>? }
```

Error envelope di [`ERROR_HANDLING.md`](../../ERROR_HANDLING.md).

---

## 5. Database / Indexes

```prisma
model StockLocation {
  id         Int          @id @default(autoincrement())
  code       String       @unique @db.VarChar(50)
  name       String       @db.VarChar(100)
  kind       LocationKind
  created_at DateTime     @default(now())
  updated_at DateTime     @updatedAt
  deleted_at DateTime?

  outlet Outlet?
  // ...
  @@index([kind, deleted_at])
}

model Outlet {
  location_id Int        @id
  outlet_type OutletType @default(RETAIL)
  phone       String?    @db.VarChar(20)
  location    StockLocation @relation(fields: [location_id], references: [id], onDelete: Cascade)
  @@index([outlet_type])
}
```

Migration: `prisma/migrations/20260528102950_location_parent_child_outlet/`.

---

## 6. Error catalog

| HTTP | Pesan | Trigger |
| :--- | :--- | :--- |
| 400 | `Validation Error` | Body/query gagal Zod |
| 400 | `Kode outlet sudah digunakan` | P2002 (unique violation di StockLocation.code) |
| 400 | `Outlet harus di-supply oleh minimal 1 warehouse FG` | v2. `supply_warehouse_ids` kosong (Zod min 1) |
| 400 | `Maksimal 20 warehouse pemasok per outlet` | v2. `supply_warehouse_ids` > 20 (Zod max 20) |
| 400 | `Warehouse pemasok tidak boleh duplikat` | v2. Duplicate ID dalam `supply_warehouse_ids` |
| 400 | `Warehouse berikut tidak ditemukan / sudah dihapus: 12, 18` | v2. ID tidak match WAREHOUSE aktif (deleted_at != null atau bukan kind=WAREHOUSE) |
| 400 | `Warehouse berikut bukan tipe FINISH_GOODS: WH_RM_JKT` | v2. Tipe RM ter-attach (S2 type guard) |
| 400 | `Outlet sudah berada pada status deleted` | softDelete pada row trashed |
| 400 | `Outlet tidak di trash` | restore pada row aktif |
| 400 | `Pindahkan ke trash dulu sebelum hapus permanen` | hardDelete pada row aktif |
| 400 | `Tidak ada outlet yang dipilih` | bulk dengan `ids: []` |
| 400 | `Tidak ada outlet yang akan dihapus` | clean dengan trash kosong |
| 404 | `Outlet tidak ditemukan` | findUnique `null` atau `kind !== OUTLET` (scope isolation) |
| 404 | `Tidak ada outlet yang cocok dengan id terpilih` | bulkDelete tidak match |
| 404 | `Tidak ada outlet di trash yang cocok dengan id terpilih` | bulkHardDelete tidak match |
| 500 | `Internal Server Error` | Error tak terduga |

---

## 7. Testing

Lokasi: `api/src/test/outlet/outlet.service.test.ts` (12 test cases pass).

| Suite | Test cases |
| :--- | :--- |
| `create` | creates+returns DTO, duplicate code → 400, phone optional+saved |
| `detail / update` | unknown id → 404, update name, update phone (round-trip null) |
| `list filter/sort/trash` | filters type + search, excludes trashed by default, trash toggle |
| `soft-delete / restore / force` | soft+restore round-trip, force requires trash |
| `bulk + clean` | bulkDelete, clean empties trash, bulkHardDelete only trashed |
| `scope isolation` | warehouse code dup global → 400, detail outlet refuses warehouse id |

Perintah: `rtk bun test src/test/outlet/`.

---

## 8. Checklist tambah fitur

- [ ] Tambah field di `RequestOutletSchema` (Zod) + tipe TS + tabel field di §3.1.
- [ ] Tulis test unit **sebelum** implementasi (TDD).
- [ ] Tambah `@@index` / migration baru kalau ada filter/sort baru di kolom belum ter-index.
- [ ] Update dokumen ini (DTO, endpoint table, Postman).
- [ ] Update folder Postman `Outlet` di `api/docs/postman/erp-mandalika.postman_collection.json`.
- [ ] `rtk tsc --noEmit` clean.
- [ ] `rtk bun test src/test/outlet/` semua pass.
- [ ] Update FE schema mirror di `frontend-integration.md` + `Diff vs BE = empty`.
- [ ] Update master picker (`docs/application/master/outlet/`) bila DTO ramping kena dampak.

---

## 9. Activity log

Mutasi sukses men-trigger `CreateLogger`:

```ts
{
  activity:    "CREATE" | "UPDATE" | "DELETE" | "CLEAN",
  description: "Outlet[: <code>] [#<id>]",
  email:       <account.email>,
}
```

---

## 10. Referensi silang

- Konvensi global: [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md) · [`../../DATABASE.md`](../../DATABASE.md) (ERD Lokasi).
- Sibling: [`../warehouse/README.md`](../warehouse/README.md) (pola identik + guard delete supply route).
- Sub-module: [`./import/README.md`](./import/README.md) (pipeline async CSV/XLSX import).
- Picker: [`../master/outlet/README.md`](../master/outlet/README.md) · [`../master/warehouse/README.md`](../master/warehouse/README.md) (filter `?type=FINISH_GOODS` dipakai form supply outlet).
- Kontrak FE: [`./frontend-integration.md`](./frontend-integration.md).
- **Spec v2 (mandatory supply)**: [`../../superpowers/specs/2026-05-29-outlet-mandatory-supply-warehouse-design.md`](../../superpowers/specs/2026-05-29-outlet-mandatory-supply-warehouse-design.md).
