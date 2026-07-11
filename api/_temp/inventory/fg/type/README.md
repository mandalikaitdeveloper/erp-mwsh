# Module: Inventory / FG / Type

> **Status:** 🟢 **BE SELESAI & TESTED & di `main`.** schema/service/controller/route + test (FG suite 68/68 hijau, `tsc` clean), ter-mount di `fg.route.ts` via `fgRoute.route("/types", typeRoute)` → live di `/api/app/inventory/fg/types`. Clone 1:1 dari SOP RM Unit. **FE belum** → `frontend-dev-flow`.

**Base path**: `/api/app/inventory/fg/types` (di-mount `fg.route.ts`)
**Source (rencana)**: `api/src/modules/application/inventory/fg/type/`
**Tests (rencana)**: `api/src/test/inventory/fg/type/*.test.ts`
**Prisma model**: `FinishGoodType`

Type = kategori produk jadi (mis. Parfum, Sabun, Lotion). Lookup slug-based. CRUD penuh: list/detail/create/update/delete + bulk-delete. **Hard-delete + FK-guard** (ditolak bila masih dipakai `FinishGood`). Tanpa status/timestamps/trash.

> **Catatan:** FG core sudah inline-create type via `getOrCreateSlug`. Scope ini = CRUD eksplisit atas lookup yang sama. `slug` diturunkan server-side dari `name` (unik). `FinishGoodType` **tidak punya** kolom timestamp/status → response ramping `{ id, name, slug }`. Coexists — penghapusan type yang masih dirujuk FG ditolak 400 (bukan cascade).

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List | `GET /api/app/inventory/fg/types` | search name/slug, sort `name/slug/id` |
| Detail | `GET /api/app/inventory/fg/types/:id` | — |
| Tambah | `POST /api/app/inventory/fg/types` | **201**; slug dari name; nama unik |
| Update | `PUT /api/app/inventory/fg/types/:id` | recompute slug |
| Hapus | `DELETE /api/app/inventory/fg/types/:id` | hard-delete; 400 bila dipakai FG |
| Bulk hapus | `DELETE /api/app/inventory/fg/types/bulk` | `{ ids[] }`; 400 bila ada yang dipakai |

### Out of scope

Status/trash/restore/clean, export/import. Inline-create FG main → tetap via `getOrCreateSlug` (tidak terganggu oleh sub-modul ini).

---

## 2. Arsitektur & Flow

```text
fg.route.ts → fgRoute.route("/types", typeRoute)  (sebelum /:id)
type.route.ts → /bulk sebelum /:id
type.controller.ts → getValidated · logActivity · sendSuccess
type.service.ts → create/update/detail/list/deleteType/bulkDelete
                  slug=normalizeSlug(name); FK-guard finishGood.type_id; P2002→400, P2025→404
→ Prisma/PG
```

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as type.controller
    participant S as typeService
    participant DB as Prisma/PG
    U->>C: DELETE /types/:id
    C->>S: deleteType(id)
    S->>DB: finishGoodType.findUnique({ id })
    alt tidak ditemukan
        S-->>C: ApiError(404, "Tipe tidak ditemukan")
        C-->>U: 404
    end
    S->>DB: finishGood.count({ type_id: id })
    alt count > 0
        S-->>C: ApiError(400, "Tipe masih digunakan oleh Finish Goods")
        C-->>U: 400
    else aman
        S->>DB: finishGoodType.delete({ id })
        C->>DB: logActivity("DELETE", "FG Type #${id}")
        C-->>U: 200 { deleted: 1 }
    end
```

---

## 3. DTO / Schema (SSOT)

**Source (rencana)**: `api/src/modules/application/inventory/fg/type/type.schema.ts`.

```ts
export const RequestFGTypeParamSchema = z.object({
    id: z.coerce.number().int().positive("ID tipe tidak valid"),
});
export type RequestFGTypeParamDTO = z.infer<typeof RequestFGTypeParamSchema>;

export const RequestFGTypeSchema = z.object({
    name: z
        .string({ error: "Nama tipe tidak boleh kosong" })
        .min(1, "Nama tipe tidak boleh kosong")
        .max(100, "Nama tipe maksimal 100 karakter"),
});
export type RequestFGTypeDTO = z.infer<typeof RequestFGTypeSchema>;

export const FG_TYPE_SORT_KEYS = ["name", "slug", "id"] as const;

export const QueryFGTypeSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    sortBy: z.enum(FG_TYPE_SORT_KEYS).default("name").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export type QueryFGTypeDTO = z.infer<typeof QueryFGTypeSchema>;

export const BulkIdsFGTypeSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 tipe harus dipilih"),
});
export type BulkIdsFGTypeDTO = z.infer<typeof BulkIdsFGTypeSchema>;

export const ResponseFGTypeSchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string(),
});
export type ResponseFGTypeDTO = z.infer<typeof ResponseFGTypeSchema>;
```

| Field (Request) | Type | Required | Constraint |
| :--- | :--- | :--- | :--- |
| `name` | `string` | ✅ | `min(1)`, `max(100)`; slug server-side; unik |

> **PUT /:id** = `RequestFGTypeSchema.partial()`; service menolak bila `name` absent (`400 "Nama tipe wajib diisi"`).

---

## 4. Routing

Protected (Bearer) + ACTIVE (gate diwarisi via `fg.route.ts`). **201 create, 200 sisanya.**

| # | Method | Path | Body/Query | Resp (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/inventory/fg/types` | `QueryFGTypeDTO` | `{data,len}` (200) | 400 |
| 2 | POST | `/inventory/fg/types` | `RequestFGTypeDTO` | `ResponseFGTypeDTO` (**201**) | 400 dup |
| 3 | DELETE | `/inventory/fg/types/bulk` | `BulkIdsFGTypeDTO` | `{deleted}` (200) | 400/404 |
| 4 | GET | `/inventory/fg/types/:id` | — | `ResponseFGTypeDTO` (200) | 404 |
| 5 | PUT | `/inventory/fg/types/:id` | `Partial<RequestFGTypeDTO>` | `ResponseFGTypeDTO` (200) | 400/404 |
| 6 | DELETE | `/inventory/fg/types/:id` | — | `{deleted:1}` (200) | 400/404 |

> `/bulk` **sebelum** `/:id`. `fg.route.ts`: `fgRoute.route("/types", typeRoute)` didaftarkan **sebelum** `fgRoute.get("/:id", …)`.

**Header**: `Authorization: Bearer <accessToken>` (wajib semua); `Content-Type: application/json` (endpoint berbody JSON).

---

## 5. Database / Index

Model `FinishGoodType` sudah ada (migrasi `inventory_fg_init`). **Tanpa migration baru.**

```prisma
model FinishGoodType {
  id          Int          @id @default(autoincrement())
  slug        String       @unique @db.VarChar(100)
  name        String       @db.VarChar(100)
  finishGoods FinishGood[]

  @@index([name])
  @@map("finish_good_types")
}
```

FK-guard via `FinishGood.type_id` (nullable; `@@index([type_id])` di `FinishGood`). Delete type yang masih dirujuk → ditolak 400 (bukan cascade).

---

## 6. Error catalog

| HTTP | Message | Trigger |
| :--- | :--- | :--- |
| 400 | `"Validation failed"` + issues | Zod gagal (middleware) |
| 400 | `"Tipe dengan nama tersebut sudah tersedia"` | P2002 (slug/name unik) |
| 400 | `"Nama tipe wajib diisi"` | update tanpa `name` |
| 400 | `"Tipe masih digunakan oleh Finish Goods"` | delete saat `finishGood.count > 0` |
| 400 | `` `Beberapa tipe (${names}) masih digunakan oleh Finish Goods` `` | bulk-delete saat ada yang dipakai |
| 401/403 | auth gate | tanpa Bearer / account non-ACTIVE |
| 404 | `"Tipe tidak ditemukan"` | detail/update/delete id tak ada / P2025 |
| 404 | `"Tidak ada tipe yang cocok dengan id terpilih"` | bulk count 0 |

---

## 7. Testing (rencana)

`api/src/test/inventory/fg/type/{type.service,type.route}.test.ts` — create(201)+slug, dup→400, update recompute slug + 404, detail 404, list search/sort, deleteType aman/in-use→400/404, bulkDelete aman/in-use→400/404, auth gate (401/403). Contract `ResponseFGTypeSchema.safeParse()`.

```bash
cd api && bun test src/test/inventory/fg/type
```

---

## 8. Konfigurasi baru

Tidak ada. `normalizeSlug`, `GetPagination` sudah tersedia di `src/lib/`.

---

## 9. Activity log

Tiap mutasi sukses → `logActivity(c, <LogActivities>, <desc>)`:

| Operasi | `activity` | `description` |
| :--- | :--- | :--- |
| create | `CREATE` | `` `FG Type: ${name}` `` |
| update | `UPDATE` | `` `FG Type #${id}: ${name}` `` |
| deleteType | `DELETE` | `` `FG Type #${id}` `` |
| bulkDelete | `DELETE` | `` `Bulk delete FG Type (${ids.length} items)` `` |

---

## 10. TODO

Checklist implementasi layer-by-layer ada di **[`./TODO.md`](./TODO.md)**.

---

## 11. Referensi silang

- **Frontend integration (kontrak BE→FE):** [`./frontend-integration.md`](./frontend-integration.md)
- **Parent FG scope:** [`../README.md`](../README.md)
- **Module index:** [`../../README.md`](../../README.md)
- **Konvensi global:** [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) · [`../../../../AUTH.md`](../../../../AUTH.md) · [`../../../../DATABASE.md`](../../../../DATABASE.md)
- **Skill:** `backend-dev-flow` · `backend-schema-dto` · `backend-service` · `backend-controller-routes` · `backend-testing`
- **SOP referensi (mirror):** `api/src/modules/application/inventory/rm/unit/` · `api/docs/application/inventory/rm/unit/README.md`
