# TODO — Inventory / FG / Size

> Kontrak: [`./README.md`](./README.md) + [`./frontend-integration.md`](./frontend-integration.md). BE = `backend-dev-flow`, FE = `frontend-dev-flow`.

**Status global:** 🟢 **BE SELESAI & TESTED & di `main`** — schema/service/controller/route + 2 test file (FG suite 68/68 hijau, `tsc` clean), mounted di `fg.route.ts` (`/api/app/inventory/fg/sizes`). **Pending:** folder Postman + FE (`frontend-dev-flow`).

---

## Fase BE-0/BE-1 — DB & util

- [ ] Model `FinishGoodSize` sudah ada (`inventory_fg_init`). **Tidak perlu migration baru.**
- [ ] `GetPagination` sudah ada di `api/src/lib/utils/pagination.ts`. Tidak ada util baru.

## Fase BE-2 — Schema (TDD design)

- [ ] Buat `api/src/modules/application/inventory/fg/size/size.schema.ts`:
  - [ ] `RequestFGSizeParamSchema` — `id: z.coerce.number().int().positive("ID ukuran tidak valid")`
  - [ ] `RequestFGSizeSchema` — `size: z.coerce.number({error:…}).int().min(1,…)`
  - [ ] `FG_SIZE_SORT_KEYS = ["size", "id"] as const`
  - [ ] `QueryFGSizeSchema` — `page`, `take(max100 def25)`, `sortBy(FG_SIZE_SORT_KEYS def "size")`, `sortOrder(["asc","desc"] def "asc")` — **tanpa `search`**
  - [ ] `BulkIdsFGSizeSchema` — `ids: z.array(z.number().int().positive()).min(1,…)`
  - [ ] `ResponseFGSizeSchema` — `{ id: z.number(), size: z.number() }`
  - [ ] Ekspor semua DTO via `z.infer`

## Fase BE-3 — Service (TDD)

- [ ] Tulis test dulu: `api/src/test/inventory/fg/size/size.service.test.ts`
- [ ] Buat `api/src/modules/application/inventory/fg/size/size.service.ts` (fungsi terekspor):
  - [ ] `create({ size })` — `prisma.finishGoodSize.create({ data:{ size }, select:{ id, size } })`; P2002 → `ApiError(400, "Ukuran tersebut sudah tersedia")`
  - [ ] `update(id, partial)` — cek `size` ada (400 bila absent); `findUnique` → 404 bila id tak ada; `update`; rethrow P2002
  - [ ] `detail(id)` — `findUnique`; 404 bila null
  - [ ] `list(query)` — `GetPagination` + `buildOrderBy` (case `size`/`id`); `findMany` + `count` paralel; **tanpa `where` search**
  - [ ] `deleteSize(id)` — `findUnique` → 404; `finishGood.count({ where:{ size_id:id } })` >0 → `ApiError(400, "Ukuran masih digunakan oleh Finish Goods")`; `delete` → `{ deleted:1 }`
  - [ ] `bulkDelete(ids)` — `finishGoodSize.findMany({ where:{ id:{ in:ids }, finish_goods:{ some:{} } }, select:{ size:true } })` → 400 bila ada (sebut nilai ML); `deleteMany`; count 0 → 404
  - [ ] Helper `rethrowPrismaError`: P2002 → `ApiError(400, "Ukuran tersebut sudah tersedia")`; P2025 → 404

## Fase BE-4 — Controller & Route

- [ ] Buat `api/src/modules/application/inventory/fg/size/size.controller.ts`:
  - [ ] `listHandler` — `getValidated("query")` → `sizeService.list` → `sendSuccess(200, {data, len})`
  - [ ] `detailHandler` — `getValidated("param")` → `sizeService.detail` → `sendSuccess(200)`
  - [ ] `createHandler` — `getValidated("json")` → `sizeService.create` → `logActivity("CREATE", "FG Size: ${size}")` → `sendSuccess(201)`
  - [ ] `updateHandler` — `getValidated("param","json")` → `sizeService.update` → `logActivity("UPDATE", "FG Size #${id}: ${size}")` → `sendSuccess(200)`
  - [ ] `deleteHandler` — `getValidated("param")` → `sizeService.deleteSize` → `logActivity("DELETE", "FG Size #${id}")` → `sendSuccess(200, {deleted})`
  - [ ] `bulkDeleteHandler` — `getValidated("json")` → `sizeService.bulkDelete` → `logActivity("DELETE", "Bulk delete FG Size (${ids.length} items)")` → `sendSuccess(200, {deleted})`
- [ ] Buat `api/src/modules/application/inventory/fg/size/size.route.ts`:
  - [ ] `sizeRoute.delete("/bulk", validate("json", BulkIdsFGSizeSchema), bulkDeleteHandler)` — **sebelum `/:id`**
  - [ ] `sizeRoute.get("/", validate("query", QueryFGSizeSchema), listHandler)`
  - [ ] `sizeRoute.post("/", validate("json", RequestFGSizeSchema), createHandler)`
  - [ ] `sizeRoute.get("/:id", validate("param", RequestFGSizeParamSchema), detailHandler)`
  - [ ] `sizeRoute.put("/:id", validate("param", ...), validate("json", RequestFGSizeSchema.partial()), updateHandler)`
  - [ ] `sizeRoute.delete("/:id", validate("param", RequestFGSizeParamSchema), deleteHandler)`
  - [ ] `export default sizeRoute`
- [ ] Mount di `fg.route.ts`: `fgRoute.route("/sizes", sizeRoute)` **sebelum** `fgRoute.get("/:id", …)`

## Fase BE-5 — Test + verifikasi

- [ ] `api/src/test/inventory/fg/size/size.route.test.ts` (full flow + auth gate 401/403 + FK-guard 400)
- [ ] Contract test: `ResponseFGSizeSchema.safeParse(response)` lolos di semua endpoint
- [ ] `rtk tsc --noEmit` clean
- [ ] `bun test src/test/inventory/fg/size` hijau
- [ ] Tambah folder `Inventory → FG → Sizes` di Postman

## Fase FE — `frontend-dev-flow`

- [ ] `app/src/features/inventory/fg/size/size.schema.ts` — mirror §2 `frontend-integration.md`
- [ ] `app/src/features/inventory/fg/size/size.service.ts` — 6 fungsi terekspor
- [ ] `app/src/features/inventory/fg/size/size.queries.ts` — `inventoryFgSizeQueries` factory
- [ ] `app/src/features/inventory/fg/size/use.size.ts` — 5 hook split
- [ ] Route entry `app/src/app/(application)/inventory/fg/sizes/index.tsx` + `[id].tsx`
- [ ] Komponen (List table, Form dialog, Bulk-delete confirm)
- [ ] Test FE (`frontend-testing`)
- [ ] Verifikasi diff schema FE↔BE = 0
