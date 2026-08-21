# Warehouse CRUD — Design Spec

**Date:** 2026-07-07
**Branch:** `feature/inventory-rm-warehouse`
**Status:** Design (awaiting user review → writing-plans)
**Scope:** Backend only (`api/src/modules/application/warehouse/`). Frontend mirror deferred to `frontend-dev-flow`.

---

## 1. Context & Decisions

Greenfield — no warehouse implementation exists (verified: no `Warehouse`/`StockLocation` model, no `WarehouseType` enum, no `warehouse` module). The `_temp/warehouse/*.md` reference docs are loose guidance only; they conflict with actual codebase conventions and internally (parent-child `StockLocation` vs flat model). This spec follows **actual codebase conventions** (RM/FG/Supplier neighbors) + user memories (slug write-once, `updated_by` on all business models).

**Locked decisions (from brainstorming):**

| Topic                 | Decision                                                                        | Rationale                                                                                  |
| --------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Placement             | Top-level `modules/application/warehouse/`, flat files, sibling of `suppliers/` | User directive; warehouse is cross-module master, not RM-owned                             |
| `type` representation | `WarehouseType[]` enum array `{FINISH_GOODS, RAW_MATERIAL}`                     | Warehouse serves FG, RM, or both. Composable + extensible; GIN-indexed `has` filter        |
| Identity              | `id String @default(uuid())` PK + `slug @unique` write-once from `name`         | Pola `RawMaterial`; slug = global write-once rule. URL param = `:slug`. No `code`          |
| Actor tracking        | `updated_by String?`                                                            | Global rule — all business models. Mirrors FG/Supplier                                     |
| Timestamps            | `updated_at DateTime @updatedAt` (non-null)                                     | Match FG/Supplier (user reference), not RM (nullable)                                      |
| Extra fields          | `address String?`, `latitude Decimal?`, `longitude Decimal?`                    | address = physical location; lat/long reserved for future HRIS radius (no index/query yet) |
| Soft-delete           | `deleted_at DateTime?`                                                          | Consistent with all neighbors                                                              |
| Endpoints             | list, detail, create, update, softDelete, restore, clean                        | **No** forceDelete (single hard-delete), **no** bulk, **no** export. `clean` purges trash  |
| Permissions           | `warehouse:read/create/update/delete/restore` (5-key granular)                  | Supplier-style — warehouse is sibling of suppliers                                         |

**Out of scope (future phases):**

- forceDelete (single hard-delete), bulk operations, CSV export, Google Sheet sync, import pipeline.
- Stock relations (`fg_inventories`, `rm_inventories`) — back-relations added when stock module built.
- Radius / geo query on lat/long — needs bounding-box or PostGIS when HRIS built. No index on lat/long now.

---

## 2. Database (Step A — `backend-database`)

`api/prisma/schema.prisma`:

```prisma
enum WarehouseType {
  FINISH_GOODS
  RAW_MATERIAL
}

model Warehouse {
  id         String          @id @default(uuid())
  slug       String          @unique @db.VarChar(255)
  name       String          @db.VarChar(100)
  type       WarehouseType[]                    // [FG] | [RM] | [FG,RM]
  address    String?
  latitude   Decimal?        @db.Decimal(9, 6)  // -90..90   (reserved, HRIS radius)
  longitude  Decimal?        @db.Decimal(9, 6)  // -180..180 (reserved, HRIS radius)
  updated_by String?
  created_at DateTime        @default(now())
  updated_at DateTime        @updatedAt
  deleted_at DateTime?

  @@index([deleted_at])
  @@index([deleted_at, updated_at])   // list default: deleted_at:null + orderBy updated_at desc
  @@index([updated_at])               // trash view sort
  @@index([name])                     // orderBy name (b-tree)
  @@index([created_at])               // orderBy created_at
  @@index([type], type: Gin)          // filter type: { has: <WarehouseType> }
  @@map("warehouses")
}
```

**Migrations (two):**

1. `prisma migrate dev` — model + enum + b-tree/GIN(array) indexes above.
2. Raw-SQL migration (`--create-only` then hand-edit) — GIN trigram for `search` (ILIKE on `name`):
    ```sql
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
    CREATE INDEX IF NOT EXISTS "warehouses_name_trgm" ON "warehouses" USING GIN (name gin_trgm_ops);
    ```

**Query → index map:**

| Query (service)                    | `where` / `orderBy`                            | Index                                             |
| ---------------------------------- | ---------------------------------------------- | ------------------------------------------------- |
| list default                       | `deleted_at: null` + `orderBy updated_at desc` | `@@index([deleted_at, updated_at])`               |
| trash view                         | `deleted_at: { not: null }`                    | `@@index([deleted_at])` + `@@index([updated_at])` |
| filter `type`                      | `type: { has: x }`                             | `@@index([type], Gin)`                            |
| search                             | `name: { contains, mode: insensitive }`        | `warehouses_name_trgm` (GIN trigram)              |
| sort `name` / `created_at`         | `orderBy`                                      | `@@index([name])` / `@@index([created_at])`       |
| slug lookup (detail/update/delete) | `slug`                                         | `@unique`                                         |

`bunx prisma generate` after model change.

---

## 3. Schema / DTO (Step B — `backend-schema-dto`)

`warehouse.schema.ts` — exactly 4 base pairs, no derived exports. Enum imported from Prisma generated.

```ts
import { z } from "zod";
import { WarehouseType } from "@prisma/client"; // pola rm.schema.ts (SupplierSource import)

// ── Request ──────────────────────────────────────────────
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
export type RequestWarehouseDTO = z.input<typeof RequestWarehouseSchema>;

// ── Response (detail + list) ─────────────────────────────
export const ResponseWarehouseSchema = z.object({
    slug: z.string(),
    name: z.string(),
    type: z.array(z.enum(WarehouseType)),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
    deleted_at: z.date().nullable(),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

// ── Query (GET list) ─────────────────────────────────────
export const WAREHOUSE_SORT_KEYS = [
    "name",
    "created_at",
    "updated_at",
] as const;

export const QueryWarehouseSchema = z.object({
    search: z.string().trim().optional(),
    type: z.enum(WarehouseType).optional(), // single value → where type has
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryWarehouseDTO = z.input<typeof QueryWarehouseSchema>;

// ── Param (/:slug) ───────────────────────────────────────
export const ParamWarehouseSchema = z.object({
    slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamWarehouseDTO = z.input<typeof ParamWarehouseSchema>;
```

- `slug` NOT in Request (write-once, generated from `name` in service).
- PUT consumes `RequestWarehouseSchema.partial()` **at the route** — no `RequestUpdate*` export (Iron Law R005).
- List response = `Array<ResponseWarehouseDTO>` at the consumer — no `ResponseListWarehouseSchema`.
- `z.input` for Request/Query/Param; `z.infer` for Response.
- Decimal (`latitude`/`longitude`) mapped Decimal→number in the service response mapper (pola RM `min_stock`).

---

## 4. Service (Step C — `backend-service`)

`warehouse.service.ts` — functional exports; only layer importing `config/prisma`.

| Fn           | Signature                                                                                           | Behavior                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list`       | `(query: QueryWarehouseDTO) => Promise<PaginatedResponse<ResponseWarehouseDTO, QueryWarehouseDTO>>` | `GetPagination`; `where` from search (ILIKE name), `type` (`{ has }`), `trash` (deleted_at null / not null); `orderBy` from whitelist; `Promise.all([findMany, count])` (no N+1)                |
| `detail`     | `(slug) => Promise<ResponseWarehouseDTO>`                                                           | `findFirst({ where: { slug } })`; null → `ApiError(404, "Gudang tidak ditemukan")`                                                                                                              |
| `create`     | `(body: RequestWarehouseDTO, actorEmail: string) => Promise<ResponseWarehouseDTO>`                  | Generate unique slug from `name` (`normalizeSlug` + counter loop); single `warehouse.create` with `updated_by: actorEmail`; try/catch P2002 (slug dup)→`ApiError(400)` via `rethrowPrismaError` |
| `update`     | `(slug, body: Partial<RequestWarehouseDTO>, actorEmail) => Promise<ResponseWarehouseDTO>`           | Single `warehouse.update({ where: { slug } })`; slug **not** regenerated (write-once); set `updated_by`; try/catch P2025→404                                                                    |
| `softDelete` | `(slug, actorEmail) => Promise<ResponseWarehouseDTO>`                                               | Guard: already `deleted_at != null` → `ApiError(400, "Gudang sudah berada di trash")`; set `deleted_at: now()` + `updated_by`                                                                   |
| `restore`    | `(slug, actorEmail) => Promise<ResponseWarehouseDTO>`                                               | Guard: `deleted_at == null` → `ApiError(400, "Gudang tidak di trash")`; clear `deleted_at` + `updated_by`                                                                                       |
| `clean`      | `(actorEmail) => Promise<{ deleted: number }>`                                                      | `deleteMany({ where: { deleted_at: { not: null } } })`; if count 0 → `ApiError(400, "Tidak ada gudang di trash")`                                                                               |

**Transaction (R003):** every mutation here is a **single** DB write → no `$transaction` needed; single-mutation try/catch maps P2002/P2025 via `src/lib/prisma-errors.ts` (R007). Slug TOCTOU handled by `@unique` + P2002 catch. `clean` is a single `deleteMany`.

Response mapper: row → `ResponseWarehouseDTO`, Decimal `latitude`/`longitude` → `Number(...) | null`.

---

## 5. Controller + Routes (Steps D/E — `backend-controller-routes`)

**`warehouse.controller.ts`** — thin. Each handler: `getValidated<T>(c, "json"|"query"|"param")`, `actorEmail = (c.get("user") as RequestUser).email`, call service, `logActivity` on mutations, `sendSuccess(c, data, status)`.

| Handler       | logActivity                                 | Status |
| ------------- | ------------------------------------------- | ------ |
| list / detail | — (GET never logged)                        | 200    |
| create        | `CREATE` `Warehouse: ${data.name}`          | 201    |
| update        | `UPDATE` `Warehouse #${slug}: ${data.name}` | 200    |
| softDelete    | `DELETE` `Soft-delete Warehouse #${slug}`   | 200    |
| restore       | `UPDATE` `Restore Warehouse #${slug}`       | 200    |
| clean         | `CLEAN` `Warehouse`                         | 200    |

**`warehouse.route.ts`** — `export default` Hono instance, `RequestUser` generic, `requirePerm` + `validate` per route. Specific paths before `/:slug`.

```
DELETE /clean            requirePerm("warehouse:delete")                          → cleanHandler
PATCH  /restore/:slug    requirePerm("warehouse:restore") validate(param)          → restoreHandler
GET    /                 requirePerm("warehouse:read")    validate(query)          → listHandler
POST   /                 requirePerm("warehouse:create")  validate(json Request)   → createHandler
PUT    /:slug            requirePerm("warehouse:update")  validate(param)+json(.partial()) → updateHandler
GET    /:slug            requirePerm("warehouse:read")    validate(param)          → detailHandler
DELETE /:slug            requirePerm("warehouse:delete")  validate(param)          → softDeleteHandler
```

**`src/lib/permissions.ts`** — add group:

```ts
WAREHOUSE: {
  READ:    { key: 'warehouse:read',    description: 'Lihat data gudang' },
  CREATE:  { key: 'warehouse:create',  description: 'Tambah gudang' },
  UPDATE:  { key: 'warehouse:update',  description: 'Edit gudang' },
  DELETE:  { key: 'warehouse:delete',  description: 'Soft-delete / clean gudang' },
  RESTORE: { key: 'warehouse:restore', description: 'Restore gudang dari trash' },
},
```

**`app.routes.ts`** — `appRoutes.route("/warehouse", warehouseRoute)` (import + mount, sibling of `/suppliers`).

---

## 6. Error catalog

| HTTP | Message                                                     | Trigger                                    |
| ---- | ----------------------------------------------------------- | ------------------------------------------ |
| 400  | `Validation failed` + issues                                | Zod (middleware)                           |
| 400  | `Slug/nama gudang sudah digunakan`                          | create P2002 (slug)                        |
| 400  | `Gudang sudah berada di trash`                              | softDelete already trashed                 |
| 400  | `Gudang tidak di trash`                                     | restore not-trashed                        |
| 400  | `Tidak ada gudang di trash`                                 | clean empty                                |
| 401  | `Bearer token required` / `Invalid or expired access token` | authenticate                               |
| 403  | `Account is not active`                                     | requireActive                              |
| 403  | permission denied                                           | requirePerm                                |
| 404  | `Gudang tidak ditemukan`                                    | detail/update/softDelete/restore slug miss |

---

## 7. Testing (Step F — `backend-testing`)

`api/src/test/warehouse/` (sibling of module). `bun test`, global mocks in `src/test/setup.ts`, `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`.

- **`warehouse.service.test.ts`** (unit): create happy (slug from name, type array persisted) + dup slug→ApiError; detail unknown→404; update changes name (slug unchanged); list filter `type` (`has`), `search`, default excludes trash, `trash=true` includes; softDelete double-guard; restore not-trashed guard; clean empties trash + count-0 guard.
- **Race condition (mandatory, `backend-testing`)**: 2 parallel `create` with same `name` (→ same slug, `slug @unique`) → exactly 1×success + 1×`ApiError(400)` (P2002). Asserts TOCTOU safety via unique constraint + P2002 catch, not pre-check.
- **`warehouse.routes.test.ts`** (integration): `app.request()` full-flow, assert `res.status` explicitly — 403 without perm (`TEST_STAFF_ID` sans `warehouse:*`), 201 create, 200 list/detail/update/softDelete/restore/clean, 404 detail miss, 400 validation. Paseto token via `encryptAccess` with `TEST_SUPERADMIN_ID`.

---

## 8. SOP Compliance

| Rule (ID)                                                                        | Applies? | How the design satisfies it                                                                                                                                                              |
| -------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                                  | yes      | Exactly Request/Response/Query/Param + DTO each (§3); PUT `.partial()` at route, no derived Create/Update exports                                                                        |
| Mutation handler logActivity (R002)                                              | yes      | create/update/softDelete/restore/clean each call `logActivity` (§5); GET not logged                                                                                                      |
| ≥2 mutations → $transaction (R003)                                               | N/A      | Every service fn is a single DB write; no multi-mutation fn (§4)                                                                                                                         |
| Single mutation try/catch (R007)                                                 | yes      | create P2002, update P2025 mapped via `src/lib/prisma-errors.ts` (§4)                                                                                                                    |
| ApiResponse not c.json (R004)                                                    | yes      | All handlers return `sendSuccess(c, data, status)` (§5)                                                                                                                                  |
| Route default export (R006)                                                      | yes      | `warehouse.route.ts` `export default` Hono instance (§5)                                                                                                                                 |
| DB-isolation — only service touches prisma (D1)                                  | yes      | Only `warehouse.service.ts` imports `config/prisma`; controller calls service (§4/§5)                                                                                                    |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1)                 | yes      | Flat `warehouse.{schema,service,controller,route}.ts`; route→controller→service→schema; no cross-feature service import; perms via `lib`                                                 |
| Index design (backend-database)                                                  | yes      | Every where/orderBy col indexed; GIN(array) for `type` has; GIN trigram for `name` ILIKE; composite `[deleted_at, updated_at]` (§2)                                                      |
| Raw SQL safety (backend-service §B)                                              | N/A      | No raw SQL in service; only raw-SQL usage is the static GIN-trigram migration DDL (no interpolation)                                                                                     |
| HTTP status codes (backend-controller-routes)                                    | yes      | 201 create, 200 read/update/delete/restore/clean; P2002→400, 404 not found (§5/§6)                                                                                                       |
| Type safety — no any (backend-type-safety)                                       | yes      | DTOs from Zod; `Prisma.WarehouseWhereInput` for where; Decimal→Number in mapper; no `any`/lazy `unknown`                                                                                 |
| Testing — unit + integration (backend-testing)                                   | yes      | Service unit + route integration via `app.request()`; **race-condition test** (parallel create → 1×201 + 1×400); `res.status` asserted; Paseto `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` (§7) |
| List: GetPagination + PaginatedResponse echo-back (backend-service)              | yes      | `list` returns `PaginatedResponse<ResponseWarehouseDTO, QueryWarehouseDTO>` via `GetPagination`, echoes `query` (§4)                                                                     |
| Controller thin: getValidated/sendSuccess/actorEmail (backend-controller-routes) | yes      | Handlers read `getValidated`, `actorEmail` from `c.get("user")`, return `sendSuccess`, `logActivity` before response (§5)                                                                |
| Import pipeline (backend-import-pipeline)                                        | N/A      | No file import in scope                                                                                                                                                                  |
| Export CSV (backend-export-csv)                                                  | N/A      | No export in scope                                                                                                                                                                       |

All rows filled. No blank → spec finalizable.

---

## 9. Cross-references

- Neighbor patterns: `inventory/rm/` (CRUD+soft-delete+slug), `suppliers/` (placement, perm granularity), `master/rm-category/` (list mapper).
- Skills: `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `backend-code-review`, `backend-security-review`.
- Reference docs (loose guidance only, superseded by this spec): `_temp/warehouse/README.md`, `_temp/warehouse/frontend-integration.md`.
