# Module: Inventory / RM / Category

> **Status:** ✅ **BACKEND IMPLEMENTED.** Kode di `api/src/modules/application/inventory/rm/category/` + test `api/src/test/inventory/rm/category/` (hijau, `rtk tsc` bersih). Sub-modul dari [RM](../README.md), di-mount `rm.route.ts` via `rmRoute.route("/categories", categoryRoute)`. Adaptasi dari `api_temp/.../rm/category/` ke konvensi `api/` (fungsi terekspor, `validate`/`getValidated`, `logActivity`). **FE belum** → `frontend-dev-flow`.

**Base path**: `/api/app/inventory/rm/categories` (di-mount `rm.route.ts`)
**Source (rencana)**: `api/src/modules/application/inventory/rm/category/`
**Tests (rencana)**: `api/src/test/inventory/rm/category/*.test.ts`
**Prisma model**: `RawMatCategories`

Category = kategori bahan baku (mis. Fragrance Oil, Packaging). Lookup slug-based + timestamps. CRUD penuh: list/detail/create/update/delete + bulk-delete. **Hard-delete + FK-guard**.

> **Catatan khusus:**
> 1. **Kolom `status` DIBUANG.** Berbeda dari `api_temp` (yang punya `status STATUS` + endpoint `changeStatus`). Di `api`, `RawMatCategories` jadi pure lookup (enum `STATUS` dipakai akun, dihindari). Jadi **tidak ada** `status` di request/response/query **maupun** endpoint `PATCH /:id/status`.
> 2. RM core inline-create category via `getOrCreateSlug`. Scope ini = CRUD eksplisit. `slug` server-side dari `name` (unik).
> 3. Response menyertakan `created_at`/`updated_at` (model punya timestamps; beda dari Unit yang ramping).

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List | `GET /api/app/inventory/rm/categories` | search name/slug, sort `name/created_at/updated_at` |
| Detail | `GET /api/app/inventory/rm/categories/:id` | — |
| Tambah | `POST /api/app/inventory/rm/categories` | **201**; slug dari name; nama unik |
| Update | `PUT /api/app/inventory/rm/categories/:id` | recompute slug |
| Hapus | `DELETE /api/app/inventory/rm/categories/:id` | hard-delete; 400 bila dipakai RM |
| Bulk hapus | `DELETE /api/app/inventory/rm/categories/bulk` | `{ ids[] }`; 400 bila ada yang dipakai |

### Out of scope
Status/`changeStatus` (kolom dibuang), trash/restore/clean, export/import.

---

## 2. Arsitektur & Flow

```text
rm.route.ts → rmRoute.route("/categories", categoryRoute)  (sebelum /:id)
category.route.ts → /bulk sebelum /:id
category.controller.ts → getValidated · logActivity · sendSuccess
category.service.ts → create/update/detail/list/deleteCategory/bulkDelete
                      slug=normalizeSlug(name); FK-guard rawMaterial.raw_mat_categories_id; P2002→400, P2025→404
→ Prisma/PG
```

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as category.controller
    participant S as categoryService
    participant DB as Prisma/PG
    U->>C: DELETE /categories/:id
    C->>S: deleteCategory(id)
    S->>DB: rawMaterial.count({ raw_mat_categories_id: id })
    alt count > 0
        S-->>C: ApiError(400, "Category masih digunakan oleh beberapa Raw Material")
        C-->>U: 400
    else aman
        S->>DB: rawMatCategories.delete({ id })
        C->>DB: logActivity("DELETE", "Category #{id}")
        C-->>U: 200 { deleted: 1 }
    end
```

---

## 3. DTO / Schema (SSOT)

**Source (rencana)**: `api/src/modules/application/inventory/rm/category/category.schema.ts`.

```ts
export const RequestCategoryParamSchema = z.object({
    id: z.coerce.number().int().positive("ID category tidak valid"),
});

export const RequestCategorySchema = z.object({
    name: z
        .string({ error: "Nama category tidak boleh kosong" })
        .min(2, "Nama category minimal 2 karakter")
        .max(255, "Nama category maksimal 255 karakter"),
});
export type RequestCategoryDTO = z.infer<typeof RequestCategorySchema>;

export const QueryCategorySchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    sortBy: z.enum(["name", "created_at", "updated_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryCategoryDTO = z.infer<typeof QueryCategorySchema>;

export const BulkIdsCategorySchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 category harus dipilih"),
});
export type BulkIdsCategoryDTO = z.infer<typeof BulkIdsCategorySchema>;

export const ResponseCategorySchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseCategoryDTO = z.infer<typeof ResponseCategorySchema>;
```

| Field (Request) | Type | Required | Constraint |
| :--- | :--- | :--- | :--- |
| `name` | `string` | ✅ | `min(2)`, `max(255)`; slug server-side; unik |

> **PUT /:id** = `RequestCategorySchema.partial()`; service menolak bila `name` absent (`400 "Nama category wajib diisi"`). **`status` tidak ada** (dibuang).

---

## 4. Routing

Protected (Bearer) + ACTIVE. **201 create, 200 sisanya.** Tidak ada `PATCH /:id/status`.

| # | Method | Path | Body/Query | Resp (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/inventory/rm/categories` | `QueryCategoryDTO` | `{data,len}` (200) | 400 |
| 2 | POST | `/inventory/rm/categories` | `RequestCategoryDTO` | `ResponseCategoryDTO` (**201**) | 400 dup |
| 3 | DELETE | `/inventory/rm/categories/bulk` | `BulkIdsCategoryDTO` | `{deleted}` (200) | 400/404 |
| 4 | GET | `/inventory/rm/categories/:id` | — | `ResponseCategoryDTO` (200) | 404 |
| 5 | PUT | `/inventory/rm/categories/:id` | `Partial<RequestCategoryDTO>` | `ResponseCategoryDTO` (200) | 400/404 |
| 6 | DELETE | `/inventory/rm/categories/:id` | — | `{deleted:1}` (200) | 400/404 |

> `/bulk` **sebelum** `/:id`. `rm.route.ts`: `rmRoute.route("/categories", categoryRoute)` sebelum `/:id`.

---

## 5. Database / Index

```prisma
model RawMatCategories {
  id         Int           @id @default(autoincrement())
  name       String        @db.VarChar(255)
  slug       String        @unique @db.VarChar(255)
  created_at DateTime      @default(now())
  updated_at DateTime      @updatedAt
  raw_mat    RawMaterial[]

  @@index([name])
  @@index([updated_at])
  @@map("raw_mat_categories")
}
```
Sudah ter-migrate (`inventory_rm_init`), **tanpa kolom `status`**. **Tanpa migration baru.** FK-guard via `RawMaterial @@index([raw_mat_categories_id])`.

---

## 6. Error catalog

| HTTP | Message | Trigger |
| :--- | :--- | :--- |
| 400 | `"Validation failed"` + issues | Zod gagal |
| 400 | `"Category dengan nama tersebut sudah tersedia"` | P2002 (slug unik) |
| 400 | `"Nama category wajib diisi"` | update tanpa `name` |
| 400 | `"Category masih digunakan oleh beberapa Raw Material"` | delete saat dipakai RM |
| 400 | `` `Beberapa category (${names}) masih digunakan oleh Raw Material` `` | bulk-delete saat ada yang dipakai |
| 401/403 | auth gate | tanpa Bearer / non-ACTIVE |
| 404 | `"Category tidak ditemukan"` | detail/update/delete id tak ada / P2025 |
| 404 | `"Tidak ada category yang cocok dengan id terpilih"` | bulk count 0 |

---

## 7. Testing (rencana)

`api/src/test/inventory/rm/category/{category.service,category.route}.test.ts` — create(201)+slug, dup→400, update recompute slug + 404, detail 404, list search/sort, delete aman/in-use→400/404, bulk aman/in-use→400/404, auth gate. Contract `ResponseCategorySchema.safeParse()`.

```bash
cd api && bun test src/test/inventory/rm/category
```

## 8. Konfigurasi baru
Tidak ada.

## 9. Activity log

| Operasi | activity | description |
| :--- | :--- | :--- |
| create | `CREATE` | `` `Category: ${name}` `` |
| update | `UPDATE` | `` `Category #${id}: ${name}` `` |
| deleteCategory | `DELETE` | `` `Category #${id}` `` |
| bulkDelete | `DELETE` | `` `Bulk delete Category (${ids.length} items)` `` |

## 10. TODO
Lihat **[`./TODO.md`](./TODO.md)**.

## 11. Referensi silang
[`./frontend-integration.md`](./frontend-integration.md) · parent [RM](../README.md) · [Unit](../unit/README.md) · [Supplier](../supplier/README.md) · [module index](../../README.md) · global [`CONVENTIONS`](../../../../CONVENTIONS.md)/[`ERROR_HANDLING`](../../../../ERROR_HANDLING.md)/[`AUTH`](../../../../AUTH.md). Referensi porting: `api_temp/.../rm/category/`.
</content>
