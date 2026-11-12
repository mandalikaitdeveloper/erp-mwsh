# Inventory: Finish Goods (FG)

## 0. Meta

| | |
|---|---|
| **Base path** | `/api/app/inventory/fg` |
| **Source** | `src/modules/application/inventory/fg/` |
| **Tests** | `src/test/inventory/fg/` |
| **Prisma models** | `FinishGood`, `FinishGoodForecastParam`, `FinishGoodSize`, `FinishGoodCategory`, `Unit` |
| **Spec** | `docs/superpowers/specs/2026-06-25-inventory-fg-design.md` |
| **Plan** | `docs/superpowers/plans/2026-06-25-inventory-fg.md` |

Modul inti manajemen produk jadi (Finish Good). Menyediakan CRUD, status (`PENDING`, `ACTIVE`, `FAVOURITE`, `DISCONTINUE`, `NEW_LAUNCHING`), soft-delete / restore / clean trash, dan tabel 1:1 `FinishGoodForecastParam` yang di-gate oleh RBAC terpisah. Tiga endpoint master read-only (`/master/size`, `/master/fg-category`, `/master/unit`) melayani `EnhancedCreatableCombobox` di FE.

---

## 1. Scope & Features

### Dalam scope

| Feature | Endpoint |
|---|---|
| List FG (aktif / trash) | `GET /` |
| Detail FG | `GET /:slug` |
| Create FG + ForecastParam | `POST /` |
| Update FG + ForecastParam | `PATCH /:slug` |
| Change status FG | `PATCH /status/:slug` |
| Soft delete | `DELETE /:slug` |
| Restore dari trash | `PATCH /restore/:slug` |
| Bersihkan semua trash | `DELETE /clean` |
| Master sizes (paginated) | `GET /master/size` |
| Master categories (paginated) | `GET /master/fg-category` |
| Master units (paginated) | `GET /master/unit` |

### Di luar scope (sesi ini)

- Export CSV FG
- Import / bulk upsert
- Bulk status change / bulk delete
- Force delete (hard delete per-record)
- Sub-modul BOM / produksi
- Manajemen Size / Category / Unit (CRUD admin) — hanya read di sesi ini

---

## 2. Architecture & Flow

```
HTTP Request
  └─ authenticate (PASETO Bearer)
  └─ requireActive
  └─ requirePerm("inventory:fg:<action>")
  └─ validate (Zod)
  └─ fg.controller.ts
       ├─ getValidated<T>()      ← payload
       ├─ hasPerm(c, "...")      ← forecast gate
       ├─ fgService.*()
       └─ logActivity()
            └─ fg.service.ts
                 ├─ prisma.$transaction()
                 │    ├─ getOrCreateSize(tx, size)
                 │    ├─ getOrCreateCategory(tx, name)
                 │    ├─ getOrCreateUnit(tx, name)
                 │    ├─ finishGood.create / update
                 │    └─ finishGoodForecastParam.create / upsert
                 └─ mapFGResponse() → ResponseFGDTO
```

```mermaid
sequenceDiagram
    participant FE
    participant Route
    participant Controller
    participant Service
    participant DB

    FE->>Route: POST /api/app/inventory/fg
    Route->>Route: requirePerm + validate(json, RequestFGSchema)
    Route->>Controller: createHandler(c)
    Controller->>Service: create(body, actorEmail)
    Service->>DB: $transaction { getOrCreate*, fg.create, forecastParam.create }
    DB-->>Service: FinishGood + ForecastParam
    Service-->>Controller: ResponseFGDTO
    Controller->>Controller: hasPerm("inventory:fg-forecast:read") → stripForecast
    Controller->>Controller: logActivity(CREATE)
    Controller-->>FE: 201 { status:"success", data: ResponseFGDTO }
```

### Soft-delete lifecycle

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : create (default)
    ACTIVE --> PENDING : PATCH /status/:slug?status=PENDING
    ACTIVE --> FAVOURITE : PATCH /status/:slug?status=FAVOURITE
    ACTIVE --> DISCONTINUE : PATCH /status/:slug?status=DISCONTINUE
    ACTIVE --> NEW_LAUNCHING : PATCH /status/:slug?status=NEW_LAUNCHING
    PENDING --> ACTIVE : PATCH /status/:slug?status=ACTIVE
    FAVOURITE --> ACTIVE : PATCH /status/:slug?status=ACTIVE
    DISCONTINUE --> ACTIVE : PATCH /status/:slug?status=ACTIVE
    NEW_LAUNCHING --> ACTIVE : PATCH /status/:slug?status=ACTIVE
    ACTIVE --> Trash : DELETE /:slug (soft delete)
    PENDING --> Trash : DELETE /:slug
    FAVOURITE --> Trash : DELETE /:slug
    DISCONTINUE --> Trash : DELETE /:slug
    NEW_LAUNCHING --> Trash : DELETE /:slug
    Trash --> ACTIVE : PATCH /restore/:slug (status kembali ke nilai sebelum delete)
    Trash --> [*] : DELETE /clean (permanent)
```

Sejak 2026-11-11, soft delete dan restore FG juga memindahkan RM pasangannya (`raw_materials.paired_fg_id`) ke trash dan kembali. Aturan terbaru ada di [docs modul FG](../../../../../../docs/modules/inventory/fg/README.md#business-rules) (T1–T6).

Sejak 2026-11-12, `DELETE /:slug` menerima query `trash_paired_rm` (default `true`). Nilai `false` hanya memindahkan FG ke trash dan melepas RM pasangannya; response membawa `released_rm`. `POST /` juga menerima `paired_rm` untuk memasangkan RM saat FG dibuat. Aturan terbaru: [docs modul FG](../../../../../../docs/modules/inventory/fg/README.md#business-rules) (PC1–PC3, TD1–TD4).

---

## 3. DTO / Schema (SSOT)

**File:** `src/modules/application/inventory/fg/fg.schema.ts`

```ts
import { z } from "zod";
import { FGStatus, GENDER } from "@prisma/client";
import { zDate, zQueryBool, zQueryNumber } from "../../lib/boundary.js";

export const RequestFGSchema = z.object({
    code:                    z.string().min(1).max(100),
    name:                    z.string().min(1).max(100),
    size:                    z.number().int().min(1),
    gender:                  z.nativeEnum(GENDER).default("UNISEX"),
    status:                  z.nativeEnum(FGStatus).default("ACTIVE"),
    category:                z.string().min(1),
    unit:                    z.string().min(1).default("PCS"),
    description:             z.string().optional(),
    z_value:                 z.number().positive().default(1.65),
    lead_time:               z.number().int().min(0).default(14),
    distribution_percentage: z.number().min(0).max(100).default(0),
    safety_percentage:       z.number().min(0).max(100).default(0),
});
export type RequestFGDTO = z.input<typeof RequestFGSchema>;

export const ResponseFGSchema = z.object({
    code:        z.string(),
    slug:        z.string(),
    name:        z.string(),
    gender:      z.nativeEnum(GENDER),
    status:      z.nativeEnum(FGStatus),
    size:        z.number().nullable(),
    category:    z.string().nullable(),
    unit:        z.string().nullable(),
    description: z.string().nullable(),
    updated_by:  z.string().nullable(),
    created_at:  zDate,
    updated_at:  zDate,
    deleted_at:  zDate.nullable(),
    forecast_param: z.object({
        z_value:                 z.number(),
        lead_time:               z.number(),
        distribution_percentage: z.number(),
        safety_percentage:       z.number(),
    }).nullable(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;

export const QueryFGSchema = z.object({
  category_slug: z.string({ message: "Kategori tidak valid" }).trim()
    .min(1, "Kategori tidak valid").max(100, "Kategori maksimal 100 karakter").optional(),
  size: zQueryNumber.pipe(z.number()
    .int("Ukuran wajib bilangan bulat").positive("Ukuran harus lebih besar dari 0")).optional(),
  category_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  size_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  unit_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  gender: z.enum(GENDER).optional(),
  status: z.enum(FG_STATUS).optional(),
  is_others: queryBool.optional(),
  trash: queryBool.default(false).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25).optional(),
  search: z.string().optional(),
  sortBy: z.enum(["code", "name", "created_at", "updated_at"]).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
  visibleColumns: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;

export const ParamFGSchema = z.object({
    slug: z.string().min(1),
});
export type ParamFGDTO = z.infer<typeof ParamFGSchema>;

```

### Field table — Request

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `code` | `string` | ✅ | — | Max 100 char. Immutable setelah create. Sumber slug |
| `name` | `string` | ✅ | — | Max 100 char |
| `size` | `number (int)` | ✅ | — | Min 1. Numeric (ml/gr), untuk kalkulasi BOM/SO |
| `gender` | `WOMEN\|MEN\|UNISEX` | — | `UNISEX` | |
| `status` | `PENDING\|ACTIVE\|FAVOURITE\|DISCONTINUE\|NEW_LAUNCHING` | — | `ACTIVE` | |
| `category` | `string` | ✅ | — | Nama kategori → getOrCreate |
| `unit` | `string` | — | `"PCS"` | Nama unit (UOM) → getOrCreate |
| `description` | `string` | — | — | Optional |
| `z_value` | `number` | — | `1.65` | ForecastParam: z-score distribusi |
| `lead_time` | `number (int)` | — | `14` | ForecastParam: hari lead time |
| `distribution_percentage` | `number` | — | `0` | ForecastParam: 0–100 |
| `safety_percentage` | `number` | — | `0` | ForecastParam: 0–100 |

### Field table — Response

| Field | Type | Nullable | Notes |
|---|---|---|---|
| `code` | `string` | ❌ | Kode unik FG |
| `slug` | `string` | ❌ | URL-safe, immutable, dari `code` |
| `name` | `string` | ❌ | |
| `gender` | `GENDER` | ❌ | |
| `status` | `FGStatus` | ❌ | |
| `size` | `number` | ✅ | Nilai size (bukan ID) |
| `category` | `string` | ✅ | Nama kategori (bukan ID) |
| `unit` | `string` | ✅ | Nama unit (bukan ID) |
| `description` | `string` | ✅ | |
| `updated_by` | `string` | ✅ | Email aktor terakhir mutasi |
| `created_at` | `Date` | ❌ | ISO 8601 pada wire, diparse oleh `zDate` |
| `updated_at` | `Date` | ❌ | ISO 8601 pada wire, diparse oleh `zDate` |
| `deleted_at` | `Date` | ✅ | Non-null = di trash; diparse oleh `zDate` |
| `forecast_param` | `object\|null` | ✅ | `null` jika tidak punya perm `inventory:fg-forecast:read` |
| `forecast_param.z_value` | `number` | — | |
| `forecast_param.lead_time` | `number` | — | Hari |
| `forecast_param.distribution_percentage` | `number` | — | 0–100 |
| `forecast_param.safety_percentage` | `number` | — | 0–100 |

### Enums

```ts
// Prisma enum — available from @prisma/client
enum GENDER   { WOMEN, MEN, UNISEX }
enum FGStatus { PENDING, ACTIVE, FAVOURITE, DISCONTINUE, NEW_LAUNCHING }
```

Migration `20261004204000_add_fg_lifecycle_statuses` adds `DISCONTINUE` and
`NEW_LAUNCHING` to the PostgreSQL enum before API/UI use. Existing records and
the `ACTIVE` default are preserved. All five statuses are valid for CRUD and
`PATCH /status/:slug`; list, CSV and print accept the same status filter.
Forecast/group eligibility continues to follow its existing ACTIVE/FAVOURITE
checks; these new lifecycle labels do not add automatic forecast behavior.

---

## 4. Routing

| Method | Path | Permission | Body / Query | Status | Main errors |
|---|---|---|---|---|---|
| GET | `/` | `inventory:fg:read` | `QueryFGSchema` | 200 | 401, 403, 422 |
| POST | `/` | `inventory:fg:write` | `RequestFGSchema` | 201 | 400 dup code, 401, 403, 422 |
| GET | `/:slug` | `inventory:fg:read` | — | 200 | 404, 401, 403 |
| PATCH | `/:slug` | `inventory:fg:write`; grouping additionally forecast read/settings | Partial FG fields excluding `forecast_group`, optional `forecast_group_change` | 200 | 400, 409, 404, 401, 403, 422 |
| PATCH | `/status/:slug` | `inventory:fg:write` | query `?status=FGStatus` | 200 | 404, 401, 403, 422 |
| DELETE | `/:slug` | `inventory:fg:delete` | — | 200 | 404, 401, 403 |
| PATCH | `/restore/:slug` | `inventory:fg:write` | — | 200 | 404, 401, 403 |
| DELETE | `/clean` | `inventory:fg:delete` | — | 200 | 401, 403 |

**Route ordering (critical):** `/status/:slug`, `/restore/:slug`, `/clean` harus didaftarkan SEBELUM `/:slug` di Hono. Hono match top-down; kalau urutan terbalik, `/clean` tidak akan pernah tercapai.

### Master endpoints (no RBAC, Bearer required)

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/master/size` | — | `{ size: number }[]` |
| GET | `/master/fg-category` | `?search=<string>` | `{ name: string }[]` |
| GET | `/master/unit` | `?search=<string>` | `{ name: string }[]` |

---

## 5. Database / Index

```prisma
model FinishGood {
  id          String    @id @default(uuid())
  code        String    @unique @db.VarChar(100)
  slug        String    @unique @db.VarChar(150)
  name        String    @db.VarChar(100)
  gender      GENDER    @default(UNISEX)
  status      FGStatus  @default(ACTIVE)
  category_id String?
  size_id     String?
  unit_id     String?
  description String?
  updated_by  String?
  created_at  DateTime  @default(now())
  updated_at  DateTime  @updatedAt
  deleted_at  DateTime?

  category       FinishGoodCategory?
  size           FinishGoodSize?
  unit           Unit?
  forecast_param FinishGoodForecastParam?

  @@index([category_id])
  @@index([size_id])
  @@index([unit_id])
  @@index([status])
  @@index([updated_at])
  @@index([gender, status])
  @@index([deleted_at])
  @@map("finish_goods")
}

model FinishGoodForecastParam {
  fg_id                   String   @id         -- PK sekaligus FK
  z_value                 Decimal  @default(1.65) @db.Decimal(5, 2)
  lead_time               Int      @default(14)
  distribution_percentage Decimal  @default(0) @db.Decimal(5, 2)
  safety_percentage       Decimal  @default(0) @db.Decimal(5, 2)
  created_at              DateTime @default(now())
  updated_at              DateTime @updatedAt

  fg FinishGood @relation(onDelete: Cascade)
  @@map("finish_good_forecast_params")
}

model FinishGoodSize     { size Int @unique ... @@map("finish_good_sizes") }
model FinishGoodCategory { slug String @unique ... @@map("finish_good_categories") }
model Unit               { slug String @unique ... @@map("units") }
```

**Migration:** `inventory_fg_init`

**Index rationale:**
- `@@index([deleted_at])` — filter trash/aktif
- `@@index([status])` — filter by status
- `@@index([gender, status])` — composite filter common di list
- `@@index([updated_at])` — default sort kolom

---

## 6. Error Catalog

| HTTP | Code | Message | Trigger |
|---|---|---|---|
| 400 | `BAD_REQUEST` | `Kode FG sudah digunakan` | P2002 — `code` duplikat saat create |
| 404 | `NOT_FOUND` | `Finish Good tidak ditemukan` | slug tidak ada, atau record sudah di-hard-delete |
| 404 | `NOT_FOUND` | `Finish Good tidak ditemukan atau sudah dihapus` | slug ada tapi `deleted_at` tidak null saat softDelete |
| 404 | `NOT_FOUND` | `Finish Good tidak ditemukan atau tidak ada di trash` | slug ada tapi `deleted_at` null saat restore |
| 401 | `UNAUTHORIZED` | `Bearer token required` | Tidak ada header Authorization |
| 403 | `FORBIDDEN` | `Permission required: inventory:fg:<action>` | Tidak punya permission yang dibutuhkan |
| 422 | `VALIDATION_ERROR` | _(Zod issues)_ | Payload tidak valid |

---

## 7. Testing

**Unit tests (service):** `src/test/inventory/fg/fg.service.test.ts`

```bash
bun test src/test/inventory/fg/fg.service.test.ts
```

Suite:
- `fgService.create` — happy path, auto slug, dup code (400), inline-create category
- `fgService.update` — update name, slug immutable, forecast update, 404
- `fgService.changeStatus` — status change, 404
- `fgService.softDelete / restore` — deleted_at, restore, trash list
- `fgService.clean` — deletes only trashed FGs with no FINALIZED forecast (the Forecast FK cascades); FGs owning a FINALIZED forecast stay in trash and are reported as `skipped_count`. Empty trash returns `{ count: 0, skipped_count: 0 }`.
- `fgService race condition` — `Promise.all([create, create])` → 1 success + 1 BadRequest

**Integration tests (routes):** `src/test/inventory/fg/fg.routes.test.ts`

```bash
bun test src/test/inventory/fg/fg.routes.test.ts
```

Suite: semua endpoint + 401/403 gating + `forecast_param` null tanpa `inventory:fg-forecast:read`.

---

## 8. Add-Feature Checklist

Saat menambah endpoint atau field baru ke modul ini:

- [ ] Tambah field ke `RequestFGSchema` / `ResponseFGSchema` di `fg.schema.ts`
- [ ] Tulis failing test dulu (TDD)
- [ ] Update service — pastikan tidak ada N+1, gunakan `$transaction` jika ≥2 mutasi
- [ ] Tambah `@@index` di schema jika field baru dipakai di `where` / `orderBy`
- [ ] Update migration: `bunx prisma migrate dev --name <desc>`
- [ ] Update controller — tetap thin, pastikan `logActivity` terpanggil
- [ ] Update route — `validate()` pada setiap mutating route
- [ ] `bunx tsc --noEmit` — zero errors
- [ ] `bun test` — semua pass
- [ ] Update `frontend-integration.md` (field table + FE mirror schema)
- [ ] Update Postman collection

---

## 9. Cross-references

- [Global conventions](../../../CONVENTIONS.md)
- [Error handling](../../../ERROR_HANDLING.md)
- [Spec](../../../superpowers/specs/2026-06-25-inventory-fg-design.md)
- [Implementation plan](../../../superpowers/plans/2026-06-25-inventory-fg.md)
- [Frontend integration](./frontend-integration.md)
- [Master module](../../master/README.md)
- [Stock module docs](./stock/README.md)
- [Stock frontend integration](./stock/frontend-integration.md)
- Postman: folder `Inventory > FG`

## Create-time Forecast Grouping

Create FG and complete builder optionally attach the new FG to an existing group using the canonical shared `forecast_group` assignment. Group version CAS, membership/initial ACUAN and history run inside the existing inventory transaction; no migration or new permission is needed. Grouping requires forecast read/settings in addition to FG write. Update FG rejects this create-only field; Edit uses the separate versioned change contract below.

### Edit grouping contract — 2026-10-04

`PATCH /api/app/inventory/fg/:slug` composes the partial FG request at the route,
omits create-only `forecast_group`, and accepts optional `forecast_group_change`.
Canonical source: `@erp/shared/inventory/fg/grouping/grouping.schema`.

Canonical base schema (imports defined in source; derivatives stay in consumers):

```ts
export const RequestFGGroupingChangeSchema = z.object({
  current: z.object({
    id: z.guid({ message: "Grup awal tidak valid" }),
    version: z.number({ message: "Versi grup wajib berupa angka" })
      .int("Versi grup harus bilangan bulat")
      .positive("Versi grup harus lebih dari 0"),
  }, { message: "Grup awal tidak valid; isi objek grup atau null" }).strict().nullable(),
  next: RequestForecastGroupAssignmentSchema.nullable(),
}, { message: "Perubahan grup tidak valid" }).strict().refine((value) => !value.current || !value.next
  || value.current.id !== value.next.id
  || value.current.version === value.next.version, {
  message: "Versi grup yang sama harus konsisten",
  path: ["next", "version"],
});
export type RequestFGGroupingChangeDTO = z.input<typeof RequestFGGroupingChangeSchema>;
```

```json
{
  "name": "Produk diperbarui",
  "forecast_group_change": {
    "current": { "id": "11111111-1111-4111-8111-111111111111", "version": 2 },
    "next": {
      "id": "11111111-1111-4111-8111-111111111111",
      "version": 2,
      "role": "VIAL",
      "mirror_source_fg_slug": "fg-source"
    }
  }
}
```

- Omit the change to preserve membership. When present, both `current` and
  `next` are required; use explicit null for ungrouped baseline/detachment.
- Attach: current null, next assignment. Move: current and next different group
  IDs with their own versions. Same-group edit: both versions must match.
- Present grouping change requires `forecast:read` and `forecast:settings` in
  addition to `inventory:fg:write`; ordinary edits keep existing permissions.
- Product/forecast fields, membership, group versions and history save in one
  transaction. Every affected group receives canonical before/after history.
- Preserve ACUAN and other members' numeric values. Detachment clears only
  grouping fields. Sources must belong to the destination group; self-reference,
  cycles and removing a source still used by another member are rejected.
- Existing response/status remain `200` and `ResponseFGSchema` with permission
  masking. Missing FG:404; permission:401/403; malformed request:422; invalid
  source/eligibility:400; changed group version/current membership:409.

Spec/plan: `docs/superpowers/specs/2026-10-04-fg-edit-grouping-design.md` and
`docs/superpowers/plans/2026-10-04-fg-edit-grouping.md`.

Edit domain error messages (source: `inventory/shared/fg-group.shared.ts`):

| HTTP | Message | Trigger |
| --- | --- | --- |
| 404 | `Finish Good tidak ditemukan` | FG slug missing |
| 409 | `Keanggotaan FG sudah berubah. Muat ulang FG lalu coba lagi.` | Expected current group differs; concurrent membership write loses |
| 409 | `Forecast group version sudah berubah. Muat ulang grup lalu coba lagi.` | Old/target group version CAS fails |
| 400 | `Grup forecast tidak ditemukan` | Requested group missing |
| 400 | `Finish Good tidak eligible untuk group` | New/moved member inactive or deleted |
| 400 | `FG masih digunakan sebagai mirror source anggota lain` | Moving/detaching a source with dependents |
| 400 | `Mirror source harus anggota group yang sama dan bukan FG sendiri` | Invalid destination source |
| 400 | `Mirror cycle terdeteksi` | Resulting graph contains a cycle |

400 validation details use `forecast_group_change.current` or `.next` paths.
Malformed/unknown fields and same-group version mismatch are schema errors422.
Route regression and response parsing tests: `src/test/inventory/fg/edit-grouping.routes.test.ts`;
atomicity/history/races: `src/test/inventory/fg/edit-grouping.service.test.ts`.

See [frontend integration contract](./frontend-integration.md#create-time-forecast-grouping-2026-10-03), shared `forecast/settings/group.schema.ts`, and `src/test/inventory/fg/group-assignment.{service,routes}.test.ts`. Run `bun test --serial src/test/inventory/fg/group-assignment.service.test.ts src/test/inventory/fg/group-assignment.routes.test.ts` from apps/api.


### Category slug and actual size filters (2026-10-04)

`GET /api/app/inventory/fg?category_slug=parfum&size=50` and existing
`GET /api/app/inventory/fg/export` accept the same optional filters.
`category_slug` is trimmed, nonempty, at most 100 characters; `size` parses URL
numbers and must be a positive integer. Invalid values return HTTP 422 through
existing query validation. Read permission remains `inventory:fg:read`;
authentication/authorization failures remain 401/403.

Filters combine with AND, including legacy `category_id` and `size_id`.
Unknown valid values or conflicting filters return an empty list/export.
Paged rows, total count, CSV and print rows use equivalent predicates. Existing
CSV columns and response schemas remain unchanged. No migration or master
response ID is required: category slug and numeric size already have unique
indexes.

Frontend stores `category_slug` and `size` in URL query parameters. Filter
dialog uses existing category/size selectors (up to 500 options), retains
selected values absent from that batch, applies the complete draft with page
reset to 1, and clears both on reset. Cancel leaves the URL unchanged.
Manual checklist: [FG toolbar UIT](../../../../../../docs/testing/fg-toolbar-uit.md).
## Forecast parameter write authorization

Master FG writes still require `inventory:fg:write`. POST create, PATCH edit,
and POST builder additionally require `inventory:fg-forecast:write` when the
request explicitly supplies `z_value`, `lead_time`, `distribution_percentage`
or `safety_percentage`, including zero or null. Missing permission returns
standard 403 before any mutation. Omitted fields allow creation defaults or
preserve existing values on edits. System claims retain their existing bypass.

POST `/api/app/inventory/fg/import/execute` requires both write permissions:
the existing importer always writes planning percentages. Preview and status
permissions are unchanged. Builder NEW RM items supplying `z_value` additionally
require RM Master write (existing rule) and `inventory:rm-forecast:write`.
Read masking remains independent under `inventory:fg-forecast:read`.

## FG paired RM link

`POST /api/app/inventory/fg/:slug/paired-rm` links an existing unpaired RM to an FG, or creates the RM from the FG, and adds it to the FG recipe with quantity 1. A paired FG keeps the unit of its paired RM in FG edit and FG import (422 `PAIR_UNIT_LOCKED`, or a row error). The design, the rules P1–P15, and the API live in [docs/modules/inventory/fg](../../../../../../docs/modules/inventory/fg/README.md); this legacy file only points there.
