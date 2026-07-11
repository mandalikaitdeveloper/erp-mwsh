# TODO — Inventory / FG / Type

> Kontrak: [`./README.md`](./README.md) + [`./frontend-integration.md`](./frontend-integration.md). BE = `backend-dev-flow`, FE = `frontend-dev-flow`.
> Endpoint **belum boleh dipakai FE** sampai lolos gate §C ([`./frontend-integration.md §9`](./frontend-integration.md)).

**Status global:** 🟢 **BE SELESAI & TESTED & di `main`** — schema/service/controller/route + 2 test file (FG suite 68/68 hijau, `tsc` clean), mounted di `fg.route.ts` (`/api/app/inventory/fg/types`). **Pending:** folder Postman + FE (`frontend-dev-flow`).

---

## Fase BE-0 — Database

- [ ] Verifikasi model `FinishGoodType` sudah ada di `api/prisma/schema.prisma` (migrasi `inventory_fg_init`).
- [ ] Konfirmasi `@@index([name])` dan FK dari `FinishGood.type_id` (`@@index([type_id])`) sudah ada. **Tanpa migration baru.**
- [ ] Konfirmasi `prisma generate` sudah pernah dijalankan — `FinishGoodType` tersedia di Prisma client.

## Fase BE-2 — Schema (`backend-schema-dto`)

- [ ] Buat `api/src/modules/application/inventory/fg/type/type.schema.ts`:
  - [ ] `RequestFGTypeParamSchema` — `id: z.coerce.number().int().positive("ID tipe tidak valid")`.
  - [ ] `RequestFGTypeSchema` — `name` dengan pesan error Zod 4 (`{ error }`) + `min(1)` + `max(100)`.
  - [ ] `FG_TYPE_SORT_KEYS = ["name", "slug", "id"] as const`.
  - [ ] `QueryFGTypeSchema` — `page`, `take` (max 100, default 25), `search` (trim, min 1, optional), `sortBy` (enum sort keys, default `"name"`), `sortOrder` (default `"asc"`).
  - [ ] `BulkIdsFGTypeSchema` — `ids: z.array(...).min(1, "Minimal 1 tipe harus dipilih")`.
  - [ ] `ResponseFGTypeSchema` — `{ id: z.number(), name: z.string(), slug: z.string() }`.
  - [ ] Ekspor semua DTO via `z.infer`.

## Fase BE-3 — Service (`backend-service`) — TDD

- [ ] **Test dulu** — buat `api/src/test/inventory/fg/type/type.service.test.ts` (mock global prisma di `setup.ts`):
  - [ ] `create`: happy path (slug diturunkan via `normalizeSlug`), nama duplikat → 400.
  - [ ] `update`: name wajib (absent → 400), id tidak ada → 404, recompute slug, nama duplikat → 400.
  - [ ] `detail`: id tidak ada → 404.
  - [ ] `list`: pagination + search name/slug (insensitive) + sort (`name`/`slug`/`id`).
  - [ ] `deleteType`: id tidak ada → 404, `finishGood.count > 0` → 400 in-use, aman → `{deleted:1}`.
  - [ ] `bulkDelete`: ada yang dipakai → 400 (sebut nama), count 0 → 404, aman → `{deleted:count}`.
- [ ] Lalu buat `api/src/modules/application/inventory/fg/type/type.service.ts` (fungsi terekspor):
  - [ ] `FG_TYPE_SELECT = { id: true, name: true, slug: true }`.
  - [ ] `create(payload)` — `name.trim()` + `normalizeSlug(name)` → `prisma.finishGoodType.create()`; `rethrowPrismaError`.
  - [ ] `update(id, partial)` — `!payload.name` → `ApiError(400, "Nama tipe wajib diisi")`; `findUnique` → 404; `update` + `rethrowPrismaError`.
  - [ ] `detail(id)` — `findUnique` → 404.
  - [ ] `list(query)` — `GetPagination` + `where` OR search insensitive + `buildOrderBy` + `Promise.all([findMany, count])`.
  - [ ] `deleteType(id)` — `findUnique` 404; `finishGood.count({ where:{ type_id:id } })` → 400 bila `>0`; `delete` + `rethrowPrismaError`.
  - [ ] `bulkDelete(ids)` — `finishGoodType.findMany({ where:{ id:{ in }, finish_goods:{ some:{} } } })` → 400 bila ada; `deleteMany`; count 0 → 404.
  - [ ] `buildOrderBy` helper (`name`/`slug`/`id` → `Prisma.FinishGoodTypeOrderByWithRelationInput`).
  - [ ] `rethrowPrismaError` — P2002 → `ApiError(400, "Tipe dengan nama tersebut sudah tersedia")`; P2025 → 404.

## Fase BE-4 — Controller & Route (`backend-controller-routes`)

- [ ] Buat `api/src/modules/application/inventory/fg/type/type.controller.ts` (handler terekspor):
  - [ ] `listHandler` — `getValidated<QueryFGTypeDTO>(c, "query")` → `typeService.list` → `sendSuccess(c, result, 200, query)`.
  - [ ] `detailHandler` — `getValidated<RequestFGTypeParamDTO>(c, "param")` → `typeService.detail` → `sendSuccess(c, result, 200)`.
  - [ ] `createHandler` — `getValidated<RequestFGTypeDTO>(c, "json")` → `typeService.create` → `logActivity(c, "CREATE", \`FG Type: ${result.name}\`)` → `sendSuccess(c, result, 201)`.
  - [ ] `updateHandler` — param + json partial → `typeService.update` → `logActivity(c, "UPDATE", \`FG Type #${id}: ${result.name}\`)` → `sendSuccess(c, result, 200)`.
  - [ ] `deleteHandler` — param → `typeService.deleteType` → `logActivity(c, "DELETE", \`FG Type #${id}\`)` → `sendSuccess(c, result, 200)`.
  - [ ] `bulkDeleteHandler` — json BulkIds → `typeService.bulkDelete(body.ids)` → `logActivity(c, "DELETE", \`Bulk delete FG Type (${ids.length} items)\`)` → `sendSuccess(c, result, 200)`.
- [ ] Buat `api/src/modules/application/inventory/fg/type/type.route.ts`:
  - [ ] `const typeRoute = new Hono()`.
  - [ ] `typeRoute.delete("/bulk", validate("json", BulkIdsFGTypeSchema), bulkDeleteHandler)` — **sebelum** `/:id`.
  - [ ] `typeRoute.get("/", validate("query", QueryFGTypeSchema), listHandler)`.
  - [ ] `typeRoute.post("/", validate("json", RequestFGTypeSchema), createHandler)`.
  - [ ] `typeRoute.get("/:id", validate("param", RequestFGTypeParamSchema), detailHandler)`.
  - [ ] `typeRoute.put("/:id", validate("param", ...), validate("json", RequestFGTypeSchema.partial()), updateHandler)`.
  - [ ] `typeRoute.delete("/:id", validate("param", RequestFGTypeParamSchema), deleteHandler)`.
  - [ ] `export default typeRoute`.
- [ ] Mount di `fg.route.ts` — `fgRoute.route("/types", typeRoute)` **sebelum** `fgRoute.get("/:id", …)`.

## Fase BE-5 — Test + verifikasi

- [ ] Buat `api/src/test/inventory/fg/type/type.route.test.ts` (`app.request()` full flow):
  - [ ] Auth gate: tanpa Bearer → 401, account non-ACTIVE → 403.
  - [ ] `POST /` → 201, slug di response; nama duplikat → 400.
  - [ ] `GET /` → 200 `{ data, len }`, search/sort/pagination.
  - [ ] `GET /:id` → 200; id tidak ada → 404.
  - [ ] `PUT /:id` → 200, slug ter-update; id tidak ada → 404.
  - [ ] `DELETE /:id` → 200 `{deleted:1}`; dipakai FG → 400; id tidak ada → 404.
  - [ ] `DELETE /bulk` → 200 `{deleted:count}`; ada yang dipakai → 400; semua tidak ada → 404.
  - [ ] Contract test: response lolos `ResponseFGTypeSchema.safeParse()`.
- [ ] `cd api && bunx tsc --noEmit` — bersih.
- [ ] `cd api && bun test src/test/inventory/fg/type` — semua hijau.
- [ ] Tambah folder Postman `Inventory → FG → Types` dengan request CRUD + bulk.

## Fase FE — `frontend-dev-flow`

- [ ] `type.schema.ts` (mirror 1:1, **diff vs BE = 0**).
- [ ] `type.service.ts` (fungsi terekspor via `apiFetch`).
- [ ] `type.queries.ts` (queryOptions factory) + route loader.
- [ ] `use.type.ts` (5 hooks: READ/WRITE/ACTION/TableState/QueryWrapper).
- [ ] Komponen (List/Form/Dialog/Columns) → `frontend-dev-flow` + `frontend-ui-design`.
- [ ] Test FE (Vitest + RTL) → `frontend-testing`.
- [ ] Update gate §C table → kolom ✅ per endpoint setelah siap.
