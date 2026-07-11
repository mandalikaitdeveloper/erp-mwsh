# Module: Inventory / Unit

> **Status:** ✅ **BACKEND IMPLEMENTED.** Kode di `api/src/modules/application/inventory/unit/` + test `api/src/test/inventory/unit/` (11 test pass, `rtk tsc` bersih). Sub-modul peer FG & RM (level `inventory/`), di-mount `inventory.route.ts` via `inventoryRoute.route("/units", unitRoute)`. **FE belum** → `frontend-dev-flow`.

**Base path**: `/api/app/inventory/units` (di-mount `inventory.route.ts`)
**Source**: `api/src/modules/application/inventory/unit/`
**Tests**: `api/src/test/inventory/unit/*.test.ts`
**Prisma model**: `Unit` (shared FG + RM)

Unit = satuan ukur (UOM) yang dipakai bersama oleh `FinishGood` dan `RawMaterial`. Lookup slug-based. CRUD penuh: list/detail/create/update/delete + bulk-delete. **Hard-delete + FK-guard dual-consumer** (ditolak bila masih dipakai FG **atau** RM). Tanpa status/timestamps/trash.

> **Dual consumer:** Model `Unit` di-share antara `FinishGood` dan `RawMaterial`. Delete/bulkDelete cek FK ke **kedua model**: ada FG **atau** RM yang refer → 400. RM core (`inventory/rm/`) & FG core (`inventory/fg/`) sudah inline-create unit via `getOrCreateSlug` saat create/update. Scope ini = CRUD eksplisit. `slug` diturunkan server-side dari `name` (unik). Response ramping `{ id, name, slug }`.

> **(2026-06-05) Sub-modul pindah** dari `inventory/rm/unit/` → `inventory/unit/`. Path lama `/api/app/inventory/units/*` sudah **tidak ada**. FE perlu update URL.

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List | `GET /api/app/inventory/units` | search name/slug, sort `name/slug/id` |
| Detail | `GET /api/app/inventory/units/:id` | — |
| Tambah | `POST /api/app/inventory/units` | **201**; slug dari name; nama unik |
| Update | `PUT /api/app/inventory/units/:id` | recompute slug |
| Hapus | `DELETE /api/app/inventory/units/:id` | hard-delete; 400 bila dipakai RM |
| Bulk hapus | `DELETE /api/app/inventory/units/bulk` | `{ ids[] }`; 400 bila ada yang dipakai |

### Out of scope
Status/trash/restore/clean, export/import. Pengelolaan harga supplier → scope [RM](../README.md) / [Supplier](../supplier/README.md).

---

## 2. Arsitektur & Flow

```text
rm.route.ts → rmRoute.route("/units", unitRoute)  (sebelum /:id)
unit.route.ts → /bulk sebelum /:id
unit.controller.ts → getValidated · logActivity · sendSuccess
unit.service.ts → create/update/detail/list/deleteUnit/bulkDelete
                  slug=normalizeSlug(name); FK-guard rawMaterial.unit_id; P2002→400, P2025→404
→ Prisma/PG
```

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as unit.controller
    participant S as unitService
    participant DB as Prisma/PG
    U->>C: DELETE /units/:id
    C->>S: deleteUnit(id)
    S->>DB: rawMaterial.count({ unit_id: id })
    alt count > 0
        S-->>C: ApiError(400, "Satuan masih digunakan oleh beberapa Raw Material")
        C-->>U: 400
    else aman
        S->>DB: unitRawMaterial.delete({ id })
        C->>DB: logActivity("DELETE", "Unit #{id}")
        C-->>U: 200 { deleted: 1 }
    end
```

---

## 3. DTO / Schema (SSOT)

**Source (rencana)**: `api/src/modules/application/inventory/rm/unit/unit.schema.ts`.

```ts
export const RequestUnitParamSchema = z.object({
    id: z.coerce.number().int().positive("ID unit tidak valid"),
});

export const RequestUnitSchema = z.object({
    name: z
        .string({ error: "Nama unit tidak boleh kosong" })
        .min(1, "Nama unit tidak boleh kosong")
        .max(100, "Nama unit maksimal 100 karakter"),
});
export type RequestUnitDTO = z.infer<typeof RequestUnitSchema>;

export const QueryUnitSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    sortBy: z.enum(["name", "slug", "id"]).default("name").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export type QueryUnitDTO = z.infer<typeof QueryUnitSchema>;

export const BulkIdsUnitSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 unit harus dipilih"),
});
export type BulkIdsUnitDTO = z.infer<typeof BulkIdsUnitSchema>;

export const ResponseUnitSchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string(),
});
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;
```

| Field (Request) | Type | Required | Constraint |
| :--- | :--- | :--- | :--- |
| `name` | `string` | ✅ | `min(1)`, `max(100)`; slug server-side; unik |

> **PUT /:id** = `RequestUnitSchema.partial()`; service menolak bila `name` absent (`400 "Nama unit wajib diisi"`).

---

## 4. Routing

Protected (Bearer) + ACTIVE (gate diwarisi via `rm.route.ts`). **201 create, 200 sisanya.**

| # | Method | Path | Body/Query | Resp (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/inventory/units` | `QueryUnitDTO` | `{data,len}` (200) | 400 |
| 2 | POST | `/inventory/units` | `RequestUnitDTO` | `ResponseUnitDTO` (**201**) | 400 dup |
| 3 | DELETE | `/inventory/units/bulk` | `BulkIdsUnitDTO` | `{deleted}` (200) | 400/404 |
| 4 | GET | `/inventory/units/:id` | — | `ResponseUnitDTO` (200) | 404 |
| 5 | PUT | `/inventory/units/:id` | `Partial<RequestUnitDTO>` | `ResponseUnitDTO` (200) | 400/404 |
| 6 | DELETE | `/inventory/units/:id` | — | `{deleted:1}` (200) | 400/404 |

> `/bulk` **sebelum** `/:id`. `rm.route.ts`: `rmRoute.route("/units", unitRoute)` sebelum `rmRoute.get("/:id", …)`.

---

## 5. Database / Index

```prisma
model Unit {
  id            Int           @id @default(autoincrement())
  slug          String        @unique @db.VarChar(100)
  name          String        @db.VarChar(100)
  raw_materials RawMaterial[]
  finish_goods  FinishGood[]

  @@index([name])
  @@map("units")
}
```
Migration sejarah: `inventory_rm_init` (table), kemudian merge ke shared `units` (FG+RM dual-consumer), terakhir `rm_unit_nullable_setnull` (2026-06-05 — RM.unit_id Int → Int?, FK SetNull). FK-guard di service cek `raw_materials: { some: {} }` **dan** `finish_goods: { some: {} }`; DB-level `onDelete: SetNull` jadi safety net.

---

## 6. Error catalog

| HTTP | Message | Trigger |
| :--- | :--- | :--- |
| 400 | `"Validation failed"` + issues | Zod gagal |
| 400 | `"Unit dengan nama tersebut sudah tersedia"` | P2002 (slug unik) |
| 400 | `"Nama unit wajib diisi"` | update tanpa `name` |
| 400 | `"Satuan masih digunakan oleh beberapa Raw Material"` | delete saat dipakai RM |
| 400 | `` `Beberapa unit (${names}) masih digunakan oleh Raw Material` `` | bulk-delete saat ada yang dipakai |
| 401/403 | auth gate | tanpa Bearer / non-ACTIVE |
| 404 | `"Unit tidak ditemukan"` | detail/update/delete id tak ada / P2025 |
| 404 | `"Tidak ada unit yang cocok dengan id terpilih"` | bulk count 0 |

---

## 7. Testing (rencana)

`api/src/test/inventory/rm/unit/{unit.service,unit.route}.test.ts` — create(201)+slug, dup→400, update recompute slug + 404, detail 404, list search/sort, delete aman/in-use→400/404, bulk aman/in-use→400/404, auth gate. Contract `ResponseUnitSchema.safeParse()`.

```bash
cd api && bun test src/test/inventory/rm/unit
```

## 8. Konfigurasi baru
Tidak ada.

## 9. Activity log

| Operasi | activity | description |
| :--- | :--- | :--- |
| create | `CREATE` | `` `Unit: ${name}` `` |
| update | `UPDATE` | `` `Unit #${id}: ${name}` `` |
| deleteUnit | `DELETE` | `` `Unit #${id}` `` |
| bulkDelete | `DELETE` | `` `Bulk delete Unit (${ids.length} items)` `` |

## 10. TODO
Lihat **[`./TODO.md`](./TODO.md)**.

## 11. Referensi silang
[`./frontend-integration.md`](./frontend-integration.md) · parent [RM](../README.md) · [Supplier](../supplier/README.md) · [module index](../../README.md) · global [`CONVENTIONS`](../../../../CONVENTIONS.md)/[`ERROR_HANDLING`](../../../../ERROR_HANDLING.md)/[`AUTH`](../../../../AUTH.md). Referensi porting: `api_temp/.../rm/unit/`.
</content>
