# Sub-module: Suppliers / Fragrance

## 0. Meta

| | |
|---|---|
| **Base path** | `/api/app/suppliers/fragrance` |
| **Source** | `src/modules/application/suppliers/fragrance/` |
| **Tests** | `src/test/suppliers/fragrance.service.test.ts`, `src/test/suppliers/fragrance.routes.test.ts` |
| **Prisma model** | `Supplier` (dengan filter `is_fragrance = true`) |
| **Parent module** | [`docs/application/suppliers/README.md`](../README.md) |
| **Spec** | `docs/superpowers/specs/2026-07-01-supplier-is-fragrance-design.md` |
| **Sheet Sync spec** | `docs/superpowers/specs/2026-07-02-supplier-fragrance-sheet-sync-design.md` |

Sub-module isolated untuk supplier fragrance/wewangian. Berbagi tabel `suppliers` dengan parent module, dibedakan oleh field `is_fragrance Boolean @default(false)`. Field ini **tidak pernah di-expose via API** — endpoint adalah satu-satunya discriminator. Downstream features (Open PO, BPOM compliance, finance division) yang membutuhkan isolasi data fragrance menggunakan sub-module ini.

---

## 1. Scope & Features

### Dalam scope

| Feature | Endpoint |
|---|---|
| List fragrance supplier aktif / trash | `GET /` |
| Detail fragrance supplier | `GET /:slug` |
| Create fragrance supplier | `POST /` |
| Update fragrance supplier (partial) | `PUT /:slug` |
| Soft delete | `DELETE /:slug` |
| Restore dari trash | `POST /:slug/restore` |
| Empty fragrance trash | `DELETE /trash/clean` |
| Export CSV fragrance | `GET /export` |

### Di luar scope

- Set/toggle `is_fragrance` via API (tidak ada endpoint ini)
- Hard delete per-record
- Non-fragrance supplier CRUD → lihat [`parent module`](../README.md)

### Sub-modules

| Sub-module | Base path | Doc |
|---|---|---|
| Import (bulk upsert) | `/suppliers/fragrance/import` | [`import/README.md`](./import/README.md) |
| Sheet Sync (DB → Google Sheet) | `/suppliers/fragrance/sheet` | [`sheet/README.md`](./sheet/README.md) |

---

## 2. Architecture & Flow

```
HTTP Request
  └─ authenticate (PASETO Bearer)
  └─ requireActive
  └─ requirePerm("supplier:fragrance:<action>")  ← permission terpisah dari parent
  └─ validate (Zod)
  └─ fragrance.controller.ts
       ├─ getValidated<T>()
       ├─ fragranceService.*()
       └─ logActivity()
            └─ fragrance.service.ts
                 ├─ buildCode(name) → "SUP-XXXXX-0001"  (duplikasi dari parent, S1)
                 ├─ normalizeSlug(name) → slug
                 ├─ is_fragrance: true (hardcoded — NOT from request)
                 ├─ prisma.supplier.*()  (tabel sama, filter berbeda)
                 └─ mapResponse(Supplier) → ResponseFragranceDTO
```

```mermaid
sequenceDiagram
    participant FE
    participant Route
    participant Controller
    participant Service
    participant DB

    FE->>Route: POST /api/app/suppliers/fragrance
    Route->>Route: requirePerm("supplier:fragrance:create") + validate(json, RequestFragranceSchema)
    Route->>Controller: createHandler(c)
    Controller->>Controller: getValidated<RequestFragranceDTO>(c, "json")
    Controller->>Service: fragranceService.create(body, actorEmail)
    Service->>Service: buildCode(name) + normalizeSlug(name)
    Service->>DB: prisma.supplier.create({ data: {..., is_fragrance: true} })
    DB-->>Service: Supplier
    Service-->>Controller: ResponseFragranceDTO
    Controller->>Controller: logActivity(c, "CREATE", "Fragrance supplier: ...")
    Controller-->>FE: sendSuccess(c, data, 201)
```

### Guard Polarity (Critical)

```
Main service:      if (!row || row.deleted_at !== null || row.is_fragrance)  → 404
Fragrance service: if (!row || row.deleted_at !== null || !row.is_fragrance) → 404
```

Satu karakter `!` berbeda. Test cross-contamination memverifikasi ini sebelum merge.

### Mount Order

`fragranceRoute` di-mount di `supplier.route.ts` **sebelum** dynamic `/:slug` routes:
```ts
supplierRoute.route("/fragrance", fragranceRoute); // HARUS sebelum /:slug
```

---

## 3. DTO / Schema (SSOT)

File: `src/modules/application/suppliers/fragrance/fragrance.schema.ts`

Schema di-re-export dari parent `supplier.schema.ts` — tidak ada duplikasi field. Semua field identik.

```ts
// Re-exports supplier schema — review setiap kali supplier.schema.ts berubah.
// Pisah jika fragrance memerlukan field berbeda di masa depan.
export {
    RequestSupplierSchema  as RequestFragranceSchema,
    type RequestSupplierDTO     as RequestFragranceDTO,
    ResponseSupplierSchema as ResponseFragranceSchema,
    type ResponseSupplierDTO    as ResponseFragranceDTO,
    QuerySupplierSchema    as QueryFragranceSchema,
    type QuerySupplierDTO       as QueryFragranceDTO,
    ParamSupplierSchema    as ParamFragranceSchema,
    type ParamSupplierDTO       as ParamFragranceDTO,
    SUPPLIER_SORT_KEYS     as FRAGRANCE_SORT_KEYS,
} from "../supplier.schema.js";
```

### Field table

Identik dengan parent module. Lihat [`supplier.schema.ts` field table](../README.md#3-dto--schema-ssot).

| Field | Type | Notes |
|---|---|---|
| `code` | `string` (max 15, optional request) | Auto-generate `SUP-XXXXX-0001` jika tidak dikirim |
| `name` | `string` (max 100) | Wajib |
| `slug` | `string` | Auto-generated dari `name`; immutable |
| `addresses` | `string?` | Nullable |
| `country` | `string?` | Nullable |
| `phone` | `string?` | Nullable, unique |
| `source` | `SupplierSource` | Default `LOCAL` |
| `currency` | `SupplierCurrency` | Default `IDR` |
| `updated_by` | `string?` | Email aktor |
| `deleted_at` | `DateTime?` | Null = aktif; not null = di trash |
| `created_at` | `DateTime` | Auto |
| `updated_at` | `DateTime` | Auto |

> `is_fragrance` **tidak di-expose** di request maupun response.

> **Warning:** Jika `supplier.schema.ts` berubah, review apakah perubahan applicable ke fragrance juga. Re-export akan otomatis ikut berubah — pastikan fragrance behavior tetap correct.

---

## 4. Routing

| Method | Path | Body / Query | Status sukses | Error utama |
|---|---|---|---|---|
| GET | `/` | `QueryFragranceDTO` (query) | 200 | 401, 403 |
| GET | `/export` | `QueryFragranceDTO.omit({page,take})` (query) | 200 (binary CSV) | 400 (>50k rows), 401, 403 |
| GET | `/:slug` | — | 200 | 401, 403, 404 |
| POST | `/` | `RequestFragranceDTO` (json) | 201 | 400 (dup code/name/phone), 401, 403 |
| PUT | `/:slug` | `Partial<RequestFragranceDTO>` (json) | 200 | 400 (dup), 401, 403, 404 |
| DELETE | `/trash/clean` | — | 200 | 401, 403 |
| DELETE | `/:slug` | — | 200 | 400 (sudah di trash), 401, 403, 404 |
| POST | `/:slug/restore` | — | 200 | 400 (tidak di trash), 401, 403, 404 |

**Route ordering:** `/export` dan `/trash/clean` di-register **sebelum** `/:slug` di dalam `fragrance.route.ts`.

> **Export note:** Response `GET /export` adalah raw binary CSV (`Content-Type: text/csv`), **bukan** `sendSuccess` wrapper. FE handle sebagai `Blob`/`ArrayBuffer`.

### Permission keys

| Action | Permission key |
|---|---|
| Read list / detail / export | `supplier:fragrance:read` |
| Create | `supplier:fragrance:create` |
| Update | `supplier:fragrance:update` |
| Soft delete / clean trash | `supplier:fragrance:delete` |
| Restore | `supplier:fragrance:restore` |

Permissions ini **terpisah** dari parent module. Role yang punya `supplier:read` tidak otomatis bisa akses fragrance.

---

## 5. Database / Index

Menggunakan tabel `suppliers` yang sama dengan parent. Lihat [Database section di parent README](../README.md#5-database--index) untuk full Prisma model.

Index yang relevan untuk fragrance queries:

| Index | Query pattern |
|---|---|
| `[is_fragrance]` | Simple flag filter |
| `[is_fragrance, deleted_at]` | Semua list queries |
| `[is_fragrance, deleted_at, updated_at]` | Sort by `updated_at` (default) |
| `[is_fragrance, deleted_at, name]` | Sort by `name` |
| `[is_fragrance, deleted_at, country]` | Sort by `country` |
| `[is_fragrance, deleted_at, created_at]` | Sort by `created_at` |

### buildCode

Fungsi `buildCode` diduplikasi di `fragrance.service.ts` (SOP S1 — no cross-service import). Scan tabel `suppliers` keseluruhan → code unik secara global antara fragrance dan non-fragrance.

---

## 6. Error Catalog

| HTTP | Message | Trigger |
|---|---|---|
| 400 | "Code supplier sudah digunakan" | P2002 pada `code` |
| 400 | "Nama supplier sudah digunakan" | P2002 pada `name`/`slug` |
| 400 | "Nomor telepon supplier sudah digunakan" | P2002 pada `phone` |
| 400 | "Gagal generate code unik, coba lagi" | P2002 pada `code` saat auto-generate (race) |
| 400 | "Supplier sudah ada di trash" | softDelete saat `deleted_at` sudah terisi |
| 400 | "Supplier tidak ada di trash" | restore saat `deleted_at = null` |
| 404 | "Supplier tidak ditemukan" | Slug tidak ada, sudah deleted, **atau `is_fragrance = false`** |
| 401 | "Token tidak valid atau tidak ditemukan" | No/invalid Bearer token |
| 403 | "Akses ditolak" | Token valid tapi tidak punya `supplier:fragrance:*` perm |

> **Guard note:** Endpoint ini otomatis mengembalikan 404 untuk non-fragrance supplier meskipun slug valid. Ini by design.

---

## 7. Testing

| File | Type | Command |
|---|---|---|
| `src/test/suppliers/fragrance.service.test.ts` | Unit — business logic + is_fragrance guards | `bun test src/test/suppliers/fragrance.service.test.ts` |
| `src/test/suppliers/fragrance.routes.test.ts` | Integration — HTTP + cross-contamination | `bun test src/test/suppliers/fragrance.routes.test.ts` |

Suite names:
- `list` — paginated + trash + `is_fragrance:true` in where clause
- `detail` — found + 404 + non-fragrance slug → 404
- `create` — happy + dup code + dup name + dup phone + `is_fragrance:true` in data
- `update` — partial + 404 + non-fragrance slug → 404
- `softDelete` — happy + already-deleted=400 + 404 + non-fragrance → 404
- `restore` — happy + not-in-trash=400 + 404 + non-fragrance → 404
- `cleanTrash` — happy + empty→`{deleted:0}` + only fragrance deleted
- `exportCsv` — happy (count mock → CSV Buffer) + round-trip CSV parse → all rows valid + `visibleColumns` subset + EXPORT_MAX_ROWS exceeded → 400 (monkey-patch `prisma.supplier.count`)
- `race condition` — 2 parallel creates → 1 success + 1 BadRequestError
- `cross-contamination (RBAC gate)` — non-fragrance slug via `/fragrance/:slug` → 404

Jalankan semua sekaligus:
```bash
bun test src/test/suppliers/
```

---

## 8. Add-Feature Checklist

- [ ] Jika field baru: pertimbangkan apakah berlaku ke parent juga, atau hanya fragrance → pisahkan schema jika berbeda
- [ ] Update re-export di `fragrance.schema.ts` jika parent schema berubah dan fragrance perlu field baru
- [ ] Tambah migrasi Prisma jika ada perubahan model
- [ ] Tambah index baru jika ada kolom baru di `where`/`orderBy`
- [ ] Update unit + integration + cross-contamination tests
- [ ] Update `fragrance/frontend-integration.md`
- [ ] `rtk tsc --noEmit` → 0 error
- [ ] `bun test src/test/suppliers/` → semua hijau
- [ ] Jika `buildCode` format berubah: update **kedua** service (supplier + fragrance)

---

## 9. Cross-references

- **Parent module:** [`docs/application/suppliers/README.md`](../README.md)
- **FE contract:** [`docs/application/suppliers/fragrance/frontend-integration.md`](./frontend-integration.md)
- **Global conventions:** [`docs/CONVENTIONS.md`](../../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../../ERROR_HANDLING.md)
- **Auth & perms:** [`docs/AUTH.md`](../../../AUTH.md)
- **is_fragrance spec:** [`docs/superpowers/specs/2026-07-01-supplier-is-fragrance-design.md`](../../../superpowers/specs/2026-07-01-supplier-is-fragrance-design.md)
- **Import sub-module:** [`docs/application/suppliers/fragrance/import/README.md`](./import/README.md)
- **Import spec:** [`docs/superpowers/specs/2026-07-01-suppliers-import-design.md`](../../../superpowers/specs/2026-07-01-suppliers-import-design.md)
- **Export spec:** [`docs/superpowers/specs/2026-07-01-suppliers-export-design.md`](../../../superpowers/specs/2026-07-01-suppliers-export-design.md)
- **Export plan:** [`docs/superpowers/plans/2026-07-01-suppliers-export.md`](../../../superpowers/plans/2026-07-01-suppliers-export.md)
