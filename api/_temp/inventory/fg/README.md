# Module: Inventory / FG (Finished Goods)

> **Status:** 🟢 **BACKEND SELESAI (BE-0…BE-5) & di `main`.** schema + service + controller/route + test (FG suite 32/32, `tsc` clean), endpoint live di `/api/app/inventory/fg`. Dokumen ini = source of truth kontrak BE↔FE; **FE belum dibuat** (mirror via `frontend-dev-flow`). Arsitektur diadaptasi dari `api_temp/.../fg` ke konvensi `api/` (handler/service **fungsi terekspor**, `validate`/`getValidated`, `logActivity`).

**Base path**: `/api/app/inventory/fg`
**Source**: `api/src/modules/application/inventory/fg/`
**Tests**: `api/src/test/inventory/fg/*.test.ts`
**Prisma model**: `FinishGood` (FG) + `FinishGoodSize`, `FinishGoodType` (lookup, inline-create)

Finished Goods = produk jadi yang siap dijual/diproduksi. Scope ini menangani **master data FG**: CRUD produk, status lifecycle, soft-delete (trash) + restore + clean permanen, pencarian/filter/sort + pagination, dan export CSV.

> **Catatan khusus (baca sebelum integrasi):**
> 1. **Soft-delete via `deleted_at`, BUKAN status.** Berbeda dari referensi `api_temp` (yang memakai `status=DELETE`). `FGStatus` hanya `{PENDING, ACTIVE, FAVOURITE}`. Trash view = `?trash=true`. Delete/restore = endpoint sendiri (lihat §4).
> 2. **`detail()` diramping** = produk + `type` + `size` saja. Relasi `recipes` & `stock` (gudang/outlet) **out of scope** sekarang (modul RM/inventory/produksi belum ada) — lihat §1 Out of scope.
> 3. **`size`** di request = angka (nilai ML, mis. `60`); di response = string terformat (`"60 ML"`). **`type`** di request = nama/slug (string); di response = nama (`string | null`).
>
> 🔁 **Picker untuk modul lain → pakai `master/fg`, BUKAN list di sini.** Form yang butuh select FG (recipes, BOM, production-order, transfer, stock-adjustment) konsumsi [`/api/app/master/fg`](../../master/fg/README.md) — payload ramping & cache stabil. Mutasi di `inventory/fg` ini **wajib** invalidate `["master.fg"]` di FE (lihat [`../../master/README.md` §3](../../master/README.md)).

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List FG (paginated) | `GET /api/app/inventory/fg` | filter `type_id`/`size_id`/`gender`/`status`, `search`, sort whitelist, `trash` toggle |
| Detail FG | `GET /api/app/inventory/fg/:id` | **ramping**: produk + type + size (no recipes/stock) |
| Tambah FG | `POST /api/app/inventory/fg` | **201**; inline-create `FinishGoodSize`/`FinishGoodType`; `code` unik |
| Update FG | `PUT /api/app/inventory/fg/:id` | partial; inline-create size/type bila berubah |
| Ubah status | `PATCH /api/app/inventory/fg/status/:id?status=` | `PENDING`/`ACTIVE`/`FAVOURITE` (bukan delete) |
| Bulk ubah status | `PUT /api/app/inventory/fg/bulk-status` | `{ ids[], status }` |
| Soft-delete | `DELETE /api/app/inventory/fg/:id` | set `deleted_at = now()` |
| Bulk soft-delete | `DELETE /api/app/inventory/fg/bulk` | `{ ids[] }` → set `deleted_at` |
| Hard-delete (permanen) | `DELETE /api/app/inventory/fg/force/:id` | hapus permanen 1 FG; **wajib sudah di trash** (`deleted_at != null`) |
| Bulk hard-delete (permanen) | `DELETE /api/app/inventory/fg/bulk/force` | `{ ids[] }` → hapus permanen; **hanya** yang di trash |
| Restore | `PATCH /api/app/inventory/fg/restore/:id` | clear `deleted_at` (keluar dari trash) |
| Clean (hapus permanen) | `DELETE /api/app/inventory/fg/clean` | hard-delete semua yang `deleted_at != null` |
| Export CSV | `GET /api/app/inventory/fg/export` | filter sama dgn list; header roundtrip-ready |
| **Sync ke Google Sheet (background)** | otomatis pada `create/update/softDelete/restore/hardDelete` | enqueue BullMQ → worker tulis sheet (kolom B..J = `FG_IMPORT_HEADERS`); bulk endpoint **tidak** trigger. Lihat sub-modul [`sheet/`](./sheet/README.md). **✅ BE.** |
| Resync 1 FG ke sheet | `POST /api/app/inventory/fg/sheet/resync/:id` | manual trigger admin; 503 bila sync nonaktif. **✅ BE.** |
| Resync semua failure sheet | `POST /api/app/inventory/fg/sheet/resync-failed` | re-enqueue semua `FGSheetSyncFailure` unresolved (cap 1000). **✅ BE.** |

### Out of scope (tidak dihandle di sini, fase berikutnya)

- **Recipes / BOM** (`Recipes`, `RawMaterial`, `SupplierMaterial`) — `detail.recipes[]` ditunda → modul `inventory/rm` + recipe.
- **Stok gudang & outlet** (`ProductInventory`, `OutletInventory`, `Warehouse`, `Outlet`) — `detail.stock` ditunda → modul stok/inventory.
- **Cascade clean lintas modul** — referensi `clean()` menghapus `ProductionOrderWaste/Output`, `Recipes`, `SafetyStock`, dst. Karena model itu belum ada, `clean()` FG sekarang **hanya** hard-delete `FinishGood` yang sudah soft-deleted. Pre-check FK ke `ProductionOrder` ditambah saat modul produksi ada.
- **Sub-modul CRUD `sizes`/`types`** & **import file (CSV/XLSX async)** — di-skip; lihat [`../README.md`](../README.md).
- **`unit_id`** (relasi `Unit`) — tidak diikutkan di kontrak FG sekarang.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌──────────── inventory/fg/fg.route.ts ────────────────────┐
│ Hono router, base /api/app/inventory/fg                   │
│ gate: authMiddleware + requireActive (warisi dari parent  │
│ inventory.route.ts → app.route("/api/app/inventory", …))  │
│ specific paths (export, bulk-*, status/:id, restore/:id,  │
│ clean) DIDAFTAR SEBELUM "/:id" (urutan Hono penting)      │
└──────────────────────┬────────────────────────────────────┘
                       ▼
┌──────────── fg.controller.ts (handler fn terekspor) ─────┐
│ getValidated<T>(c, "json"|"query"|"param")                │
│ panggil fgService.*                                       │
│ logActivity(c, "CREATE|UPDATE|DELETE|CLEAN", desc)        │
│ ApiResponse.sendSuccess(c, data, <code>, query?)          │
└──────────────────────┬────────────────────────────────────┘
                       ▼
┌──────────── fg.service.ts (fungsi terekspor) ────────────┐
│ buildFGWhere / buildFGOrderBy (helpers)                   │
│ $transaction: getOrCreateSize + getOrCreateSlug + create  │
│ Decimal → Number coercion (JSON-safe)                     │
│ P2002 → ApiError(400); soft-delete via deleted_at         │
└──────────────────────┬────────────────────────────────────┘
                       ▼  (export: ExcelJS csv.writeBuffer)
              Prisma → PostgreSQL
```

### Mermaid: Create flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as fg.route
    participant C as fg.controller
    participant S as fgService
    participant DB as Prisma/PG

    FE->>R: POST /api/app/inventory/fg + Bearer
    R->>R: authMiddleware + requireActive
    R->>R: validate("json", RequestFGSchema)
    R->>C: createHandler(c)
    C->>S: fgService.create(body)
    S->>DB: BEGIN TX
    S->>DB: getOrCreateSize(size) + getOrCreateSlug(type)
    S->>DB: product.create({ ...body, code, type_id, size_id })
    alt sukses
        DB-->>S: row
        S-->>C: ResponseFGDTO (Decimal→Number, size→"60 ML")
        C->>DB: logActivity("CREATE", "FG {code}: {name}")
        C-->>FE: 201 { status:"success", data }
    else code duplikat (P2002)
        S-->>C: throw ApiError(400, "Produk dengan kode: {code} telah tersedia")
        C-->>FE: 400 { status:"error", message }
    end
```

### Mermaid: Soft-delete → Restore → Clean

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as fg.controller
    participant S as fgService
    participant DB as Prisma/PG

    U->>C: DELETE /:id  (soft-delete)
    C->>S: softDelete(id)
    S->>DB: product.update { deleted_at: now() }
    C-->>U: 200 (masuk trash, ?trash=true)

    U->>C: PATCH /restore/:id
    C->>S: restore(id)
    S->>DB: product.update { deleted_at: null }
    C-->>U: 200 (kembali aktif)

    U->>C: DELETE /clean
    C->>S: clean()
    S->>DB: product.deleteMany { deleted_at: { not: null } }
    C-->>U: 200 { deleted: count } (permanen)
```

---

## 3. DTO / Schema (SSOT)

**Source (rencana)**: `api/src/modules/application/inventory/fg/fg.schema.ts`. Semua DTO ditarik dari Zod yang sama. **FE wajib mirror 1:1** — lihat [`./frontend-integration.md`](./frontend-integration.md).

> Enum di-import dari Prisma generated: `import { GENDER, FGStatus } from "../../../../generated/prisma/enums.js";` (Prisma v6 const-object enum; `z.enum(GENDER)` valid di Zod v4).

### 3.1 `RequestFGSchema` — POST / & (partial) PUT /:id

**Zod chain (verbatim dari `fg.schema.ts`)**:

```ts
export const RequestFGSchema = z.object({
    code: z
        .string()
        .max(100, "Kode produk tidak boleh lebih dari 100 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z
        .string()
        .min(5, "Nama produk minimal memiliki 5 karakter")
        .max(100, "Nama produk tidak boleh melebihi 100 karakter"),
    size: z.coerce.number({ error: "Ukuran tidak boleh kosong" }).min(1, "Ukuran minimal 1"),
    gender: z.enum(GENDER).default("UNISEX").optional(),
    status: z.enum(FGStatus).default("PENDING").optional(),
    z_value: z.coerce.number().default(1.65),
    lead_time: z.coerce.number().int().min(1).default(14),
    type: z.string().nullable().optional(),
    distribution_percentage: z.coerce.number().min(0).default(0).optional(),
    safety_percentage: z.coerce.number().min(0).default(0).optional(),
    description: z.string().nullable().optional(),
});
// BE: z.infer (output ter-coerce — yang diterima service, sejajar rm.schema). FE mirror pakai z.input (form).
export type RequestFGDTO = z.infer<typeof RequestFGSchema>;
```

**Field detail**:

| Field | Type | Required | Default | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `code` | `string` | ✅ | — | `max(100)`, regex `^\S+$` | unik (`@unique`); tanpa spasi → pakai `_` |
| `name` | `string` | ✅ | — | `min(5)`, `max(100)` | — |
| `size` | `number` | ✅ | — | coerce, `min(1)` | nilai ML; service `getOrCreateSize` → `size_id` |
| `gender` | `enum GENDER` | ❌ | `UNISEX` | `WOMEN`/`MEN`/`UNISEX` | — |
| `status` | `enum FGStatus` | ❌ | `PENDING` | `PENDING`/`ACTIVE`/`FAVOURITE` | **tanpa** DELETE/BLOCK |
| `z_value` | `number` | ❌ | `1.65` | — | Decimal(5,2) di DB |
| `lead_time` | `number` | ❌ | `14` | int, `min(1)` | hari |
| `type` | `string \| null` | ❌ | — | — | nama/slug; service `getOrCreateSlug` → `type_id` |
| `distribution_percentage` | `number` | ❌ | `0` | coerce, `min(0)` | Decimal(5,2) |
| `safety_percentage` | `number` | ❌ | `0` | coerce, `min(0)` | Decimal(5,2) |
| `description` | `string \| null` | ❌ | — | — | Text |

> **PUT /:id** memakai `RequestFGSchema.partial()` → semua field optional; absent = tidak diubah (CONVENTIONS §6). Service mempertahankan `code`/`type_id`/`size_id` lama bila tak dikirim.

### 3.2 `ResponseFGSchema` / `ResponseFGDTO`

```ts
export const ResponseFGSchema = RequestFGSchema.extend({
    id: z.number(),
    gender: z.enum(GENDER).default("UNISEX"),
    size: z.string(), // override: response = "60 ML" (string), beda dari request (number)
    type: z.string().nullable().optional(), // response = nama type
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;
```

**Transformasi service** (post-processing — FE harus tahu):

| Field response | Sumber Prisma | Transformasi service |
| :--- | :--- | :--- |
| `z_value` | `FinishGood.z_value` (Decimal) | `Number(...)` JSON-safe |
| `distribution_percentage` | `FinishGood.distribution_percentage` (Decimal) | `Number(...)` |
| `safety_percentage` | `FinishGood.safety_percentage` (Decimal) | `Number(...)` |
| `size` | `FinishGood.size.size` (Int) | `formatSize()` → `"60 ML"` (`""` bila null) |
| `type` | `FinishGood.type.name` | `?? null` |

### 3.3 `ResponseFGDetailSchema` — GET /:id (RAMPING)

Sekarang detail = bentuk yang sama dengan list item (produk + type + size). Relasi `recipes`/`stock` **ditunda**.

```ts
// Fase sekarang: detail == list item.
export const ResponseFGDetailSchema = ResponseFGSchema;
export type ResponseFGDetailDTO = z.infer<typeof ResponseFGDetailSchema>;

// FASE BERIKUTNYA (saat modul RM/inventory ada), detail di-extend:
//   recipes: z.array(FGRecipeItemSchema),
//   stock: FGStockSchema  ({ latest_period, warehouse_stocks[], outlet_stocks[] })
// Schema referensi lengkap ada di api_temp/.../fg.schema.ts — jangan diimplement dulu.
```

### 3.4 `QueryFGSchema` — GET / & GET /export

```ts
export const QueryFGSchema = z.object({
    type_id: z.coerce.number().int().positive().optional(),
    size_id: z.coerce.number().int().positive().optional(),
    gender: z.enum(GENDER).optional(),
    status: z.enum(FGStatus).optional(),
    trash: z.coerce.boolean().default(false).optional(),

    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),

    search: z.string().optional(),
    sortBy: z
        .enum(["code", "name", "gender", "type", "size", "updated_at", "created_at"])
        .default("updated_at")
        .optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;
```

| Param | Type | Default | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `type_id` | `number` | — | `>0` | filter eksak FK |
| `size_id` | `number` | — | `>0` | filter eksak FK |
| `gender` | `enum GENDER` | — | — | — |
| `status` | `enum FGStatus` | — | — | lifecycle, **bukan** trash |
| `trash` | `boolean` | `false` | — | `true` → `deleted_at != null`; default `false` → `deleted_at: null` |
| `page` | `number` | `1` | `>0` | — |
| `take` | `number` | `25` | `1..100` | diturunkan dari max 500 (referensi) ke **100** (CONVENTIONS §5) |
| `search` | `string` | — | — | ILIKE `name`, `code`, `type.name` |
| `sortBy` | `enum` | `updated_at` | whitelist | map di service (`type`→`type.name`, `size`→`size.size`) |
| `sortOrder` | `enum` | `desc` | `asc`/`desc` | — |
| `visibleColumns` | `string` | — | CSV string | hanya untuk export — pilih kolom (`id1,id2,…`) |

> **Adaptasi penting:** referensi `buildProductWhere` default `status: { not: DELETE }`. Karena `FGStatus` tak punya `DELETE`, list default disaring `deleted_at: null` (+ `trash=true` membalik ke `{ not: null }`). Filter `status` jadi independen.

### 3.5 `BulkStatusFGSchema` / `BulkIdsFGSchema` / param

```ts
export const BulkStatusFGSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 produk harus dipilih"),
    status: z.enum(FGStatus),
});
export type BulkStatusFGDTO = z.infer<typeof BulkStatusFGSchema>;

// bulk soft-delete (tanpa status)
export const BulkIdsFGSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 produk harus dipilih"),
});
export type BulkIdsFGDTO = z.infer<typeof BulkIdsFGSchema>;

// query ?status= untuk PATCH /status/:id
export const StatusParamFGSchema = z.object({ status: z.enum(FGStatus) });

// path :id (validate("param"))
export const RequestFGParamSchema = z.object({ id: z.coerce.number().int().positive() });
export type RequestFGParamDTO = z.infer<typeof RequestFGParamSchema>;
```

### 3.6 Enum referensi (Prisma)

```prisma
enum GENDER {
  WOMEN
  MEN
  UNISEX
}

enum FGStatus {
  PENDING
  ACTIVE
  FAVOURITE
}
```

Lokasi: `api/prisma/schema.prisma`. FE re-derive dari `@/shared/types` — **jangan duplikasi literal**.

---

## 4. Routing

Semua endpoint protected (Bearer) + account `ACTIVE` (gate diwarisi dari `inventory.route.ts`). Envelope & error → [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) / [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md).

> **Status code (match controller):** create = **201**; sisanya **200**. Tidak ada 202 (tak ada async/BullMQ di scope FG sekarang — import di-skip).

| # | Method | Path | Body / Query | Body type | Resp (status) | Error utama |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/inventory/fg` | `QueryFGDTO` | — | `{ data: ResponseFGDTO[], len }` (**200**) | 400 |
| 2 | POST | `/inventory/fg` | `RequestFGDTO` | JSON | `ResponseFGDTO` (**201**) | 400 dup code |
| 3 | GET | `/inventory/fg/export` | `QueryFGDTO` | — | `text/csv` blob (**200**) | 400 too many rows |
| 4 | PUT | `/inventory/fg/bulk-status` | `BulkStatusFGDTO` | JSON | `{ affected }` (**200**) | 400 / 404 |
| 5 | DELETE | `/inventory/fg/bulk` | `BulkIdsFGDTO` | JSON | `{ affected }` (**200**) | 400 / 404 |
| 6 | PATCH | `/inventory/fg/status/:id` | `?status=<FGStatus>` | — | `{}` (**200**) | 400 status invalid / 404 |
| 7 | PATCH | `/inventory/fg/restore/:id` | — | — | `{}` (**200**) | 404 |
| 8 | DELETE | `/inventory/fg/force/:id` | — | — | `{}` (**200**) | 400 (belum di trash) / 404 |
| 9 | DELETE | `/inventory/fg/bulk/force` | `BulkIdsFGDTO` | JSON | `{ deleted }` (**200**) | 400 / 404 (tak ada di trash) |
| 10 | DELETE | `/inventory/fg/clean` | — | — | `{ deleted }` (**200**) | 400 kosong |
| 11 | PUT | `/inventory/fg/:id` | `Partial<RequestFGDTO>` | JSON | `ResponseFGDTO` (**200**) | 400 / 404 |
| 12 | GET | `/inventory/fg/:id` | — | — | `ResponseFGDetailDTO` (**200**) | 404 |
| 13 | DELETE | `/inventory/fg/:id` | — | — | `{}` (**200**) | 404 |

> **Urutan registrasi Hono (wajib):** path spesifik (`/export`, `/bulk-status`, `/bulk`, `/status/:id`, `/restore/:id`, `/clean`) **didaftar sebelum** `/:id` agar tidak ter-_match_ ke handler `:id`. Mirror referensi `fg.routes.ts`.

**Header klien:** `Authorization: Bearer <accessToken>` (wajib semua); `Content-Type: application/json` (endpoint berbody JSON).

---

## 5. Database / Index

Model `FinishGood` (FG) + lookup `FinishGoodSize`, `FinishGoodType` di `api/prisma/schema.prisma` (sudah migrate `inventory_fg_init`):

```prisma
model FinishGood {
  id                      Int       @id @default(autoincrement())
  code                    String    @unique @db.VarChar(100)
  name                    String    @db.VarChar(100)
  gender                  GENDER    @default(UNISEX)
  status                  FGStatus  @default(PENDING)
  type_id                 Int?
  size_id                 Int?
  z_value                 Decimal   @default(1.65) @db.Decimal(5, 2)
  lead_time               Int       @default(14)
  distribution_percentage Decimal?  @default(0) @db.Decimal(5, 2)
  safety_percentage       Decimal?  @default(0) @db.Decimal(5, 2)
  description             String?
  created_at              DateTime  @default(now())
  updated_at              DateTime  @updatedAt
  deleted_at              DateTime?

  type FinishGoodType? @relation(fields: [type_id], references: [id])
  size FinishGoodSize? @relation(fields: [size_id], references: [id])

  @@index([type_id])
  @@index([size_id])
  @@index([status])
  @@index([updated_at])
  @@index([gender, status])
  @@index([deleted_at])
  @@map("finish_goods")
}

model FinishGoodSize {
  id          Int          @id @default(autoincrement())
  size        Int          @unique
  finishGoods FinishGood[]

  @@map("finish_good_sizes")
}

model FinishGoodType {
  id          Int          @id @default(autoincrement())
  slug        String       @unique @db.VarChar(100)
  name        String       @db.VarChar(100)
  finishGoods FinishGood[]

  @@index([name])
  @@map("finish_good_types")
}
```

**Adaptasi vs referensi `api_temp`:**
- `lead_time` default `14` (selaras default Zod) — referensi DB pakai `30` tapi Zod `14`; di sini **disamakan ke 14**.
- Tambah `@@index([deleted_at])` (CONVENTIONS §3 — query trash & default exclude).
- **Dibuang dari FinishGood (out of scope):** `unit_id`/`unit` + semua relasi ke modul belum-ada (`forecasts`, `*_inventories`, `issuances`, `recipes`, `safety_stock`, `stock_transfer_items`, `goods_receipt_items`, `returns`, `production_*`). Disambung saat modul terkait dibangun.

**Pemetaan query → index:**

| Query (service) | `where`/`orderBy` | Index |
| :--- | :--- | :--- |
| list default | `deleted_at: null` | `@@index([deleted_at])` ✅ |
| filter `type_id` / `size_id` | FK | `@@index([type_id])` / `@@index([size_id])` ✅ |
| filter `gender`+`status` | — | `@@index([gender, status])` ✅ |
| sort `updated_at` (default) | — | `@@index([updated_at])` ✅ |
| `code` unik (create/update) | `code` | `@unique` ✅ |
| search `name`/`code`/`type.name` | ILIKE | ⚠️ belum ada GIN trigram — tambah saat volume besar (skill `backend-database`) |

**Util baru yang dibutuhkan** (belum ada di `api/src/lib/`): `GetPagination(page, take)`, `getOrCreateSize(tx, sizeMl)`, `getOrCreateSlug(tx.finishGoodType, name)`. Disalin/diadaptasi dari `api_temp/src/lib/utils/`.

---

## 6. Error catalog

Semua `ApiError(...)` verbatim dari `fg.service.ts` (kecuali baris bertanda controller = BE-4):

| HTTP | Class | Message | Trigger |
| :--- | :--- | :--- | :--- |
| 400 | `ValidationError` | `"Validation failed"` + `details.issues[]` | Body/query gagal Zod (middleware) |
| 400 | `ApiError(400)` | `"Kode Finish Goods telah digunakan"` | create/update P2002 (code duplikat) — `rethrowPrismaError` |
| 400 | `ApiError(400)` | `"Finish Goods di trash, pulihkan dulu sebelum ubah status"` | `status()` saat item `deleted_at != null` |
| 400 | `ApiError(400)` | `"Finish Goods sudah berada pada status deleted"` | `softDelete()` item yang sudah ter-trash |
| 400 | `ApiError(400)` | `"Finish Goods tidak berada pada status deleted"` | `restore()` item yang tidak ter-trash |
| 400 | `ApiError(400)` | `"Tidak ada Finish Goods yang dipilih"` | `bulkStatus`/`bulkDelete` `ids` kosong |
| 400 | `ApiError(400)` | `` `Data terlalu besar (${len} baris). Gunakan filter…${EXPORT_MAX_ROWS} baris.` `` | `exportCsv` > `EXPORT_MAX_ROWS` (50.000) |
| 400 | `ApiError(400)` | `"Tidak ada Finish Goods yang akan dihapus"` | `clean()` saat tak ada soft-deleted |
| 400 | `ApiError(400)` | `"Status tidak valid"` | *(controller, BE-4)* `?status=` gagal `StatusParamFGSchema` |
| 401 | `UnauthorizedError` | `"Bearer token required"` / `"Invalid or expired access token"` | authMiddleware |
| 403 | `ForbiddenError` | `"Account is not active"` | account bukan `ACTIVE` |
| 404 | `ApiError(404)` | `"Finish Goods tidak ditemukan"` | `update`/`detail`/`status`/`softDelete`/`restore` id tak ada |
| 404 | `ApiError(404)` | `"Tidak ada Finish Goods yang cocok dengan id terpilih"` | `bulkStatus`/`bulkDelete` count 0 |

---

## 7. Testing ✅

**Lokasi:** `api/src/test/inventory/fg/{fg.service,fg.route}.test.ts` (32/32 hijau). Pakai `bun test` (bukan vitest/jest), mock global di `src/test/setup.ts`. Lihat skill `backend-testing`.

**Cakupan minimum:**
- `create`: happy (201) + inline-create size/type; duplikat code → 400.
- `update`: partial (absent skip); pertahankan code/type/size lama; duplikat → 400; id tak ada → 404.
- `status`/`bulkStatus`: ubah `FGStatus`; status invalid → 400; id tak ada → 404; bulk count 0 → 404.
- `softDelete`/`restore`: `deleted_at` di-set/clear; list default exclude, `trash=true` include.
- `clean`: hapus permanen hanya yang soft-deleted; kosong → 400.
- `list`: pagination, filter, sort whitelist, `Decimal→Number`, `size`→`"60 ML"`.
- `detail`: ramping (produk+type+size); id tak ada → 404.
- `export`: CSV buffer, header roundtrip, `visibleColumns`, > `EXPORT_MAX_ROWS` → 400.
- Auth gate: tanpa Bearer → 401; non-ACTIVE → 403.

**Contract test (gate §C [`./frontend-integration.md`](./frontend-integration.md)):** response asli lolos `ResponseFGSchema.safeParse()`.

```bash
cd api && bun test src/test/inventory/fg
```

---

## 8. Konfigurasi baru (deps)

- `bun add exceljs` — generate CSV via `workbook.csv.writeBuffer()` (lihat skill `backend-export-csv`).
- Tidak ada env baru untuk FG.

---

## 9. Activity log

Tiap mutasi sukses → `logActivity(c, <LogActivities>, <desc>)` (email pelaku dari token):

| Operasi | `activity` | `description` |
| :--- | :--- | :--- |
| create | `CREATE` | `` `FG ${code}: ${name}` `` |
| update | `UPDATE` | `` `FG ${code}: ${name}` `` |
| status | `UPDATE` | `` `Status FG ${id}` `` |
| bulkStatus | `UPDATE` | `` `Bulk Status FG (${ids.length} items)` `` |
| softDelete | `DELETE` | `` `Soft-delete FG #${id}` `` |
| bulkDelete | `DELETE` | `` `Bulk delete FG (${ids.length} items)` `` |
| forceDelete | `DELETE` | `` `Hard-delete FG #${id}` `` |
| bulkForceDelete | `DELETE` | `` `Bulk hard-delete FG (${ids.length} items)` `` |
| restore | `UPDATE` | `` `Restore FG #${id}` `` |
| clean | `CLEAN` | `"FG"` |

`LogActivities` (sudah ada): `CREATE` \| `UPDATE` \| `DELETE` \| `CLEAN`. Tabel `logging_activities` (model `LoggingActivity`).

---

## 10. TODO — layer lengkap

Checklist implementasi layer-by-layer (DB → schema → service → controller/route → test) ada di file terpisah: **[`./TODO.md`](./TODO.md)**.

---

## 11. Referensi silang

- **Frontend integration (kontrak BE→FE):** [`./frontend-integration.md`](./frontend-integration.md)
- **Sub-modul:** [`./import/`](./import/README.md) (CSV/XLSX import async) · [`./sheet/`](./sheet/README.md) (sync ke Google Sheet — ✅ BE) · [`./size/`](./size/README.md) · [`./type/`](./type/README.md) · [`./issuance/`](./issuance/README.md) (transaksi pengeluaran stok FG bulanan per channel — ✅ BE)
- **Module index:** [`../README.md`](../README.md) (inventory = grouping routing, tanpa FE doc level-modul)
- **Konvensi global:** [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md) · [`../../../AUTH.md`](../../../AUTH.md) · [`../../../DATABASE.md`](../../../DATABASE.md)
- **Skill:** `backend-dev-flow` (+ `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-export-csv`), `frontend-dev-flow`, `module-documentation`.
- **Arsitektur referensi (porting):** `api_temp/src/module/application/inventory/fg/`.
