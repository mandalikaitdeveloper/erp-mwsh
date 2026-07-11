# Supplier is_fragrance — Design Spec

**Date:** 2026-07-01
**Branch:** `feature/supplier-is-fragrance`
**Scope:** Add `is_fragrance` Boolean flag to `Supplier` model; introduce isolated sub-module `suppliers/fragrance/` with full CRUD and separate RBAC.

---

## Problem Statement

Supplier data contains a sensitive subset — fragrance/wewangian suppliers — that must be isolated from non-authorized roles. Data tidak boleh bocor ke role yang tidak memiliki akses fragrance. Downstream features (Open PO, BPOM compliance, finance division flows) require a clean, auditable separation.

Current state: all suppliers share one module with no classification mechanism.

---

## Decision: Sub-directory `suppliers/fragrance/`

Classification determined by **which module creates the record**, not a toggle endpoint.

- `POST /suppliers/` → `is_fragrance = false` (auto, non-settable from request)
- `POST /suppliers/fragrance/` → `is_fragrance = true` (auto, non-settable from request)

No toggle API. No `is_fragrance` in any request schema.

---

## Architecture

```
src/modules/application/suppliers/
├── supplier.schema.ts         ← modified: no change to exports (is_fragrance not exposed)
├── supplier.service.ts        ← modified: auto-filter is_fragrance:false on all queries
├── supplier.controller.ts     ← no change
├── supplier.route.ts          ← no change (mount fragranceRoute as child)
└── fragrance/
    ├── fragrance.schema.ts    ← new: re-exports from parent schema
    ├── fragrance.service.ts   ← new: full CRUD, auto is_fragrance:true
    ├── fragrance.controller.ts← new: thin handlers + logActivity
    └── fragrance.route.ts     ← new: separate requirePerm per route
```

---

## Section 1: Database

### Prisma model change

```prisma
model Supplier {
  id           Int              @id @default(autoincrement())
  code         String           @unique @db.VarChar(15)
  name         String           @db.VarChar(100)
  slug         String           @unique
  addresses    String?
  country      String?          @db.VarChar(100)
  phone        String?          @unique @db.VarChar(20)
  source       SupplierSource   @default(LOCAL)
  currency     SupplierCurrency @default(IDR)
  is_fragrance Boolean          @default(false)
  updated_by   String?
  deleted_at   DateTime?
  created_at   DateTime         @default(now())
  updated_at   DateTime         @updatedAt
  supplier_materials SupplierMaterial[]

  @@index([name])
  @@index([country])
  @@index([updated_at])
  @@index([created_at])
  @@index([deleted_at])
  @@index([source])
  @@index([deleted_at, updated_at])
  @@index([deleted_at, name])
  @@index([is_fragrance])
  @@index([is_fragrance, deleted_at])
  @@index([is_fragrance, deleted_at, updated_at])
  @@index([is_fragrance, deleted_at, name])
  @@index([is_fragrance, deleted_at, country])
  @@index([is_fragrance, deleted_at, created_at])
  @@map("suppliers")
}
```

### Index rationale

| Index | Query pattern |
|---|---|
| `[is_fragrance]` | Simple flag filter |
| `[is_fragrance, deleted_at]` | All list queries (both modules) |
| `[is_fragrance, deleted_at, updated_at]` | Sort by updated_at (default) |
| `[is_fragrance, deleted_at, name]` | Sort by name |
| `[is_fragrance, deleted_at, country]` | Sort by country |
| `[is_fragrance, deleted_at, created_at]` | Sort by created_at |

### Migration

Standard `bunx prisma migrate dev` — DDL only (ADD COLUMN + indexes). `DEFAULT false` means all existing suppliers automatically become non-fragrance. Zero data loss.

---

## Section 2: Schema / DTO

### `supplier.schema.ts` — no change

`is_fragrance` tidak di-expose di response. Endpoint adalah discriminator — consumer sudah tahu dari URL mana mereka hit. `RequestSupplierSchema` tidak berubah — `is_fragrance` tidak bisa di-set via main module.

### `fragrance/fragrance.schema.ts` — re-export dari parent

```ts
// Re-exports supplier schema — review setiap kali supplier.schema.ts berubah.
// Pisah jika fragrance memerlukan field berbeda di masa depan.
export {
    RequestSupplierSchema  as RequestFragranceSchema,
    RequestSupplierDTO     as RequestFragranceDTO,
    ResponseSupplierSchema as ResponseFragranceSchema,
    ResponseSupplierDTO    as ResponseFragranceDTO,
    QuerySupplierSchema    as QueryFragranceSchema,
    QuerySupplierDTO       as QueryFragranceDTO,
    ParamSupplierSchema    as ParamFragranceSchema,
    ParamSupplierDTO       as ParamFragranceDTO,
    SUPPLIER_SORT_KEYS     as FRAGRANCE_SORT_KEYS,
} from "../supplier.schema.js";
```

**Rationale:** Schema identik sekarang. Re-export menghindari drift. S1 (no cross-feature service import) berlaku untuk service layer, bukan schema. Child importing parent schema dalam domain yang sama valid.

**Warning:** Jika `supplier.schema.ts` berubah, review apakah perubahan applicable ke fragrance schema juga.

---

## Section 3: Service Layer

### 3A. `supplier.service.ts` — modifikasi

**Semua function** wajib filter `is_fragrance: false`:

| Function | Change |
|---|---|
| `list` | `where: { is_fragrance: false, ... }` |
| `detail` | Check `row.is_fragrance` → throw NotFoundError |
| `create` | Explicit `is_fragrance: false` in create data |
| `update` | Pre-check `existing.is_fragrance` → throw NotFoundError |
| `softDelete` | `updateMany where: { ..., is_fragrance: false }` |
| `restore` | `updateMany where: { ..., is_fragrance: false }` |
| `cleanTrash` | `deleteMany where: { ..., is_fragrance: false }` |

**Critical guard — main module:**
```ts
// Correct guard untuk main service (buang fragrance supplier)
if (!row || row.deleted_at !== null || row.is_fragrance)  // ← is_fragrance = true → 404
    throw new NotFoundError("Supplier tidak ditemukan");
```

**update pre-check pattern:**
```ts
const existing = await prisma.supplier.findUnique({
    where: { slug },
    select: { is_fragrance: true, deleted_at: true },
});
if (!existing || existing.deleted_at !== null || existing.is_fragrance)
    throw new NotFoundError("Supplier tidak ditemukan");
// PENTING: jangan hapus try/catch di bawah — P2025 bisa fire jika record
// di-hard-delete (cleanTrash) antara pre-check dan update. Catch sudah handle.
```

### 3B. `fragrance/fragrance.service.ts` — file baru

Mirror `supplier.service.ts` dengan semua filter dibalik ke `is_fragrance: true`.

**Critical guard — fragrance module:**
```ts
// Correct guard untuk fragrance service (buang non-fragrance supplier)
if (!row || row.deleted_at !== null || !row.is_fragrance)  // ← !is_fragrance = false → 404
    throw new NotFoundError("Supplier tidak ditemukan");
```

> ⚠️ GUARD POLARITY — critical implementation note:
> - Main service: `row.is_fragrance` (without `!`) → 404
> - Fragrance service: `!row.is_fragrance` (with `!`) → 404
> Satu karakter `!` berbeda. Test cross-contamination (Section 5D) harus hijau sebelum PR merge.

**buildCode:** Diduplikasi di `fragrance.service.ts` (SOP S1 compliance — no cross-service import). Kedua versi scan tabel `suppliers` yang sama → code unik secara global. Jika format code berubah, update **kedua** service.

**create:**
```ts
const row = await prisma.supplier.create({
    data: { ...data, code, slug, is_fragrance: true, updated_by: actorEmail },
    //                           ↑ hardcoded true — tidak bisa dari request body
});
```

---

## Section 4: Controller & Routes

### `supplier.controller.ts` / `supplier.route.ts` — tidak berubah

Service layer yang handle filter. Controller tetap thin.

### `fragrance/fragrance.controller.ts`

7 handlers mirror main controller: `listHandler`, `detailHandler`, `createHandler`, `updateHandler`, `softDeleteHandler`, `restoreHandler`, `cleanTrashHandler`.

Semua mutating handlers wajib `logActivity` (R002):
- CREATE → `"CREATE"`, `"Fragrance supplier: ${data.name} [${data.code}]"`
- UPDATE → `"UPDATE"`, restore juga `"UPDATE"`
- DELETE → `"DELETE"`, cleanTrash → `"CLEAN"`

### `fragrance/fragrance.route.ts`

RBAC permission strings baru:

| Permission | Endpoint |
|---|---|
| `supplier:fragrance:read` | `GET /`, `GET /:slug` |
| `supplier:fragrance:create` | `POST /` |
| `supplier:fragrance:update` | `PUT /:slug`, `POST /:slug/restore` |
| `supplier:fragrance:delete` | `DELETE /:slug`, `DELETE /trash/clean` |
| `supplier:fragrance:restore` | `POST /:slug/restore` |

> `restore` pakai permission terpisah (`supplier:fragrance:restore`) untuk RBAC granularity — ada role yang boleh update tapi tidak boleh restore dari trash.

**Route ordering:** `/trash/clean` WAJIB didaftarkan sebelum `/:slug` (Hono top-down matching).

**Mount point:** Fragrance route di-mount sebagai child di `supplier.route.ts`:
```ts
// supplier.route.ts
import fragranceRoute from "./fragrance/fragrance.route.js";
supplierRoute.route("/fragrance", fragranceRoute);
// Mount SEBELUM dynamic /:slug routes
```

---

## Section 5: Testing

### Struktur

```
src/test/suppliers/
├── supplier.service.test.ts      ← tambah is_fragrance guard cases
├── supplier.routes.test.ts       ← tambah cross-contamination cases
├── fragrance.service.test.ts     ← NEW
└── fragrance.routes.test.ts      ← NEW
```

### Tambahan ke `supplier.service.test.ts`

- `list` where clause contains `is_fragrance: false`
- `detail` → NotFoundError untuk fragrance supplier slug
- `create` → create data contains `is_fragrance: false`
- `update` → NotFoundError untuk fragrance supplier slug
- `softDelete` → updateMany where contains `is_fragrance: false`

### `fragrance.service.test.ts`

- `list` where clause contains `is_fragrance: true`
- `detail` → NotFoundError untuk non-fragrance slug
- `create` → create data contains `is_fragrance: true`
- `update` → NotFoundError untuk non-fragrance slug
- `softDelete` → updateMany where contains `is_fragrance: true`
- `cleanTrash` → deleteMany where contains `is_fragrance: true`
- Race condition: 2 parallel creates same code → 1 success + 1 BadRequestError 400

### `fragrance.routes.test.ts`

- `GET /api/app/suppliers/fragrance` → 200 dengan `supplier:fragrance:read`
- `GET /api/app/suppliers/fragrance` → 403 tanpa permission
- `POST /api/app/suppliers/fragrance` → 201 dengan `supplier:fragrance:create`
- `POST /api/app/suppliers/fragrance` → 403 tanpa permission
- `DELETE /api/app/suppliers/fragrance/:slug` → 200
- `POST /api/app/suppliers/fragrance/:slug/restore` → 200

### Cross-contamination tests — WAJIB (RBAC isolation gate)

```
supplier.routes.test.ts:
- GET /api/app/suppliers/ → response.items tidak mengandung is_fragrance:true record
- GET /api/app/suppliers/:slug dengan fragrance slug → 404

fragrance.routes.test.ts:
- GET /api/app/suppliers/fragrance/:slug dengan non-fragrance slug → 404
```

**Cross-contamination tests harus hijau sebelum PR merge.**

---

## Pre-Merge Checklist

- [ ] Guard polarity verified di kedua service (`row.is_fragrance` vs `!row.is_fragrance`)
- [ ] try/catch tidak dihapus dari `update` di kedua service (handle P2025 race)
- [ ] Cross-contamination tests hijau
- [ ] `buildCode` diduplikasi identik di `fragrance.service.ts`
- [ ] `/trash/clean` route sebelum `/:slug` di `fragrance.route.ts`
- [ ] `fragranceRoute` di-mount sebelum dynamic `/:slug` routes di `supplier.route.ts`
- [ ] `rtk tsc --noEmit` green
- [ ] `bun test` green

---

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema 4-pair + Iron Law (R005) | Yes | `fragrance.schema.ts` re-exports 4 pairs dari parent; tidak ada `RequestCreate*`/`RequestUpdate*` |
| Mutation handler logActivity (R002) | Yes | Semua 5 mutating handlers di fragrance.controller.ts wajib `logActivity` |
| ≥2 mutations → $transaction (R003) | N/A | Tidak ada function dengan ≥2 mutations. Pre-check = read, bukan mutation |
| Single mutation try/catch (R007) | Yes | `create`, `update` di kedua service punya try/catch P2002/P2025 |
| ApiResponse not c.json (R004) | Yes | Semua handler pakai `sendSuccess(c, data, status)` |
| Route default export (R006) | Yes | `export default fragranceRoute` |
| DB-isolation — only service touches prisma (D1) | Yes | Prisma hanya di-import di service files |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | route→controller→service→schema; fragrance.schema re-exports parent (schema, bukan service, S1 berlaku service layer); buildCode diduplikasi (tidak cross-service import) |
| Index design (backend-database) | Yes | 6 compound indexes untuk semua `is_fragrance` + sort key query patterns |
| Raw SQL safety (backend-service §B) | N/A | Tidak ada raw SQL di fitur ini |
| HTTP status codes (backend-controller-routes) | Yes | 201 create, 200 read/update/delete, 404 not found, 400 business errors |
| Type safety — no any (backend-type-safety) | Yes | Semua types eksplisit via DTO; Prisma select typed; error catch via `instanceof` |
| Testing — unit + integration (backend-testing) | Yes | 4 test files: 2 modified + 2 new; race condition + cross-contamination cases |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import pipeline di scope ini |
| Export CSV (backend-export-csv) | N/A | Tidak ada export CSV di scope ini |
