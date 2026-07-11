# Warehouse — Frontend Integration (Kontrak BE→FE)

> **Status FE:** TBD. Dokumen ini = kontrak yang **wajib di-mirror 1:1** oleh `frontend-dev-flow` saat membuat feature folder `app/src/features/warehouse/`. Source of truth backend: [`./README.md`](./README.md).
> **Base path:** `/api/app/warehouse` (top-level, **sibling** dari `inventory`).
> **Auth:** Bearer + `requireActive` (warisi via `app.routes.ts`); handled otomatis oleh `apiFetch` ([`memory: frontend-transport-apifetch`]).

---

## A. Struktur folder FE (rekomendasi)

```text
app/src/features/warehouse/
├── warehouse.schema.ts          # mirror Zod (Request/Response/Query/BulkIds + DTO)
├── warehouse.service.ts         # fungsi terekspor SSR-safe (apiFetch)
├── warehouse.queries.ts         # queryOptions factory (queryKey + queryFn)
└── hooks/
    ├── use-warehouse.ts         # READ — list/detail wrapper queries
    ├── use-warehouse-form.ts    # WRITE — create/update mutation + handleApiFormError
    └── use-warehouse-action.ts  # ACTION — delete/restore/bulk/clean mutations

app/src/app/(application)/warehouse/
├── route.tsx                    # createFileRoute + loader (ensureQueryData)
└── -components/                 # table, dialog, badge — leaf-prefix `-`
```

> Karena warehouse top-level, route file di `app/src/app/(application)/warehouse/` (bukan `(application)/inventory/warehouse/`).

---

## B. Schema mirror (`warehouse.schema.ts`)

**Wajib mirror 1:1 dari `api/src/modules/application/warehouse/warehouse.schema.ts`.** Pakai `z.input` di form (sebelum coerce); `z.infer` di response/internal.

```ts
import { z } from "zod";
import { STATUS } from "@/shared/types";

// Mirror WarehouseType (Prisma enum). Jangan literal — re-derive dari shared.
// Karena enum kecil (2 nilai) BOLEH ditulis ulang sebagai const di shared/types,
// tapi WAJIB satu source utk seluruh app.
export const WarehouseType = ["FINISH_GOODS", "RAW_MATERIAL"] as const;
export type WarehouseTypeT = (typeof WarehouseType)[number];

export const RequestWarehouseSchema = z.object({
    code: z.string({ error: "Kode gudang tidak boleh kosong" })
        .max(50, "Kode gudang maksimal 50 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z.string({ error: "Nama gudang tidak boleh kosong" })
        .min(2, "Nama gudang minimal 2 karakter")
        .max(100, "Nama gudang maksimal 100 karakter"),
    type: z.enum(WarehouseType).default("FINISH_GOODS"),
});
export type RequestWarehouseDTO = z.input<typeof RequestWarehouseSchema>;   // form input
export type RequestWarehouseOutput = z.infer<typeof RequestWarehouseSchema>; // service input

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

export const WAREHOUSE_SORT_KEYS = ["code", "name", "type", "created_at", "updated_at"] as const;
export const QueryWarehouseSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    type: z.enum(WarehouseType).optional(),
    trash: z.preprocess((v) => (typeof v === "string" ? v === "true" : v), z.boolean()).default(false).optional(),
    sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryWarehouseDTO = z.infer<typeof QueryWarehouseSchema>;

export const BulkIdsWarehouseSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 gudang harus dipilih"),
});
export type BulkIdsWarehouseDTO = z.infer<typeof BulkIdsWarehouseSchema>;
```

---

## C. Service mirror (`warehouse.service.ts`)

Fungsi terekspor (bukan class). Semua route ke endpoint `/api/app/warehouse/...` via `apiFetch` ([`@/lib/api`]). Return type **eksplisit pakai DTO**.

```ts
import { apiFetch } from "@/lib/api";
import type { ResponseWarehouseDTO, QueryWarehouseDTO, RequestWarehouseDTO, BulkIdsWarehouseDTO } from "./warehouse.schema";

const BASE = "/api/app/warehouse";

export async function list(query: QueryWarehouseDTO): Promise<{ data: ResponseWarehouseDTO[]; len: number }> {
    return apiFetch(BASE, { query });
}
export async function detail(id: number): Promise<ResponseWarehouseDTO> {
    return apiFetch(`${BASE}/${id}`);
}
export async function create(body: RequestWarehouseDTO): Promise<ResponseWarehouseDTO> {
    return apiFetch(BASE, { method: "POST", body });
}
export async function update(id: number, body: Partial<RequestWarehouseDTO>): Promise<ResponseWarehouseDTO> {
    return apiFetch(`${BASE}/${id}`, { method: "PUT", body });
}
export async function softDelete(id: number): Promise<void> {
    return apiFetch(`${BASE}/${id}`, { method: "DELETE" });
}
export async function bulkDelete(ids: BulkIdsWarehouseDTO["ids"]): Promise<{ affected: number }> {
    return apiFetch(`${BASE}/bulk`, { method: "DELETE", body: { ids } });
}
export async function restore(id: number): Promise<void> {
    return apiFetch(`${BASE}/restore/${id}`, { method: "PATCH" });
}
export async function forceDelete(id: number): Promise<void> {
    return apiFetch(`${BASE}/force/${id}`, { method: "DELETE" });
}
export async function bulkForceDelete(ids: BulkIdsWarehouseDTO["ids"]): Promise<{ deleted: number }> {
    return apiFetch(`${BASE}/bulk/force`, { method: "DELETE", body: { ids } });
}
export async function clean(): Promise<{ deleted: number }> {
    return apiFetch(`${BASE}/clean`, { method: "DELETE" });
}
```

> **Tanpa CSRF.** Auth Bearer PASETO + 401-refresh handled di `apiFetch`. Error = `ApiClientError`; form error pakai `handleApiFormError(err, form)` di komponen (bukan di hook).

---

## D. queryKey & cache invalidation

Konvensi queryKey global: `["warehouse", scope, ...params]`.

| Scope | queryKey | queryFn |
| :--- | :--- | :--- |
| List | `["warehouse", "list", query]` | `list(query)` |
| Detail | `["warehouse", "detail", id]` | `detail(id)` |

**Invalidate setelah mutation:**

| Mutation | Invalidate |
| :--- | :--- |
| `create` / `update` / `softDelete` / `restore` / `forceDelete` | `["warehouse"]` (semua subtree) |
| `bulkDelete` / `bulkForceDelete` / `clean` | `["warehouse"]` |

---

## E. Status code mapping (FE expectation)

| Action | Sukses | Error utama |
| :--- | :--- | :--- |
| Create | `201` | `400` dup code → tampil di field `code` via `handleApiFormError` |
| Update | `200` | `400` dup code / `404` not found |
| List / Detail | `200` | `400` validasi query / `404` (detail only) |
| Soft delete (`DELETE /:id`) | `200` | `400` sudah ter-trash / `404` / **v2** `400` warehouse jadi supply outlet (pesan listing outlet code) |
| Restore (`PATCH /restore/:id`) | `200` | `400` tidak ter-trash / `404` |
| Force (`DELETE /force/:id`) | `200` | `400` belum ter-trash / `404` |
| Bulk soft (`DELETE /bulk`) | `200` | `400` ids kosong / `404` count 0 / **v2** `400` ada warehouse yg jadi supply outlet (pesan agregat per id) |
| Bulk force (`DELETE /bulk/force`) | `200` | `400` ids kosong / `404` count 0 |
| Clean (`DELETE /clean`) | `200` | `400` trash kosong |

---

## F. UI catatan (Gold/Zinc design system)

- **Badge `type`**: `FINISH_GOODS` → varian Gold; `RAW_MATERIAL` → varian Zinc. Konsisten lintas modul (FG/RM).
- **Trash view**: tombol toggle `Trash` di toolbar table → set `?trash=true`. Action di trash row: **Restore** + **Force Delete**. Action di list normal: **Edit** + **Soft Delete**.
- **Clean trash**: tombol terpisah di toolbar trash view (destructive, konfirmasi dialog). Disable kalau `len === 0`.
- **Form**: `code` input dengan helper "tanpa spasi, pakai `_`"; auto-lowercase optional (BE tidak coerce — kirim apa adanya).
- **Delete guard modal (v2)**: kalau BE balik 400 dengan pesan "Warehouse masih dipakai X outlet sebagai supply ...", tampilkan modal informatif: list outlet code yg conflict + tombol "Edit outlet ..." (link langsung ke `/outlet/:id/edit` per code). User wajib detach supply di outlet dulu sebelum bisa soft-delete warehouse.

> Detail design lihat skill `frontend-ui-design` dan dokumen `UI_DESIGN_GUIDE.md`.

---

## G. Contract test (wajib di FE)

```ts
import { ResponseWarehouseSchema } from "@/features/warehouse/warehouse.schema";
// di test FE setelah mock response:
expect(ResponseWarehouseSchema.safeParse(actualResponse).success).toBe(true);
```

Gate ini menjaga BE→FE drift. Bila gagal, salah satu sisi (BE schema atau FE mirror) tidak sinkron — perbaiki sebelum merge.

---

## H. Referensi silang

- **BE source of truth:** [`./README.md`](./README.md)
- **Konvensi global:** [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md)
- **Skill FE:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`.
