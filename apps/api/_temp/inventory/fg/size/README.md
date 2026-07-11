# Module: Inventory / FG / Size

> **Status:** 🟢 **BE SELESAI & TESTED & di `main`.** schema/service/controller/route + test (FG suite 68/68 hijau, `tsc` clean), ter-mount di `fg.route.ts` via `fgRoute.route("/sizes", sizeRoute)` (sebelum `/:id`) → live di `/api/app/inventory/fg/sizes`. Clone SOP RM Unit (minus slug). **FE belum** → `frontend-dev-flow`.

**Base path**: `/api/app/inventory/fg/sizes` (di-mount `fg.route.ts`)
**Source (rencana)**: `api/src/modules/application/inventory/fg/size/`
**Tests (rencana)**: `api/src/test/inventory/fg/size/*.test.ts`
**Prisma model**: `FinishGoodSize` (`id`, `size: Int @unique`)

Size = ukuran produk jadi dalam satuan ML (mis. `60`, `100`, `250`). Lookup numerik sederhana — **tidak ada** `name` atau `slug`. CRUD penuh: list/detail/create/update/delete + bulk-delete. **Hard-delete + FK-guard** (ditolak 400 bila masih dipakai `FinishGood`). Tanpa status/timestamps/trash.

> **Catatan penting (baca sebelum integrasi):**
> 1. **`size` adalah integer murni (ML), bukan string.** Format `"60 ML"` untuk tampilan UI hanya ada di **FG main module** (`formatSize()`). Sub-modul ini menyimpan/mengembalikan angka mentah (`number`).
> 2. **Koeksistensi dengan inline-create.** FG main module memiliki `getOrCreateSize(tx, sizeMl)` yang otomatis membuat baris `FinishGoodSize`. Sub-modul ini = CRUD eksplisit untuk pengelolaan lookup (lihat, ubah, hapus ukuran). Keduanya menyentuh tabel yang sama — tidak konflik selama FK-guard dijaga.
> 3. **NO search/text filter.** List numerik kecil; cukup sort + paginate.

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List | `GET /api/app/inventory/fg/sizes` | sort `size/id`; **tanpa `search`** (numerik, list kecil) |
| Detail | `GET /api/app/inventory/fg/sizes/:id` | — |
| Tambah | `POST /api/app/inventory/fg/sizes` | **201**; `size` unik (P2002) |
| Update | `PUT /api/app/inventory/fg/sizes/:id` | `size` wajib diisi |
| Hapus | `DELETE /api/app/inventory/fg/sizes/:id` | hard-delete; 400 bila dipakai FG |
| Bulk hapus | `DELETE /api/app/inventory/fg/sizes/bulk` | `{ ids[] }`; 400 bila ada yang dipakai |

### Out of scope

Status/trash/restore/clean, export/import, format tampilan (bukan tanggung jawab sub-modul ini). Format `"60 ML"` → FG main module.

---

## 2. Arsitektur & Flow

```text
fg.route.ts → fgRoute.route("/sizes", sizeRoute)  (sebelum /:id)
size.route.ts → /bulk sebelum /:id
size.controller.ts → getValidated · logActivity · sendSuccess
size.service.ts → create/update/detail/list/deleteSize/bulkDelete
                  FK-guard finishGood.size_id; P2002→400 dup, P2025→404
→ Prisma/PG
```

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as size.controller
    participant S as sizeService
    participant DB as Prisma/PG
    U->>C: DELETE /sizes/:id
    C->>S: deleteSize(id)
    S->>DB: finishGoodSize.findUnique({ id }) → 404 bila tidak ada
    S->>DB: finishGood.count({ where: { size_id: id } })
    alt count > 0
        S-->>C: ApiError(400, "Ukuran masih digunakan oleh Finish Goods")
        C-->>U: 400
    else aman
        S->>DB: finishGoodSize.delete({ id })
        C->>DB: logActivity("DELETE", "FG Size #${id}")
        C-->>U: 200 { deleted: 1 }
    end
```

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as size.controller
    participant S as sizeService
    participant DB as Prisma/PG
    U->>C: DELETE /sizes/bulk { ids[] }
    C->>S: bulkDelete(ids)
    S->>DB: finishGoodSize.findMany({ id:{ in:ids }, finish_goods:{ some:{} } })
    alt inUse.length > 0
        S-->>C: ApiError(400, "Beberapa ukuran (60, 100) masih digunakan oleh Finish Goods")
        C-->>U: 400
    else aman
        S->>DB: finishGoodSize.deleteMany({ id:{ in:ids } })
        alt count === 0
            S-->>C: ApiError(404, "Tidak ada ukuran yang cocok dengan id terpilih")
        else
            C-->>U: 200 { deleted: count }
        end
    end
```

---

## 3. DTO / Schema (SSOT)

**Source (rencana)**: `api/src/modules/application/inventory/fg/size/size.schema.ts`. Semua DTO via `z.infer`. **FE wajib mirror 1:1** — lihat [`./frontend-integration.md`](./frontend-integration.md).

### 3.1 Schema Zod (verbatim rencana)

```ts
import { z } from "zod";

export const RequestFGSizeParamSchema = z.object({
    id: z.coerce.number().int().positive("ID ukuran tidak valid"),
});
export type RequestFGSizeParamDTO = z.infer<typeof RequestFGSizeParamSchema>;

export const RequestFGSizeSchema = z.object({
    size: z
        .coerce.number({ error: "Ukuran tidak boleh kosong" })
        .int()
        .min(1, "Ukuran minimal 1"),
});
export type RequestFGSizeDTO = z.infer<typeof RequestFGSizeSchema>;

export const FG_SIZE_SORT_KEYS = ["size", "id"] as const;

export const QueryFGSizeSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(FG_SIZE_SORT_KEYS).default("size").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export type QueryFGSizeDTO = z.infer<typeof QueryFGSizeSchema>;

export const BulkIdsFGSizeSchema = z.object({
    ids: z
        .array(z.number().int().positive())
        .min(1, "Minimal 1 ukuran harus dipilih"),
});
export type BulkIdsFGSizeDTO = z.infer<typeof BulkIdsFGSizeSchema>;

export const ResponseFGSizeSchema = z.object({
    id: z.number(),
    size: z.number(), // integer mentah (ML); "60 ML" hanya di FG main module
});
export type ResponseFGSizeDTO = z.infer<typeof ResponseFGSizeSchema>;
```

### 3.2 Tabel field

| Field (Request) | Type | Required | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `size` | `number` | ✅ | coerce, `int`, `min(1)` | nilai ML; unik (`@unique`); tanpa transformasi server-side |

| Field (Response) | Type | Catatan |
| :--- | :--- | :--- |
| `id` | `number` | PK autoincrement |
| `size` | `number` | integer mentah — format `"60 ML"` **HANYA** di FG main module |

> **PUT /:id** = `RequestFGSizeSchema.partial()`; service menolak bila `size` absent → `ApiError(400, "Ukuran wajib diisi")`.

---

## 4. Routing

Protected (Bearer) + ACTIVE (gate diwarisi via `fg.route.ts` → `inventory.route.ts`). **201 create, 200 sisanya.**

| # | Method | Path | Body / Query | Resp (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/inventory/fg/sizes` | `QueryFGSizeDTO` | `{ data: ResponseFGSizeDTO[], len }` (200) | 400 |
| 2 | POST | `/inventory/fg/sizes` | `RequestFGSizeDTO` | `ResponseFGSizeDTO` (**201**) | 400 dup |
| 3 | DELETE | `/inventory/fg/sizes/bulk` | `BulkIdsFGSizeDTO` | `{ deleted }` (200) | 400 in-use / 404 |
| 4 | GET | `/inventory/fg/sizes/:id` | — | `ResponseFGSizeDTO` (200) | 404 |
| 5 | PUT | `/inventory/fg/sizes/:id` | `Partial<RequestFGSizeDTO>` | `ResponseFGSizeDTO` (200) | 400 / 404 |
| 6 | DELETE | `/inventory/fg/sizes/:id` | — | `{ deleted: 1 }` (200) | 400 in-use / 404 |

> **Urutan registrasi Hono (wajib):** `DELETE /bulk` **sebelum** `GET /:id`/`PUT /:id`/`DELETE /:id`. Mount di `fg.route.ts`: `fgRoute.route("/sizes", sizeRoute)` **sebelum** `fgRoute.get("/:id", …)`.

**Header klien:** `Authorization: Bearer <accessToken>` (wajib semua); `Content-Type: application/json` (endpoint berbody JSON).

---

## 5. Database / Index

Model `FinishGoodSize` sudah ada (`inventory_fg_init`) — **tidak perlu migration baru**:

```prisma
model FinishGoodSize {
  id          Int          @id @default(autoincrement())
  size        Int          @unique
  finishGoods FinishGood[]

  @@map("finish_good_sizes")
}
```

FK-guard via relasi `FinishGood.size_id` (lihat `@@index([size_id])` di `FinishGood`). Tabel kecil — tidak butuh index tambahan.

---

## 6. Error catalog

| HTTP | Message | Trigger |
| :--- | :--- | :--- |
| 400 | `"Validation failed"` + `details.issues[]` | Body/query gagal Zod (middleware) |
| 400 | `"Ukuran tersebut sudah tersedia"` | P2002 — `size` duplikat |
| 400 | `"Ukuran wajib diisi"` | PUT /:id tanpa field `size` |
| 400 | `"Ukuran masih digunakan oleh Finish Goods"` | `deleteSize` saat dipakai ≥1 FG |
| 400 | `` `Beberapa ukuran (${sizes.join(", ")}) masih digunakan oleh Finish Goods` `` | `bulkDelete` saat ada yang dipakai |
| 401 | `"Bearer token required"` / `"Invalid or expired access token"` | `authMiddleware` |
| 403 | `"Account is not active"` | account bukan `ACTIVE` |
| 404 | `"Ukuran tidak ditemukan"` | detail/update/delete id tak ada / P2025 |
| 404 | `"Tidak ada ukuran yang cocok dengan id terpilih"` | bulkDelete count 0 |

---

## 7. Testing (rencana)

`api/src/test/inventory/fg/size/{size.service,size.route}.test.ts` — mock global di `src/test/setup.ts` (prisma/redis/logger). Pakai `bun test`.

**Cakupan minimum:**
- `create`: happy (201) + duplikat `size` → 400.
- `update`: field `size` wajib (400); 404 bila id tak ada; duplikat → 400.
- `detail`: happy; 404.
- `list`: sort by `size`/`id`, pagination; **tanpa search**.
- `deleteSize`: aman → `{deleted:1}`; in-use → 400; 404.
- `bulkDelete`: aman; ada yang in-use → 400 (sebut nilai ML); count 0 → 404.
- Auth gate: tanpa Bearer → 401; non-ACTIVE → 403.
- Contract test: `ResponseFGSizeSchema.safeParse(response)` lolos.

```bash
cd api && bun test src/test/inventory/fg/size
```

---

## 8. Konfigurasi baru

Tidak ada — model dan migration sudah ada, tidak ada dep baru.

---

## 9. Activity log

Tiap mutasi sukses → `logActivity(c, <LogActivities>, <desc>)`:

| Operasi | `activity` | `description` |
| :--- | :--- | :--- |
| create | `CREATE` | `` `FG Size: ${size}` `` |
| update | `UPDATE` | `` `FG Size #${id}: ${size}` `` |
| deleteSize | `DELETE` | `` `FG Size #${id}` `` |
| bulkDelete | `DELETE` | `` `Bulk delete FG Size (${ids.length} items)` `` |

---

## 10. TODO

Lihat **[`./TODO.md`](./TODO.md)**.

---

## 11. Referensi silang

- **Frontend integration (kontrak BE→FE):** [`./frontend-integration.md`](./frontend-integration.md)
- **FG parent (scope utama):** [`../README.md`](../README.md)
- **FG Type (sub-modul serupa):** [`../type/README.md`](../type/README.md)
- **RM Unit (template SOP):** `api/docs/application/inventory/rm/unit/README.md`
- **Konvensi global:** [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · `../../../../ERROR_HANDLING.md` · `../../../../AUTH.md`
- **Skill:** `backend-dev-flow` (`backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`), `module-documentation`.
