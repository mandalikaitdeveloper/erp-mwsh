# Warehouse — Frontend Integration (Kontrak BE→FE)

> Source of truth backend: [`./README.md`](./README.md).
> **Base path:** `/api/app/warehouse`. **Auth:** Bearer + `requireActive` (handled otomatis oleh `apiFetch`).
> **Status FE:** **Shipped** — CRUD penuh (list/search/filter/sort/pagination, create/update, soft-delete/restore/clean-trash) sudah live di `apps/web/src/features/warehouse/`. **In progress** (branch `feature/warehouse-module-fe`): detail page read-only (`/warehouse/$slug`) yang menampilkan field `outlets`, dan konversi list dari `<DataTable>` ke card grid — lihat [spec](../../../../../docs/superpowers/specs/2026-07-17-warehouse-detail-outlets-design.md) & [plan](../../../../../docs/superpowers/plans/2026-07-17-warehouse-detail-outlets-card-grid.md). Dokumen ini sebelumnya ditulis sebelum FE dibangun dan drift dari implementasi aktual — direvisi 2026-07-17 untuk match kode nyata.

> **Catatan lokasi spec/plan:** modul ini dibuat 2026-07-07, sebelum monorepo restructure (`docs/superpowers/specs/2026-07-11-monorepo-setup-design.md`) memindahkan lokasi spec/plan baru ke `docs/superpowers/` di repo root. Spec/plan **awal** warehouse (`2026-07-07-warehouse-crud-*`, ditautkan di [`./README.md`](./README.md)) masih di lokasi lama `apps/api/docs/superpowers/`; spec/plan **increment ini** (2026-07-17) sudah di lokasi baru repo-root. Jangan disamakan.

---

## A. Struktur folder FE (aktual)

```text
apps/web/src/features/warehouse/
├── warehouse.schema.ts          # local mirror Zod (Request/Response/Query/Param + DTO) — belum migrasi SP4
├── warehouse.service.ts         # fungsi terekspor SSR-safe (apiFetch)
├── warehouse.queries.ts         # queryOptions factory (queryKey + queryFn)
├── use.warehouse.ts             # semua hooks (READ/WRITE/ACTION/TableState/QueryWrapper) — satu file, bukan folder hooks/
└── components/
    ├── index.tsx                 # WarehouseList — orchestrator (filter/search/trash toggle/create)
    ├── warehouse-form-dialog.tsx # create+edit dialog (dipakai ulang, termasuk dari detail page)
    ├── detail.tsx                 # [in progress] WarehouseDetail — read-only, outlets section
    ├── warehouse-card-grid.tsx    # [in progress] pengganti table/columns.tsx — list jadi card grid
    └── table/columns.tsx          # [dihapus saat card-grid landing] ColumnDef untuk DataTable (legacy)

apps/web/src/app/(application)/warehouse/
├── index.tsx                    # list route — loader ensureQueryData(warehouseQueries.list)
└── $slug/index.tsx              # [in progress] detail route — loader ensureQueryData(warehouseQueries.detail)
```

> Warehouse top-level → route di `(application)/warehouse/`, bukan di bawah `inventory/`. Ini modul FE **pertama** yang punya route dinamis (`$slug`) dan list card-grid (bukan `<DataTable>`) — lihat spec untuk rasionalnya.

---

## B. Schema (`warehouse.schema.ts`)

**Local mirror — belum migrasi SP4** (F005 advisory, konsisten dengan modul lain yang belum di-migrasi). Enum (`WAREHOUSE_TYPE`, `OUTLET_TYPE`) sudah diimpor dari `@erp/shared`, hanya bentuk objek Zod yang masih di-re-declare lokal.

### BE Zod (verbatim source — `src/modules/application/warehouse/warehouse.schema.ts`, re-export dari `@erp/shared`)

```ts
export const RequestWarehouseSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Nama gudang minimal 2 karakter")
        .max(100, "Nama gudang maksimal 100 karakter"),
    type: z
        .array(z.enum(WarehouseType))
        .min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address: z.string().trim().nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
});
```

### FE mirror (actual, `apps/web/src/features/warehouse/warehouse.schema.ts`)

```ts
import { z } from "zod";
import {
    WAREHOUSE_TYPE,
    OUTLET_TYPE,
    type WarehouseTypeDTO,
} from "@erp/shared";
import {
    WAREHOUSE_SORT_KEYS,
    ParamWarehouseSchema,
    type ParamWarehouseDTO,
} from "@erp/shared/warehouse/warehouse.schema";

export { WAREHOUSE_SORT_KEYS, ParamWarehouseSchema, type ParamWarehouseDTO };

export const WAREHOUSE_TYPE_LABELS: Record<WarehouseTypeDTO, string> = {
    FINISH_GOODS: "Finished Goods",
    RAW_MATERIAL: "Raw Material",
};

const emptyToNull = (v: unknown) =>
    typeof v === "string" && v.trim() === "" ? null : v;

export const RequestWarehouseSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Nama gudang minimal 2 karakter")
        .max(100, "Nama gudang maksimal 100 karakter"),
    type: z
        .array(z.enum(WAREHOUSE_TYPE))
        .min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
    latitude: z.preprocess(
        emptyToNull,
        z
            .number()
            .min(-90, "Latitude harus antara -90 dan 90")
            .max(90, "Latitude harus antara -90 dan 90")
            .nullable()
            .optional(),
    ),
    longitude: z.preprocess(
        emptyToNull,
        z
            .number()
            .min(-180, "Longitude harus antara -180 dan 180")
            .max(180, "Longitude harus antara -180 dan 180")
            .nullable()
            .optional(),
    ),
});
export type RequestWarehouseDTO = z.input<typeof RequestWarehouseSchema>;

export const WarehouseSuppliedOutletSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OUTLET_TYPE),
    priority: z.number(),
    deleted_at: z.date().nullable(),
});
export type WarehouseSuppliedOutletDTO = z.infer<
    typeof WarehouseSuppliedOutletSchema
>;

export const ResponseWarehouseSchema = z.object({
    slug: z.string(),
    name: z.string(),
    type: z.array(z.enum(WAREHOUSE_TYPE)),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
    deleted_at: z.date().nullable(),
    outlets: z.array(WarehouseSuppliedOutletSchema).optional(),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

export const QueryWarehouseSchema = z.object({
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(25).optional(),
    search: z.string().trim().optional(),
    type: z.enum(WAREHOUSE_TYPE).optional(),
    sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: /* queryBool preprocess */ z.boolean().default(false).optional(),
});
export type QueryWarehouseDTO = z.infer<typeof QueryWarehouseSchema>;
```

**Drift note vs. the original (pre-FE) draft of this doc, now corrected:**

| Original draft said                                                                    | Actual code                                                                                                                               | Why it's fine                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enum from `@/shared/types`                                                             | `@erp/shared`                                                                                                                             | `@/shared/types` never existed for this; `@erp/shared` is the real shared package.                                                                                                              |
| Separate `ResponseWarehouseListItemDTO = Omit<ResponseWarehouseDTO, "outlets">` type   | Single `ResponseWarehouseDTO` with `outlets` as `.optional()`                                                                             | Simpler — the list response just omits the key at runtime (BE contract), FE doesn't need a second type since `outlets` being `undefined` on list items is already valid per the optional field. |
| `hooks/use-warehouse.ts`, `use-warehouse-form.ts`, `use-warehouse-action.ts` (3 files) | One `use.warehouse.ts` exporting `useWarehouse`, `useWarehouseForm`, `useWarehouseActions`, `useWarehouseTableState`, `useWarehouseQuery` | Matches `frontend-query-hooks`' actual file convention (`use.[module].ts`, not a `hooks/` subfolder) — the original draft predates that skill's current file-naming rule.                       |

### Field diff checklist (FE vs BE — harus kosong)

| Field                                            | BE                                                                                                | FE mirror                                                                               | Match |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----- |
| `name`                                           | min2/max100                                                                                       | idem                                                                                    | ✅    |
| `type`                                           | `WarehouseType[]` min1                                                                            | idem                                                                                    | ✅    |
| `address`                                        | `string?` nullable                                                                                | idem (+ `emptyToNull` preprocess, form-only convenience)                                | ✅    |
| `latitude`/`longitude`                           | number range, nullable                                                                            | idem (+ `emptyToNull` preprocess)                                                       | ✅    |
| Response `slug/updated_by/timestamps/deleted_at` | see BE                                                                                            | idem                                                                                    | ✅    |
| Response `outlets`                               | `{slug,code,name,type,priority}[]` (detail/create/update only), name asc, trashed outlet excluded | idem, modeled as `.optional()` on the one `ResponseWarehouseDTO` (see drift note above) | ✅    |

> Tidak ada `code` warehouse, `id`, `bulk ids` — jangan ditambah di FE. `outlets[].type` = `OutletTypeDTO` dari `@erp/shared`.

---

## C. Service (`warehouse.service.ts`, actual)

```ts
import { apiFetch } from "@/lib/api";
import type {
    RequestWarehouseDTO,
    ResponseWarehouseDTO,
    QueryWarehouseDTO,
} from "./warehouse.schema";

const BASE = "/warehouse";

export type WarehouseListResult = {
    items: ResponseWarehouseDTO[];
    total: number;
    page: number;
    take: number;
};

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryWarehouseDTO = {}): QueryParams => ({
    search: q.search,
    type: q.type,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    trash: q.trash ? true : undefined,
    page: q.page,
    take: q.take,
});

export const list = (
    params: QueryWarehouseDTO = {},
): Promise<WarehouseListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const detail = (slug: string): Promise<ResponseWarehouseDTO> =>
    apiFetch(`${BASE}/${slug}`);

export const create = (
    body: RequestWarehouseDTO,
): Promise<ResponseWarehouseDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (
    slug: string,
    body: Partial<RequestWarehouseDTO>,
): Promise<ResponseWarehouseDTO> =>
    apiFetch(`${BASE}/${slug}`, { method: "PUT", json: body });

export const softDelete = (slug: string): Promise<{ deleted: boolean }> =>
    apiFetch(`${BASE}/${slug}`, { method: "DELETE" });

export const restore = (slug: string): Promise<{ restored: boolean }> =>
    apiFetch(`${BASE}/restore/${slug}`, { method: "PATCH" });

export const clean = (): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/clean`, { method: "DELETE" });
```

> **Tanpa CSRF.** Auth Bearer PASETO + 401-refresh handled di `apiFetch`. Error = `ApiClientError` (`.status: number` field). Form error pakai `handleApiFormError(err, form.setError)` di komponen (bukan di service/hook). `BASE` di FE adalah `/warehouse` (bukan `/api/app/warehouse`) — prefix `/api/app` sudah dipasang di `apiFetch`'s base URL config, konsisten di semua modul.

---

## D. queryKey & cache invalidation (actual)

Konvensi queryKey aktual: flat `["warehouses", ...]` — **bukan** `["warehouse", scope, ...params]` seperti draft awal dokumen ini.

| Scope                             | queryKey                       | queryFn                                                                              |
| --------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------ |
| List                              | `["warehouses", params]`       | `warehouseService.list(params)`                                                      |
| Detail                            | `["warehouses", slug]`         | `warehouseService.detail(slug)`                                                      |
| FG options (outlet supply picker) | `["warehouses", "fg-options"]` | `warehouseService.list({ type: "FINISH_GOODS", take: 100, ... })`, `staleTime: 5min` |

**Invalidate setelah mutation:** semua mutation (`create`/`update`/`softDelete`/`restore`/`clean`) → `qc.invalidateQueries({ queryKey: ["warehouses"], type: "all" })`.

> **Cross-module:** mutasi di module **Outlet** (edit supply route) juga harus meng-invalidate `["warehouses"]` — field `outlets` di detail warehouse berubah saat itu. Cek [`../outlet/frontend-integration.md`](../outlet/frontend-integration.md) §D untuk konfirmasi ini sudah diwajibkan di sisi Outlet.

`warehouse.queries.ts` = single-source `queryKey` + `queryFn` (queryOptions factory) — dipakai baik oleh route loader (`ensureQueryData`) maupun hook (`useQuery`), termasuk detail route yang akan datang (reuse `warehouseQueries.detail`, tidak ada query baru).

---

## E. Status code mapping (FE expectation)

| Action                           | Sukses                                     | Error utama                                                                                             |
| -------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Create                           | `201` (`outlets: []`)                      | `400` dup slug → tampil di field `name` via `handleApiFormError`                                        |
| Update                           | `200` (incl. `outlets`)                    | `404` not found                                                                                         |
| List / Detail                    | `200` (list tanpa `outlets`; detail incl.) | `404` (detail only)                                                                                     |
| Soft delete (`DELETE /:slug`)    | `200`                                      | `400` sudah di trash / `400` **masih pemasok outlet aktif** (message berisi daftar code outlet) / `400` `WAREHOUSE_QC_DOCUMENT_ACTIVE` **masih memiliki dokumen QC aktif** / `404` |
| Restore (`PATCH /restore/:slug`) | `200`                                      | `400` tidak di trash / `404`                                                                            |
| Clean (`DELETE /clean`)          | `200`                                      | `400` trash kosong / `409` **masih direferensikan outlet** / `409` **masih direferensikan dokumen QC** (message berisi daftar slug gudang) |

---

## F. UI catatan (Gold/Zinc design system)

- **Badge `type`** (array): `FINISH_GOODS` → varian Gold; `RAW_MATERIAL` → varian Zinc. Warehouse FG+RM tampil dua badge.
- **Form `type`**: toggle-button multi-select (FG/RM), minimal 1 wajib.
- **Form `latitude`/`longitude`**: input teks opsional (`inputMode="decimal"`, bukan `type="number"` — lihat komentar di `warehouse-form-dialog.tsx` soal kenapa). Belum ada peta/geo.
- **Trash view**: toggle `Trash` → `?trash=true`. Action trash: **Restore**. Action normal: **Edit** + **Soft Delete**.
- **Clean trash**: tombol destructive di toolbar trash (`ConfirmDialog`); disable kalau `total === 0`.
- **Slug**: read-only, di-generate BE dari `name`, write-once.
- **[In progress] List layout**: berubah dari `<DataTable>` (row/table) ke card grid (`grid-cols-1 sm:grid-cols-2 xl:grid-cols-3`) — modul FE pertama yang pakai pola ini. Sort pindah dari klik-header ke `<Select>` eksplisit. Detail lihat spec §3.5.
- **[In progress] Detail page**: read-only, `/warehouse/$slug`, menampilkan seluruh field + section "Outlet Yang Disuplai" (badge per outlet: code, nama, tipe, priority). Edit/Hapus/Restore tetap reuse dialog & mutation yang sama dengan list. Modul FE pertama yang punya route dinamis (`$slug`) dan `errorComponent` (404 handling). Detail lihat spec §3.1-3.2.

> Detail design lihat `frontend-ui-design` + `UI_DESIGN_GUIDE.md`. React/JSX components → `frontend-dev-flow` (bukan dokumen ini).

---

## G. Contract test (wajib di FE)

```ts
import { ResponseWarehouseSchema } from "@/features/warehouse/warehouse.schema";
// setelah mock/real response:
expect(ResponseWarehouseSchema.safeParse(actualResponse).success).toBe(true);
```

BE sudah menjaga sisi ini: `apps/api/src/test/warehouse/warehouse.routes.test.ts` mem-parse response `POST /` via `ResponseWarehouseSchema.safeParse(...) === true` (23 test pass total, termasuk `outlets` di detail). Bila FE mirror gagal parse, salah satu sisi drift — perbaiki sebelum merge.

---

## H. Referensi silang

- **BE source of truth:** [`./README.md`](./README.md)
- **Global:** [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md)
- **In-progress increment (detail page + outlets + card-grid list):** [spec](../../../../../docs/superpowers/specs/2026-07-17-warehouse-detail-outlets-design.md) · [plan](../../../../../docs/superpowers/plans/2026-07-17-warehouse-detail-outlets-card-grid.md)
- **Skill FE:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`.
