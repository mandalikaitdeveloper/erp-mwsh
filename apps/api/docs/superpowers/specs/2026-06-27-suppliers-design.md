# Suppliers Module — Design Spec

**Date:** 2026-06-27
**Branch:** `feature/suppliers`
**Status:** Approved — ready for implementation plan

---

## 1. Overview

Suppliers adalah **shared master data module** di root level — bukan sub-modul inventory RM. Dipakai oleh Inventory RM, Accounting, Recommendation, dan module lainnya. Tiap consuming module mengelola relasi ke Supplier sendiri (via junction table masing-masing).

**Module path:** `api/src/modules/application/suppliers/`
**Endpoint base:** `/api/app/suppliers`
**Auth gate:** `authenticate + requireActive` (diwarisi dari `appRoutes`), per-action permission via `requirePerm`

---

## 2. Key Decisions

| Decision           | Choice                                                         | Reason                                                                     |
| ------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Response shape     | Pure master data, tanpa nested relations                       | Shared module — Accounting/Recommendation tidak butuh `supplier_materials` |
| Delete strategy    | Soft-delete (`deleted_at`)                                     | Shared master data, FK dari banyak module                                  |
| Trash flow         | Full (list, restore, clean/empty)                              | User perlu recovery path                                                   |
| RBAC               | `requirePerm` hard gate per aksi                               | Write dibatasi role tertentu (Procurement/Admin)                           |
| `currency` default | `IDR`                                                          | Align dengan `ExchangeRateHistory` (IDR/USD/CNY/EUR — drop JPY)            |
| Public identifier  | `slug` (bukan `id`)                                            | Integer `id` tidak di-expose ke client                                     |
| `slug`             | Non-nullable, auto-generated dari `name` via `normalizeSlug()` | Tidak dikirim FE                                                           |

---

## 3. Module Structure

```
api/src/modules/application/suppliers/
├── supplier.schema.ts
├── supplier.service.ts
├── supplier.controller.ts
└── supplier.route.ts

api/src/test/suppliers/
├── supplier.service.test.ts
└── supplier.routes.test.ts
```

Mount di `app.routes.ts`:

```ts
import supplierRoute from "./suppliers/supplier.route.js";
appRoutes.route("/suppliers", supplierRoute);
```

---

## 4. Database Model

Migration: `add_suppliers`

```prisma
enum SupplierSource {
  LOCAL
  IMPORT
}

enum SupplierCurrency {
  IDR
  USD
  CNY
  EUR
}

model Supplier {
  id          Int               @id @default(autoincrement())
  name        String            @db.VarChar(100)
  slug        String            @unique
  addresses   String?
  country     String?           @db.VarChar(100)
  phone       String?           @unique @db.VarChar(20)
  source      SupplierSource    @default(LOCAL)
  currency    SupplierCurrency  @default(IDR)
  updated_by  String?
  deleted_at  DateTime?
  created_at  DateTime          @default(now())
  updated_at  DateTime          @updatedAt

  @@index([name])
  @@index([country])
  @@index([updated_at])
  @@index([created_at])
  @@index([deleted_at])
  @@index([source])
  @@map("suppliers")
}
```

**GIN trigram index** (raw SQL, via `prisma migrate dev --create-only`):

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "suppliers_name_trgm"    ON "suppliers" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "suppliers_country_trgm" ON "suppliers" USING GIN (country gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "suppliers_phone_trgm"   ON "suppliers" USING GIN (phone gin_trgm_ops);
```

**Currency linking:** `Supplier.currency` dipakai consuming module (RM, Accounting) untuk lookup rate dari `ExchangeRateHistory` (`usd_sell`/`cny_sell`/`eur_sell`). Supplier module sendiri tidak melakukan konversi.

**Index rationale:**

| Index                         | Query                                              |
| ----------------------------- | -------------------------------------------------- |
| `@@index([name])`             | `sortBy: name` (B-tree ORDER BY)                   |
| `@@index([country])`          | `sortBy: country` (B-tree ORDER BY)                |
| `@@index([updated_at])`       | `sortBy: updated_at` (default)                     |
| `@@index([created_at])`       | `sortBy: created_at`                               |
| `@@index([deleted_at])`       | `where: { deleted_at: null/not null }` semua query |
| `@@index([source])`           | future filter by source                            |
| GIN trgm `name/country/phone` | ILIKE `%search%` (leading wildcard)                |
| `@unique slug/phone`          | P2002 constraint                                   |

---

## 5. Schema & DTO

File: `api/src/modules/application/suppliers/supplier.schema.ts`

```ts
import { z } from "zod";
import {
    SupplierSource,
    SupplierCurrency,
} from "../../../generated/prisma/enums.js";

// 1. Request
export const RequestSupplierSchema = z.object({
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().nullable().optional(),
    country: z.string().max(100).nullable().optional(),
    phone: z.string().max(20).nullable().optional(),
    source: z.enum(SupplierSource).default("LOCAL"),
    currency: z.enum(SupplierCurrency).default("IDR"),
    // slug TIDAK ada — server-generated dari name
});
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;

// 2. Response — id tidak di-expose, slug sebagai public identifier
export const ResponseSupplierSchema = z.object({
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: z.enum(SupplierSource),
    currency: z.enum(SupplierCurrency),
    updated_by: z.string().nullable(),
    deleted_at: z.date().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

// 3. Query
export const SUPPLIER_SORT_KEYS = [
    "name",
    "country",
    "updated_at",
    "created_at",
] as const;

export const QuerySupplierSchema = z.object({
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: z.boolean().default(false).optional(),
});
export type QuerySupplierDTO = z.input<typeof QuerySupplierSchema>;

// 4. Param
export const ParamSupplierSchema = z.object({
    slug: z.string().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierDTO = z.input<typeof ParamSupplierSchema>;
```

**Iron Law R005:** Tidak ada `RequestCreate*`/`RequestUpdate*` export. Consumer (`PUT /:slug` route) pakai `RequestSupplierSchema.partial()` inline.

---

## 6. Endpoints

7 endpoint total. Route ordering: path spesifik SEBELUM `/:slug`.

| #   | Method | Path                       | Permission         | Body/Query                    | Status  |
| --- | ------ | -------------------------- | ------------------ | ----------------------------- | ------- |
| 1   | GET    | `/suppliers`               | `supplier:read`    | `QuerySupplierDTO`            | 200     |
| 2   | GET    | `/suppliers/:slug`         | `supplier:read`    | —                             | 200     |
| 3   | POST   | `/suppliers`               | `supplier:create`  | `RequestSupplierDTO`          | **201** |
| 4   | PUT    | `/suppliers/:slug`         | `supplier:update`  | `Partial<RequestSupplierDTO>` | 200     |
| 5   | DELETE | `/suppliers/:slug`         | `supplier:delete`  | —                             | 200     |
| 6   | POST   | `/suppliers/:slug/restore` | `supplier:restore` | —                             | 200     |
| 7   | DELETE | `/suppliers/clean`         | `supplier:delete`  | —                             | 200     |

**Response shapes:**

```
GET /              → { items: ResponseSupplierDTO[], total, page, take, query }
GET /:slug         → ResponseSupplierDTO
POST /             → ResponseSupplierDTO (201)
PUT /:slug         → ResponseSupplierDTO
DELETE /:slug      → { deleted: 1 }
POST /:slug/restore → ResponseSupplierDTO
DELETE /clean      → { deleted: n }
```

**Error catalog:**

| HTTP | Trigger                                  |
| ---- | ---------------------------------------- |
| 400  | P2002 `slug` → nama duplikat             |
| 400  | P2002 `phone` → phone duplikat           |
| 400  | softDelete supplier yang sudah di trash  |
| 400  | restore supplier yang tidak di trash     |
| 404  | slug tidak ditemukan / P2025             |
| 401  | No Bearer token                          |
| 403  | `requireActive` atau `requirePerm` gagal |

---

## 7. Service Layer

File: `api/src/modules/application/suppliers/supplier.service.ts`

**7 fungsi terekspor (functional, bukan class):**

```
list(query: QuerySupplierDTO)                          → Promise<PaginatedResponse<ResponseSupplierDTO, QuerySupplierDTO>>
detail(slug: string)                                   → Promise<ResponseSupplierDTO>
create(data: RequestSupplierDTO, actorEmail: string)   → Promise<ResponseSupplierDTO>
update(slug: string, data: Partial<RequestSupplierDTO>, actorEmail: string) → Promise<ResponseSupplierDTO>
softDelete(slug: string, actorEmail: string)           → Promise<{ deleted: 1 }>
restore(slug: string, actorEmail: string)              → Promise<ResponseSupplierDTO>
cleanTrash(actorEmail: string)                         → Promise<{ deleted: number }>
```

**`list` pattern:**

```ts
const { skip, take } = GetPagination(
    Number(query.page ?? 1),
    Number(query.take ?? 25),
);
const where: Prisma.SupplierWhereInput = {
    deleted_at: query.trash ? { not: null } : null,
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { country: { contains: query.search, mode: "insensitive" } },
            { phone: { contains: query.search, mode: "insensitive" } },
        ],
    }),
};
const [rows, total] = await Promise.all([
    prisma.supplier.findMany({ where, skip, take, orderBy }),
    prisma.supplier.count({ where }),
]);
return {
    items: rows.map(mapResponse),
    total,
    page: Number(query.page ?? 1),
    take,
    query,
};
```

**`create` pattern:**

```ts
const slug = normalizeSlug(data.name);
// try/catch → P2002 target slug → 400 nama duplikat
//           → P2002 target phone → 400 phone duplikat
```

**`update` pattern:**

```ts
const newSlug = data.name ? normalizeSlug(data.name) : undefined;
// try/catch → P2025 → 404
//           → P2002 → 400
```

**`softDelete` / `restore` pattern (atomic, no TOCTOU):**

```ts
// softDelete
const result = await prisma.supplier.updateMany({
    where: { slug, deleted_at: null },
    data: { deleted_at: new Date(), updated_by: actorEmail },
});
if (result.count === 0) {
    const exists = await prisma.supplier.findUnique({ where: { slug } });
    if (!exists) throw ApiError(404, "Supplier tidak ditemukan");
    throw ApiError(400, "Supplier sudah di trash");
}

// restore — mirror: where: { slug, deleted_at: { not: null } }
```

**`cleanTrash`:** `deleteMany({ where: { deleted_at: { not: null } } })` — return `{ deleted: n }`, tidak 404 bila trash kosong.

**Internal `mapResponse` helper** (tidak di-export):

```ts
const mapResponse = (s: Supplier): ResponseSupplierDTO => ({
    name: s.name,
    slug: s.slug,
    addresses: s.addresses,
    country: s.country,
    phone: s.phone,
    source: s.source,
    currency: s.currency,
    updated_by: s.updated_by,
    deleted_at: s.deleted_at,
    created_at: s.created_at,
    updated_at: s.updated_at,
});
```

---

## 8. Controller & Routes

**`supplier.controller.ts`** — 7 thin handlers:

| Handler             | logActivity                                   | Status |
| ------------------- | --------------------------------------------- | ------ |
| `listHandler`       | —                                             | 200    |
| `detailHandler`     | —                                             | 200    |
| `createHandler`     | `CREATE` · `Supplier: ${data.name}`           | 201    |
| `updateHandler`     | `UPDATE` · `Supplier: ${slug}`                | 200    |
| `softDeleteHandler` | `DELETE` · `Supplier: ${slug}`                | 200    |
| `restoreHandler`    | `UPDATE` · `Restore Supplier: ${slug}`        | 200    |
| `cleanTrashHandler` | `CLEAN` · `Clean Supplier trash (${n} items)` | 200    |

**`supplier.route.ts`** — urutan registrasi:

```ts
supplierRoute.get(
    "/",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema),
    listHandler,
);
supplierRoute.get(
    "/:slug",
    requirePerm("supplier:read"),
    validate("param", ParamSupplierSchema),
    detailHandler,
);
supplierRoute.post(
    "/",
    requirePerm("supplier:create"),
    validate("json", RequestSupplierSchema),
    createHandler,
);

// /clean SEBELUM /:slug
supplierRoute.delete(
    "/clean",
    requirePerm("supplier:delete"),
    cleanTrashHandler,
);
supplierRoute.delete(
    "/:slug",
    requirePerm("supplier:delete"),
    validate("param", ParamSupplierSchema),
    softDeleteHandler,
);

supplierRoute.post(
    "/:slug/restore",
    requirePerm("supplier:restore"),
    validate("param", ParamSupplierSchema),
    restoreHandler,
);

supplierRoute.put(
    "/:slug",
    requirePerm("supplier:update"),
    validate("param", ParamSupplierSchema),
    validate("json", RequestSupplierSchema.partial()),
    updateHandler,
);

export default supplierRoute;
```

---

## 9. Testing Plan

```
api/src/test/suppliers/
├── supplier.service.test.ts   ← unit (bun:test + mock())
└── supplier.routes.test.ts    ← integration (app.request)
```

**Unit coverage (`supplier.service.test.ts`):**

| Function     | Scenarios                                                           |
| ------------ | ------------------------------------------------------------------- |
| `list`       | paginated happy; `trash=true`; search name/country/phone; sort keys |
| `detail`     | found; slug tidak ada → 404; sudah deleted → 404                    |
| `create`     | happy + slug auto; P2002 slug → 400; P2002 phone → 400              |
| `update`     | partial; name berubah → slug recompute; P2025 → 404; P2002 → 400    |
| `softDelete` | happy; sudah di trash → 400; tidak ditemukan → 404                  |
| `restore`    | happy; tidak ada di trash → 400; tidak ditemukan → 404              |
| `cleanTrash` | ada items → `{deleted:n}`; kosong → `{deleted:0}` (bukan 404)       |
| **Race**     | 2 parallel `create` nama sama → 1 sukses + 1 ApiError 400           |

**Integration coverage (`supplier.routes.test.ts`):**

| Endpoint                                | Assert                                                        |
| --------------------------------------- | ------------------------------------------------------------- |
| `GET /api/app/suppliers`                | `res.status === 200`; `ResponseSupplierSchema.safeParse()` ✅ |
| `GET /api/app/suppliers/:slug`          | 200 found; 404 not found                                      |
| `POST /api/app/suppliers`               | `res.status === 201`; 400 duplicate                           |
| `PUT /api/app/suppliers/:slug`          | 200; 404                                                      |
| `DELETE /api/app/suppliers/:slug`       | 200; 400 already deleted; 404                                 |
| `POST /api/app/suppliers/:slug/restore` | 200; 400 not in trash; 404                                    |
| `DELETE /api/app/suppliers/clean`       | 200; `{deleted:0}` bila kosong                                |
| **Auth**                                | Semua: no Bearer → 401; no perm → 403                         |

Auth token: `encryptAccess({ sub: TEST_SUPERADMIN_ID })` dari `src/test/setup.ts`.

---

## 10. SOP Compliance

| Rule (ID)                                                        | Applies? | How satisfied                                                                            |
| ---------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | ✅       | 4 base pairs; `BulkSlugsSupplierSchema` bukan variant; `.partial()` inline di route      |
| Mutation handler `logActivity` (R002)                            | ✅       | 5 mutating handlers semua call `logActivity` setelah service                             |
| ≥2 mutations → `$transaction` (R003)                             | N/A      | Semua fn single mutation — tidak ada cross-table write                                   |
| Single mutation try/catch P2025/P2002 (R007)                     | ✅       | `create`/`update` try/catch; bulk pakai `updateMany` count-check (atomic)                |
| `sendSuccess` bukan `c.json` (R004)                              | ✅       | Semua handler pakai `sendSuccess(c, data, status)`                                       |
| Route `export default` (R006)                                    | ✅       | `export default supplierRoute`                                                           |
| DB-isolation — only service imports prisma (D1)                  | ✅       | Controller/route tidak import prisma                                                     |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | ✅       | Route→Controller→Service→Schema; no cross-feature import; nama file `supplier.*`         |
| Index design (backend-database)                                  | ✅       | `@@index` semua `where`/`orderBy`; GIN trgm via raw SQL migration                        |
| Raw SQL safety (backend-service §B)                              | N/A      | Tidak ada raw SQL — semua via Prisma ORM                                                 |
| HTTP status codes                                                | ✅       | 201 create, 200 lainnya, 400/401/403/404 sesuai matrix                                   |
| Type safety — no `any` (backend-type-safety)                     | ✅       | `z.input`/`z.infer` semua DTO; `mapResponse` explicit typed; `Prisma.SupplierWhereInput` |
| Testing unit + integration (backend-testing)                     | ✅       | `.service.test.ts` + `.routes.test.ts`; race condition; contract `safeParse()`           |
| Import pipeline (backend-import-pipeline)                        | N/A      | Tidak ada di scope                                                                       |
| Export CSV (backend-export-csv)                                  | N/A      | Tidak ada di scope (deferred)                                                            |

---

## 11. Out of Scope

- Export CSV — deferred ke sprint berikutnya
- Import pipeline — tidak ada di scope
- `supplier_materials` nested di response — urusan RM module
- `refresh-snapshot` endpoints — urusan RM module
- JPY currency — tidak ada di `ExchangeRateHistory`, deferred
