# Outlet — Frontend Integration (Kontrak BE→FE)

> Kontrak yang **wajib di-mirror 1:1** oleh `frontend-dev-flow` saat membuat `app/src/features/outlet/`. Source of truth backend: [`./README.md`](./README.md).
> **Base path:** `/api/app/outlet`. **Auth:** Bearer + `requireActive` (handled otomatis oleh `apiFetch`).
> **Status FE:** belum dibangun. Diff FE↔BE saat ini: **N/A (FE belum ada)** — saat FE dibuat, gate §C #2 wajib "diff = empty".

---

## A. Struktur folder FE (rekomendasi)

```text
app/src/features/outlet/
├── outlet.schema.ts          # mirror Zod (Request/Response/Query/Param + DTO)
├── outlet.service.ts         # fungsi terekspor SSR-safe (apiFetch)
├── outlet.queries.ts         # queryOptions factory (queryKey + queryFn)
└── hooks/
    ├── use-outlet.ts         # READ — list/detail wrapper queries
    ├── use-outlet-form.ts    # WRITE — create/update mutation + handleApiFormError
    └── use-outlet-action.ts  # ACTION — softDelete/restore/clean mutations

app/src/app/(application)/outlet/
├── route.tsx                 # createFileRoute + loader (ensureQueryData)
└── -components/              # table, dialog, badge, supply multi-select — leaf-prefix `-`
```

> Outlet top-level → route di `(application)/outlet/`, sibling `warehouse/`.

---

## B. Schema mirror (`outlet.schema.ts`)

**Wajib mirror 1:1 dari `src/modules/application/outlet/outlet.schema.ts`.** Pakai `z.input` di form (sebelum coerce); `z.infer` di response.

### BE Zod (verbatim — jangan menyimpang)

```ts
export const RequestOutletSchema = z.object({
    code: z
        .string()
        .trim()
        .max(50, "Kode outlet maksimal 50 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi")
        .nullable()
        .optional(),
    name: z
        .string()
        .trim()
        .min(2, "Nama outlet minimal 2 karakter")
        .max(100, "Nama outlet maksimal 100 karakter"),
    type: z.enum(OutletType).default("RETAIL"),
    phone: z
        .string()
        .trim()
        .max(20, "Nomor telepon maksimal 20 karakter")
        .nullable()
        .optional(),
    address: z.string().trim().nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    supply_warehouse_slugs: z
        .array(z.string().trim().min(1))
        .min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG")
        .max(20, "Maksimal 20 warehouse pemasok per outlet")
        .refine(
            (a) => new Set(a).size === a.length,
            "Warehouse pemasok tidak boleh duplikat",
        ),
});
```

### FE mirror

```ts
import { z } from "zod";
import { OutletType } from "@/shared/types"; // ["RETAIL","ONLINE","POPUP"] as const

export const RequestOutletSchema = z.object({
    code: z
        .string()
        .trim()
        .max(50, "Kode outlet maksimal 50 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi")
        .nullable()
        .optional(),
    name: z
        .string()
        .trim()
        .min(2, "Nama outlet minimal 2 karakter")
        .max(100, "Nama outlet maksimal 100 karakter"),
    type: z.enum(OutletType).default("RETAIL"),
    phone: z
        .string()
        .trim()
        .max(20, "Nomor telepon maksimal 20 karakter")
        .nullable()
        .optional(),
    address: z.string().trim().nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    supply_warehouse_slugs: z
        .array(z.string().trim().min(1))
        .min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG")
        .max(20, "Maksimal 20 warehouse pemasok per outlet")
        .refine(
            (a) => new Set(a).size === a.length,
            "Warehouse pemasok tidak boleh duplikat",
        ),
});
export type RequestOutletDTO = z.input<typeof RequestOutletSchema>; // form input
export type RequestOutletOutput = z.infer<typeof RequestOutletSchema>; // service input

export const ResponseOutletSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OutletType),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
    deleted_at: z.date().nullable(),
    supplies: z.array(
        z.object({
            warehouse_slug: z.string(),
            name: z.string(),
            priority: z.number(),
        }),
    ), // sorted asc by priority
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;

export const OUTLET_SORT_KEYS = [
    "code",
    "name",
    "type",
    "created_at",
    "updated_at",
] as const;
export const QueryOutletSchema = z.object({
    search: z.string().trim().optional(),
    type: z.enum(OutletType).optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryOutletDTO = z.input<typeof QueryOutletSchema>;

export const ParamOutletSchema = z.object({ slug: z.string().trim().min(1) });
export type ParamOutletDTO = z.input<typeof ParamOutletSchema>;
```

### Field diff checklist (FE vs BE — harus kosong)

| Field                                                 | BE                                              | FE mirror | Match |
| ----------------------------------------------------- | ----------------------------------------------- | --------- | ----- |
| `code`                                                | max50, `^\S+$`, nullable optional               | idem      | ✅    |
| `name`                                                | min2/max100                                     | idem      | ✅    |
| `type`                                                | `z.enum(OutletType).default("RETAIL")` (single) | idem      | ✅    |
| `phone`                                               | max20 nullable optional                         | idem      | ✅    |
| `address`                                             | `string?` nullable                              | idem      | ✅    |
| `latitude`/`longitude`                                | number -90..90 / -180..180 nullable             | idem      | ✅    |
| `supply_warehouse_slugs`                              | array min1 max20 unique                         | idem      | ✅    |
| Response `supplies`                                   | `{warehouse_slug,name,priority}[]` asc priority | idem      | ✅    |
| Response `slug/code/updated_by/timestamps/deleted_at` | see BE                                          | idem      | ✅    |

> Tidak ada `id`, `warehouse_id`, `bulk ids` — jangan ditambah di FE. `type` outlet **single enum** (bukan array seperti warehouse).

---

## C. Service mirror (`outlet.service.ts`)

Fungsi terekspor (bukan class). Return type **eksplisit pakai DTO**.

```ts
import { apiFetch } from "@/lib/api";
import type {
    ResponseOutletDTO,
    QueryOutletDTO,
    RequestOutletDTO,
} from "./outlet.schema";

const BASE = "/api/app/outlet";

export async function list(
    query: QueryOutletDTO,
): Promise<{
    items: ResponseOutletDTO[];
    total: number;
    page: number;
    take: number;
    query: QueryOutletDTO;
}> {
    return apiFetch(BASE, { query });
}
export async function detail(slug: string): Promise<ResponseOutletDTO> {
    return apiFetch(`${BASE}/${slug}`);
}
export async function create(
    body: RequestOutletDTO,
): Promise<ResponseOutletDTO> {
    return apiFetch(BASE, { method: "POST", body });
}
export async function update(
    slug: string,
    body: Partial<RequestOutletDTO>,
): Promise<ResponseOutletDTO> {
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

Konvensi queryKey: `["outlet", scope, ...params]`.

| Scope  | queryKey                     | queryFn        |
| ------ | ---------------------------- | -------------- |
| List   | `["outlet", "list", query]`  | `list(query)`  |
| Detail | `["outlet", "detail", slug]` | `detail(slug)` |

**Invalidate setelah mutation:**

| Mutation                                                 | Invalidate                                         |
| -------------------------------------------------------- | -------------------------------------------------- |
| `create` / `update` / `softDelete` / `restore` / `clean` | `["outlet"]` (semua subtree) **+ `["warehouse"]`** |

> **Cross-module (wajib):** mutasi outlet mengubah `outlets` di detail warehouse (supply route) — invalidate `["warehouse"]` juga. Sebaliknya sudah dijaga BE: warehouse yang jadi pemasok tidak bisa di-trash/clean.

`queries.ts` = single-source `queryKey` + `queryFn` (queryOptions factory); route loader pakai `ensureQueryData`. Hook split 5-way per `frontend-query-hooks` (READ/WRITE/ACTION/TableState/QueryWrapper).

---

## E. Status code mapping (FE expectation)

| Action                           | Sukses | Error utama                                                                                                                  |
| -------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Create                           | `201`  | `400` dup code/slug → field `code`/`name` via `handleApiFormError`; `400` supply invalid (daftar slug di message); `422` zod |
| Update                           | `200`  | `404` not found; `400` dup / supply invalid; `422` zod                                                                       |
| List / Detail                    | `200`  | `404` (detail only)                                                                                                          |
| Soft delete (`DELETE /:slug`)    | `200`  | `400` sudah di trash / `404`                                                                                                 |
| Restore (`PATCH /restore/:slug`) | `200`  | `400` tidak di trash / `404`                                                                                                 |
| Clean (`DELETE /clean`)          | `200`  | `400` trash kosong                                                                                                           |

---

## F. UI catatan (Gold/Zinc design system)

- **Badge `type`** (single): `RETAIL` → Gold; `ONLINE` → Zinc; `POPUP` → outline. Satu badge per row.
- **Form `code`**: input opsional dengan placeholder "auto: OUT-XXX dari nama"; validasi no-spasi; error 400 dup tampil field-level.
- **Form supply (`supply_warehouse_slugs`)**: multi-select warehouse **FINISH_GOODS saja** — picker lock filter `type=FINISH_GOODS`; rekomendasi drag-to-reorder (urutan tampil = `priority`, item pertama = pemasok utama). Min 1, max 20.
- **Edit mode — replace strategy**: kalau user tidak menyentuh field supply, **jangan sertakan** `supply_warehouse_slugs` di payload (absent = junction tidak berubah). Kalau diedit, kirim array LENGKAP baru.
- **`phone` clear**: form kosongkan field → kirim `null` (bukan `""`); gunakan `.transform(v => v === "" ? null : v)` di form schema.
- **Trash view**: toggle `Trash` → `?trash=true`. Action trash row: **Restore**. Action list normal: **Edit** + **Soft Delete**.
- **Clean trash**: tombol destructive terpisah di toolbar trash (konfirmasi dialog); disable kalau `total === 0`.
- **Slug**: read-only, di-generate BE dari `name` (tampil di detail, tidak bisa diedit).
- **WH delete guard**: di FE warehouse manage, softDelete warehouse yang masih pemasok → 400 dengan daftar code outlet; tampilkan pesan "Lepas dulu di edit outlet …".

> Detail design lihat `frontend-ui-design` + `UI_DESIGN_GUIDE.md`. React/JSX components → `frontend-dev-flow` (bukan dokumen ini).

---

## G. Contract test (wajib di FE)

```ts
import { ResponseOutletSchema } from "@/features/outlet/outlet.schema";
// setelah mock/real response:
expect(ResponseOutletSchema.safeParse(actualResponse).success).toBe(true);
```

BE sudah menjaga sisi ini: `src/test/outlet/outlet.routes.test.ts` mem-parse response `POST /` via `ResponseOutletSchema.safeParse(...) === true`. Bila FE mirror gagal parse, salah satu sisi drift — perbaiki sebelum merge.

---

## H. Referensi silang

- **BE source of truth:** [`./README.md`](./README.md)
- **Warehouse (guard + detail outlets):** [`../warehouse/frontend-integration.md`](../warehouse/frontend-integration.md)
- **Global:** [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md)
- **Skill FE:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`.
