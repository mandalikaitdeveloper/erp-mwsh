# Warehouse — Frontend Integration (Kontrak BE→FE)

> Kontrak yang **wajib di-mirror 1:1** oleh `frontend-dev-flow` saat membuat `app/src/features/warehouse/`. Source of truth backend: [`./README.md`](./README.md).
> **Base path:** `/api/app/warehouse`. **Auth:** Bearer + `requireActive` (handled otomatis oleh `apiFetch`).
> **Status FE:** belum dibangun. Diff FE↔BE saat ini: **N/A (FE belum ada)** — saat FE dibuat, gate §C #2 wajib "diff = empty".

---

## A. Struktur folder FE (rekomendasi)

```text
app/src/features/warehouse/
├── warehouse.schema.ts          # mirror Zod (Request/Response/Query/Param + DTO)
├── warehouse.service.ts         # fungsi terekspor SSR-safe (apiFetch)
├── warehouse.queries.ts         # queryOptions factory (queryKey + queryFn)
└── hooks/
    ├── use-warehouse.ts         # READ — list/detail wrapper queries
    ├── use-warehouse-form.ts    # WRITE — create/update mutation + handleApiFormError
    └── use-warehouse-action.ts  # ACTION — softDelete/restore/clean mutations

app/src/app/(application)/warehouse/
├── route.tsx                    # createFileRoute + loader (ensureQueryData)
└── -components/                 # table, dialog, badge — leaf-prefix `-`
```

> Warehouse top-level → route di `(application)/warehouse/`, bukan di bawah `inventory/`.

---

## B. Schema mirror (`warehouse.schema.ts`)

**Wajib mirror 1:1 dari `src/modules/application/warehouse/warehouse.schema.ts`.** Pakai `z.input` di form (sebelum coerce); `z.infer` di response.

### BE Zod (verbatim — jangan menyimpang)

```ts
export const RequestWarehouseSchema = z.object({
    name:      z.string().trim().min(2, "Nama gudang minimal 2 karakter").max(100, "Nama gudang maksimal 100 karakter"),
    type:      z.array(z.enum(WarehouseType)).min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address:   z.string().trim().nullable().optional(),
    latitude:  z.coerce.number().min(-90).max(90).nullable().optional(),
    longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
});
```

### FE mirror

```ts
import { z } from "zod";
import { WarehouseType } from "@/shared/types"; // ["FINISH_GOODS","RAW_MATERIAL"] as const

export const RequestWarehouseSchema = z.object({
    name:      z.string().trim().min(2, "Nama gudang minimal 2 karakter").max(100, "Nama gudang maksimal 100 karakter"),
    type:      z.array(z.enum(WarehouseType)).min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address:   z.string().trim().nullable().optional(),
    latitude:  z.coerce.number().min(-90).max(90).nullable().optional(),
    longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
});
export type RequestWarehouseDTO    = z.input<typeof RequestWarehouseSchema>;   // form input
export type RequestWarehouseOutput = z.infer<typeof RequestWarehouseSchema>;   // service input

export const ResponseWarehouseSchema = z.object({
    slug:       z.string(),
    name:       z.string(),
    type:       z.array(z.enum(WarehouseType)),
    address:    z.string().nullable(),
    latitude:   z.number().nullable(),
    longitude:  z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    outlets:    z.array(
        z.object({
            slug:     z.string(),
            code:     z.string(),
            name:     z.string(),
            type:     z.enum(OutletType), // dari @/shared/types
            priority: z.number(),
        }),
    ), // HANYA di detail/create/update; list meng-omit field ini; outlet trashed di-exclude (sejak 2026-07-09)
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;
export type ResponseWarehouseListItemDTO = Omit<ResponseWarehouseDTO, "outlets">; // item list

export const WAREHOUSE_SORT_KEYS = ["name", "created_at", "updated_at"] as const;
export const QueryWarehouseSchema = z.object({
    search:    z.string().trim().optional(),
    type:      z.enum(WarehouseType).optional(),
    trash:     z.coerce.boolean().default(false).optional(),
    page:      z.coerce.number().int().positive().default(1).optional(),
    take:      z.coerce.number().int().positive().max(100).default(25).optional(),
    sortBy:    z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryWarehouseDTO = z.input<typeof QueryWarehouseSchema>;

export const ParamWarehouseSchema = z.object({ slug: z.string().trim().min(1) });
export type ParamWarehouseDTO = z.input<typeof ParamWarehouseSchema>;
```

### Field diff checklist (FE vs BE — harus kosong)

| Field | BE | FE mirror | Match |
|---|---|---|---|
| `name` | min2/max100 | idem | ✅ |
| `type` | `WarehouseType[]` min1 | idem | ✅ |
| `address` | `string?` nullable | idem | ✅ |
| `latitude` | number -90..90 nullable | idem | ✅ |
| `longitude` | number -180..180 nullable | idem | ✅ |
| Response `slug/updated_by/timestamps/deleted_at` | see BE | idem | ✅ |
| Response `outlets` (detail/create/update) | `{slug,code,name,type,priority}[]` name asc, trashed outlet excluded (sejak 2026-07-09) | idem | ✅ |
| List item | `Omit<ResponseWarehouseDTO,"outlets">` | idem | ✅ |

> Tidak ada `code` warehouse, `id`, `bulk ids` — jangan ditambah di FE. `outlets[].type` = `OutletType` (`RETAIL/ONLINE/POPUP`), enum dari `@/shared/types`.

---

## C. Service mirror (`warehouse.service.ts`)

Fungsi terekspor (bukan class). Return type **eksplisit pakai DTO**.

```ts
import { apiFetch } from "@/lib/api";
import type { ResponseWarehouseDTO, QueryWarehouseDTO, RequestWarehouseDTO } from "./warehouse.schema";

const BASE = "/api/app/warehouse";

export async function list(query: QueryWarehouseDTO): Promise<{ items: ResponseWarehouseListItemDTO[]; total: number; page: number; take: number; query: QueryWarehouseDTO }> {
    return apiFetch(BASE, { query }); // item TANPA outlets
}
export async function detail(slug: string): Promise<ResponseWarehouseDTO> {
    return apiFetch(`${BASE}/${slug}`);
}
export async function create(body: RequestWarehouseDTO): Promise<ResponseWarehouseDTO> {
    return apiFetch(BASE, { method: "POST", body });
}
export async function update(slug: string, body: Partial<RequestWarehouseDTO>): Promise<ResponseWarehouseDTO> {
    return apiFetch(`${BASE}/${slug}`, { method: "PUT", body });
}
export async function softDelete(slug: string): Promise<{ deleted: boolean }> {
    return apiFetch(`${BASE}/${slug}`, { method: "DELETE" });
}
export async function restore(slug: string): Promise<{ restored: boolean }> {
    return apiFetch(`${BASE}/restore/${slug}`, { method: "PATCH" });
}
export async function clean(): Promise<{ deleted: number }> {
    return apiFetch(`${BASE}/clean`, { method: "DELETE" });
}
```

> **Tanpa CSRF.** Auth Bearer PASETO + 401-refresh handled di `apiFetch`. Error = `ApiClientError`; form error pakai `handleApiFormError(err, form)` di komponen (bukan di hook).

---

## D. queryKey & cache invalidation

Konvensi queryKey: `["warehouse", scope, ...params]`.

| Scope | queryKey | queryFn |
|---|---|---|
| List | `["warehouse", "list", query]` | `list(query)` |
| Detail | `["warehouse", "detail", slug]` | `detail(slug)` |

**Invalidate setelah mutation:**

| Mutation | Invalidate |
|---|---|
| `create` / `update` / `softDelete` / `restore` / `clean` | `["warehouse"]` (semua subtree) |

> **Cross-module:** mutasi di module **Outlet** juga meng-invalidate `["warehouse"]` (field `outlets` di detail warehouse berubah saat supply route outlet diedit) — sudah diwajibkan di [`../outlet/frontend-integration.md`](../outlet/frontend-integration.md) §D.

`queries.ts` = single-source `queryKey` + `queryFn` (queryOptions factory); route loader pakai `ensureQueryData`. Hook split 5-way per `frontend-query-hooks` (READ/WRITE/ACTION/TableState/QueryWrapper).

---

## E. Status code mapping (FE expectation)

| Action | Sukses | Error utama |
|---|---|---|
| Create | `201` (`outlets: []`) | `400` dup slug → tampil di field `name` via `handleApiFormError` |
| Update | `200` (incl. `outlets`) | `404` not found |
| List / Detail | `200` (list tanpa `outlets`; detail incl.) | `404` (detail only) |
| Soft delete (`DELETE /:slug`) | `200` | `400` sudah di trash / `400` **masih pemasok outlet aktif** (message berisi daftar code outlet — tampilkan modal "Lepas dulu di edit outlet …") / `404` |
| Restore (`PATCH /restore/:slug`) | `200` | `400` tidak di trash / `404` |
| Clean (`DELETE /clean`) | `200` | `400` trash kosong / `409` **masih direferensikan outlet** (clean/detach outlet dulu) |

---

## F. UI catatan (Gold/Zinc design system)

- **Badge `type`** (array): `FINISH_GOODS` → varian Gold; `RAW_MATERIAL` → varian Zinc. Warehouse FG+RM tampil dua badge.
- **Form `type`**: multi-select (checkbox FG/RM), minimal 1 wajib.
- **Form `latitude`/`longitude`**: input opsional (angka desimal), grup "Lokasi (opsional)". Belum ada peta/geo.
- **Trash view**: toggle `Trash` → `?trash=true`. Action trash row: **Restore**. Action list normal: **Edit** + **Soft Delete**.
- **Clean trash**: tombol destructive terpisah di toolbar trash (konfirmasi dialog); disable kalau `total === 0`.
- **Slug**: read-only, di-generate BE dari `name` (tampil di detail, tidak bisa diedit).

> Detail design lihat `frontend-ui-design` + `UI_DESIGN_GUIDE.md`. React/JSX components → `frontend-dev-flow` (bukan dokumen ini).

---

## G. Contract test (wajib di FE)

```ts
import { ResponseWarehouseSchema } from "@/features/warehouse/warehouse.schema";
// setelah mock/real response:
expect(ResponseWarehouseSchema.safeParse(actualResponse).success).toBe(true);
```

BE sudah menjaga sisi ini: `src/test/warehouse/warehouse.routes.test.ts` mem-parse response `POST /` via `ResponseWarehouseSchema.safeParse(...) === true`. Bila FE mirror gagal parse, salah satu sisi drift — perbaiki sebelum merge.

---

## H. Referensi silang

- **BE source of truth:** [`./README.md`](./README.md)
- **Global:** [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md)
- **Skill FE:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`.
