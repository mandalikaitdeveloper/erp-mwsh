# Module: Warehouse

> **Status:** 🟢 **BACKEND v2 SELESAI.** schema + service + controller/route + test live di `/api/app/warehouse` dengan supply-route guard pada `softDelete`/`bulkDelete`. Dokumen ini = source of truth kontrak BE↔FE; **FE belum dibuat** (mirror via `frontend-dev-flow`).

**Base path**: `/api/app/warehouse` (modul application top-level, **sibling** dari `inventory` & `me` — dipindah keluar dari `inventory/` agar warehouse berdiri sendiri sebagai master gudang yang dipakai lintas-modul: FG/RM stock, transfer, produksi, outlet).
**Source**: `api/src/modules/application/warehouse/` — file flat (`warehouse.{schema,service,controller,route}.ts`), tidak ada sub-modul.
**Mount**: `appRoutes.route("/warehouse", warehouseRoute)` di `api/src/modules/application/app.routes.ts` (sebelum `/inventory`). Gate `authMiddleware + requireActive` diwarisi dari `app.routes.ts`.
**Tests**: `api/src/test/warehouse/warehouse.service.test.ts` (top-level, **bukan** di bawah `inventory/`).
**Prisma model**: `StockLocation` (parent, `kind=WAREHOUSE`) + `Warehouse` (child 1:1, atribut `warehouse_type`) + enum `WarehouseType { FINISH_GOODS, RAW_MATERIAL }`.

Warehouse = master data gudang fisik (gudang FG / gudang RM). Scope ini menangani **CRUD master gudang** saja: list/detail/create/update, soft-delete (trash) + restore + clean permanen, bulk soft-delete & bulk force-delete, pencarian/filter/sort + pagination. **Tidak ada stok** di sini — relasi balik (`fg_inventories`, `rm_inventories`, dst.) ditunda sampai modul stock dibangun.

> **Catatan khusus (baca sebelum integrasi):**
> 1. **Parent-child schema**: identity (id/code/name/timestamps/deleted_at) di `StockLocation`; atribut `warehouse_type` di child `Warehouse`. Semua mutasi (create/update/delete) atomic via `$transaction` di service. Kontrak DTO **stabil** (4 field kontrak + 3 timestamp) — FE tidak perlu tahu struktur internal.
> 2. **Soft-delete via `StockLocation.deleted_at`** (selaras RM/FG). Trash view = `?trash=true`. Delete/restore = endpoint sendiri.
> 3. **`code`** = business key unik global (`@unique` di `StockLocation`, `VarChar(50)`), no-spasi → pakai `_`. **Catatan**: code unik **lintas warehouse + outlet** (namespace tunggal); konvensi prefix `WH_*` untuk warehouse, `OUT_*` untuk outlet — tidak strict di DB, validasi format di Zod.
> 4. **`type`** = enum `WarehouseType` di child `Warehouse.warehouse_type`. Default create = `FINISH_GOODS`. Filter list via `?type=`.
> 5. **Tidak ada `status` lifecycle** (PENDING/ACTIVE/…). Warehouse hanya punya 2 state: aktif (`deleted_at = null`) atau di-trash.
>
> 🔁 **Picker untuk modul lain → pakai `master/warehouse`, BUKAN list di sini.** Form yang butuh select Warehouse (transfer, stock-adjustment, production-order, FG/RM inventory) konsumsi [`/api/app/master/warehouse`](../master/warehouse/README.md) — payload ramping (id/code/name/type) + filter `type` (FG/RM). Mutasi di sini **wajib** invalidate `["master.warehouse"]` di FE (lihat [`../master/README.md` §3](../master/README.md)).

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List warehouse (paginated) | `GET /api/app/warehouse` | filter `type`, `search`, sort whitelist, `trash` toggle |
| Detail warehouse | `GET /api/app/warehouse/:id` | row mentah → DTO |
| Tambah warehouse | `POST /api/app/warehouse` | **201**; `code` unik (P2002 → 400) |
| Update warehouse | `PUT /api/app/warehouse/:id` | partial (`RequestWarehouseSchema.partial()`); absent = skip |
| Soft-delete | `DELETE /api/app/warehouse/:id` | set `deleted_at = now()`. **v2 guard**: tertolak 400 kalau jadi supply outlet aktif (cek `OutletWarehouse`). |
| Bulk soft-delete | `DELETE /api/app/warehouse/bulk` | `{ ids[] }` → `deleted_at`. **v2 guard**: per-id check, pesan menyebut outlet code yg conflict. |
| Restore | `PATCH /api/app/warehouse/restore/:id` | clear `deleted_at` |
| Force delete | `DELETE /api/app/warehouse/force/:id` | **harus di trash dulu**; hard-delete |
| Bulk force delete | `DELETE /api/app/warehouse/bulk/force` | `{ ids[] }` hanya yang `deleted_at != null` |
| Clean (kuras trash) | `DELETE /api/app/warehouse/clean` | hard-delete semua `deleted_at != null` |

### Out of scope (fase berikutnya)

- **Stok per gudang** (`FGInventory`, `RMInventory`, `OutletInventory`, dll.) — relasi balik ditunda; akan diset saat modul stock dibangun.
- **Cascade FK pre-check** sebelum hard-delete (cek apakah ada inventory rows). Sekarang `hardDelete` cuma hapus row Warehouse; tambah pre-check saat relasi inventory hidup.
- **Import file (CSV/XLSX)** — tidak dirancang; warehouse jumlahnya kecil, CRUD manual cukup.
- **Sub-modul lookup** (zone/area/rack) — out of scope.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌──────────── warehouse/warehouse.route.ts ────────────────┐
│ Hono router, base /api/app/warehouse                      │
│ gate: authMiddleware + requireActive (warisi dari         │
│ app.routes.ts → appRoutes.route("/warehouse", …))         │
│ specific paths (/bulk, /bulk/force, /restore/:id,         │
│ /force/:id, /clean) DIDAFTAR SEBELUM "/:id"               │
└──────────────────────┬────────────────────────────────────┘
                       ▼
┌──────────── warehouse.controller.ts (handler fn) ────────┐
│ getValidated<T>(c, "json"|"query"|"param")                │
│ panggil warehouseService.*                                │
│ logActivity(c, "CREATE|UPDATE|DELETE|CLEAN", desc)        │
│ ApiResponse.sendSuccess(c, data, <code>, query?)          │
└──────────────────────┬────────────────────────────────────┘
                       ▼
┌──────────── warehouse.service.ts (fungsi terekspor) ─────┐
│ create / update / detail / list                           │
│ softDelete / restore / hardDelete                         │
│ bulkDelete / bulkHardDelete / clean ($transaction)        │
│ P2002 → ApiError(400) via rethrowPrismaError              │
│ soft-delete via deleted_at; restore via clear deleted_at  │
└──────────────────────┬────────────────────────────────────┘
                       ▼
              Prisma → PostgreSQL (model Warehouse)
```

### Mermaid: Create flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as warehouse.route
    participant C as warehouse.controller
    participant S as warehouseService
    participant DB as Prisma/PG

    FE->>R: POST /api/app/warehouse + Bearer
    R->>R: authMiddleware + requireActive
    R->>R: validate("json", RequestWarehouseSchema)
    R->>C: createHandler(c)
    C->>S: warehouseService.create(body)
    S->>DB: prisma.warehouse.create({ data })
    alt sukses
        DB-->>S: row
        S-->>C: ResponseWarehouseDTO
        C->>DB: logActivity("CREATE", "Warehouse: {code}")
        C-->>FE: 201 { status:"success", data }
    else code duplikat (P2002)
        S-->>C: throw ApiError(400, "Kode gudang sudah digunakan")
        C-->>FE: 400 { status:"error", message }
    end
```

### Mermaid: Soft-delete → Restore → Force / Clean

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as warehouse.controller
    participant S as warehouseService
    participant DB as Prisma/PG

    U->>C: DELETE /:id  (soft-delete)
    C->>S: softDelete(id)
    S->>DB: warehouse.update { deleted_at: now() }
    C-->>U: 200 (masuk trash)

    U->>C: PATCH /restore/:id
    C->>S: restore(id)
    S->>DB: warehouse.update { deleted_at: null }
    C-->>U: 200 (kembali aktif)

    U->>C: DELETE /force/:id
    C->>S: hardDelete(id)
    Note over S,DB: hanya yang sudah trashed (deleted_at != null)
    S->>DB: warehouse.delete
    C-->>U: 200 (permanen)

    U->>C: DELETE /clean
    C->>S: clean()
    S->>DB: $transaction: deleteMany { deleted_at: { not: null } }
    C-->>U: 200 { deleted: count }
```

---

## 3. DTO / Schema (SSOT)

**Source**: `api/src/modules/application/warehouse/warehouse.schema.ts`. Semua DTO ditarik dari Zod yang sama. **FE wajib mirror 1:1** — lihat [`./frontend-integration.md`](./frontend-integration.md).

> Enum di-import dari Prisma generated: `import { WarehouseType } from "../../../generated/prisma/enums.js";`.

### 3.1 `RequestWarehouseSchema` — POST / & (partial) PUT /:id

```ts
export const RequestWarehouseSchema = z.object({
    code: z
        .string({ error: "Kode gudang tidak boleh kosong" })
        .max(50, "Kode gudang maksimal 50 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z
        .string({ error: "Nama gudang tidak boleh kosong" })
        .min(2, "Nama gudang minimal 2 karakter")
        .max(100, "Nama gudang maksimal 100 karakter"),
    type: z.enum(WarehouseType).default("FINISH_GOODS"),
});
export type RequestWarehouseDTO = z.infer<typeof RequestWarehouseSchema>;
```

| Field | Type | Required | Default | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `code` | `string` | ✅ | — | `max(50)`, regex `^\S+$` | unik (`@unique`); tanpa spasi |
| `name` | `string` | ✅ | — | `min(2)`, `max(100)` | — |
| `type` | `enum WarehouseType` | ❌ | `FINISH_GOODS` | `FINISH_GOODS`/`RAW_MATERIAL` | — |

> **PUT /:id** memakai `RequestWarehouseSchema.partial()` → semua field optional; absent = tidak diubah.

### 3.2 `ResponseWarehouseSchema`

```ts
export const ResponseWarehouseSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
    type: z.enum(WarehouseType),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;
```

### 3.3 `QueryWarehouseSchema` — GET /

```ts
export const WAREHOUSE_SORT_KEYS = ["code", "name", "type", "created_at", "updated_at"] as const;

export const QueryWarehouseSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    type: z.enum(WarehouseType).optional(),
    trash: z
        .preprocess((v) => (typeof v === "string" ? v === "true" : v), z.boolean())
        .default(false)
        .optional(),
    sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryWarehouseDTO = z.infer<typeof QueryWarehouseSchema>;
```

| Param | Type | Default | Catatan |
| :--- | :--- | :--- | :--- |
| `page` | `number` | `1` | — |
| `take` | `number` | `25` | max `500` (kasus ekstrem; FE biasanya 25/50/100) |
| `search` | `string` | — | ILIKE `name`, `code` (case-insensitive) |
| `type` | `enum WarehouseType` | — | filter eksak |
| `trash` | `boolean` | `false` | `true` → `deleted_at != null` |
| `sortBy` | `enum` | `updated_at` | whitelist: `code`,`name`,`type`,`created_at`,`updated_at` |
| `sortOrder` | `enum` | `desc` | `asc`/`desc` |

### 3.4 `BulkIdsWarehouseSchema` & param

```ts
export const BulkIdsWarehouseSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 gudang harus dipilih"),
});
export type BulkIdsWarehouseDTO = z.infer<typeof BulkIdsWarehouseSchema>;

export const RequestWarehouseParamSchema = z.object({
    id: z.coerce.number().int().positive("ID gudang tidak valid"),
});
export type RequestWarehouseParamDTO = z.infer<typeof RequestWarehouseParamSchema>;
```

### 3.5 Enum referensi (Prisma)

```prisma
enum WarehouseType {
  FINISH_GOODS
  RAW_MATERIAL
}
```

Lokasi: `api/prisma/schema.prisma`. FE re-derive dari `@/shared/types` — **jangan duplikasi literal**.

---

## 4. Routing

Semua endpoint protected (Bearer) + account `ACTIVE` (gate diwarisi dari `app.routes.ts`). Envelope & error → [`../../CONVENTIONS.md`](../../CONVENTIONS.md) / [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md).

> **Status code (match controller):** create = **201**; sisanya **200**.

| # | Method | Path | Body / Query | Resp (status) | Error utama |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/warehouse` | `QueryWarehouseDTO` | `{ data: ResponseWarehouseDTO[], len }` (**200**) | 400 |
| 2 | POST | `/warehouse` | `RequestWarehouseDTO` (JSON) | `ResponseWarehouseDTO` (**201**) | 400 dup code |
| 3 | DELETE | `/warehouse/bulk` | `BulkIdsWarehouseDTO` (JSON) | `{ affected }` (**200**) | 400 / 404 |
| 4 | DELETE | `/warehouse/bulk/force` | `BulkIdsWarehouseDTO` (JSON) | `{ deleted }` (**200**) | 400 / 404 |
| 5 | PATCH | `/warehouse/restore/:id` | — | `{}` (**200**) | 400 / 404 |
| 6 | DELETE | `/warehouse/force/:id` | — | `{}` (**200**) | 400 (belum di-trash) / 404 |
| 7 | DELETE | `/warehouse/clean` | — | `{ deleted }` (**200**) | 400 kosong |
| 8 | GET | `/warehouse/:id` | — | `ResponseWarehouseDTO` (**200**) | 404 |
| 9 | PUT | `/warehouse/:id` | `Partial<RequestWarehouseDTO>` (JSON) | `ResponseWarehouseDTO` (**200**) | 400 / 404 |
| 10 | DELETE | `/warehouse/:id` | — | `{}` (**200**) | 400 (sudah ter-trash) / 404 |

> **Urutan registrasi Hono (wajib):** path spesifik (`/bulk`, `/bulk/force`, `/restore/:id`, `/force/:id`, `/clean`) **didaftar sebelum** `/:id`.

**Header klien:** `Authorization: Bearer <accessToken>` (wajib); `Content-Type: application/json` untuk endpoint berbody.

---

## 5. Database / Index

Model `Warehouse` di `api/prisma/schema.prisma`:

```prisma
enum WarehouseType {
  FINISH_GOODS
  RAW_MATERIAL
}

model Warehouse {
  id         Int           @id @default(autoincrement())
  code       String        @unique @db.VarChar(50)
  name       String        @db.VarChar(100)
  type       WarehouseType @default(FINISH_GOODS)
  created_at DateTime      @default(now())
  updated_at DateTime      @updatedAt
  deleted_at DateTime?

  // Relasi balik (fg_inventories, rm_inventories) BELUM didefinisikan —
  // disambung saat modul stock dibangun (pola sama dgn model RawMaterial).

  @@index([type])
  @@index([deleted_at])
  @@index([updated_at])
  @@map("warehouses")
}
```

**Pemetaan query → index:**

| Query (service) | `where`/`orderBy` | Index |
| :--- | :--- | :--- |
| list default | `deleted_at: null` | `@@index([deleted_at])` ✅ |
| trash view | `deleted_at: { not: null }` | `@@index([deleted_at])` ✅ |
| filter `type` | `type` | `@@index([type])` ✅ |
| sort `updated_at` (default) | — | `@@index([updated_at])` ✅ |
| `code` unik (create/update) | `code` | `@unique` ✅ |
| search `name`/`code` | ILIKE | ⚠️ belum ada GIN trigram — tambah jika volume warehouse > ~10k (tidak realistis untuk master) |

---

## 6. Error catalog

Semua `ApiError(...)` verbatim dari `warehouse.service.ts`:

| HTTP | Class | Message | Trigger |
| :--- | :--- | :--- | :--- |
| 400 | `ValidationError` | `"Validation failed"` + `details.issues[]` | Body/query gagal Zod (middleware) |
| 400 | `ApiError(400)` | `"Kode gudang sudah digunakan"` | create/update P2002 (`rethrowPrismaError`) |
| 400 | `ApiError(400)` | `"Gudang sudah berada pada status deleted"` | `softDelete()` item yang sudah ter-trash |
| 400 | `ApiError(400)` | `"Gudang tidak di trash"` | `restore()` item yang tidak ter-trash |
| 400 | `ApiError(400)` | `"Pindahkan ke trash dulu sebelum hapus permanen"` | `hardDelete()` saat `deleted_at = null` |
| 400 | `ApiError(400)` | `"Tidak ada gudang yang dipilih"` | `bulkDelete`/`bulkHardDelete` `ids` kosong |
| 400 | `ApiError(400)` | `"Tidak ada gudang yang akan dihapus"` | `clean()` saat tak ada soft-deleted |
| 400 | `ApiError(400)` | `"Warehouse masih dipakai N outlet sebagai supply (<codes>). Detach dulu via edit outlet."` | **v2** guard: `softDelete()`/`bulkDelete()` saat warehouse jadi supply outlet aktif (`OutletWarehouse` count > 0). |
| 401 | `UnauthorizedError` | `"Bearer token required"` / `"Invalid or expired access token"` | authMiddleware |
| 403 | `ForbiddenError` | `"Account is not active"` | account bukan `ACTIVE` |
| 404 | `ApiError(404)` | `"Gudang tidak ditemukan"` | `detail`/`update`/`softDelete`/`restore`/`hardDelete` id tak ada |
| 404 | `ApiError(404)` | `"Tidak ada gudang yang cocok dengan id terpilih"` | `bulkDelete` count 0 |
| 404 | `ApiError(404)` | `"Tidak ada gudang di trash yang cocok dengan id terpilih"` | `bulkHardDelete` count 0 |

---

## 7. Testing ✅

**Lokasi:** `api/src/test/warehouse/warehouse.service.test.ts` — **sibling test/inventory/**, bukan di bawahnya (mirror struktur modul). Pakai `bun test` (bukan vitest/jest), mock global di `src/test/setup.ts`. Lihat skill `backend-testing`.

**Cakupan minimum** (sudah ter-cover di file test):
- `create`: happy path; duplikat code → `ApiError`.
- `detail` unknown id → 404; `update` mengubah nama.
- `list`: filter `type`, `search`, default exclude trashed, `trash=true` include.
- `softDelete` → tidak boleh dobel; `restore` mengembalikan; `hardDelete` hanya dari trash.
- `bulkDelete` + `clean` mengosongkan trash; `bulkHardDelete` hanya dari trash.

```bash
cd api && bun test src/test/warehouse
```

---

## 8. Activity log

Tiap mutasi sukses → `logActivity(c, <LogActivities>, <desc>)`:

| Operasi | `activity` | `description` |
| :--- | :--- | :--- |
| create | `CREATE` | `` `Warehouse: ${code}` `` |
| update | `UPDATE` | `` `Warehouse #${id}: ${code}` `` |
| softDelete | `DELETE` | `` `Soft-delete Warehouse #${id}` `` |
| restore | `UPDATE` | `` `Restore Warehouse #${id}` `` |
| forceDelete | `DELETE` | `` `Hard-delete Warehouse #${id}` `` |
| bulkDelete | `DELETE` | `` `Bulk delete Warehouse (${n} items)` `` |
| bulkForceDelete | `DELETE` | `` `Bulk hard-delete Warehouse (${n} items)` `` |
| clean | `CLEAN` | `"Warehouse"` |

---

## 9. Referensi silang

- **Frontend integration (kontrak BE→FE):** [`./frontend-integration.md`](./frontend-integration.md)
- **Konvensi global:** [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md) · [`../../DATABASE.md`](../../DATABASE.md)
- **Postman:** [`../../postman/erp-mandalika.postman_collection.json`](../../postman/erp-mandalika.postman_collection.json) → folder **Warehouse**.
- **Skill:** `backend-dev-flow` (+ `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`), `frontend-dev-flow`, `module-documentation`.
