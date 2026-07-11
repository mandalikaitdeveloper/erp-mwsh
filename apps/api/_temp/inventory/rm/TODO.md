# TODO — Inventory / RM (Raw Material)

> Checklist implementasi layer-by-layer. Kontrak: [`./README.md`](./README.md) (BE) + [`./frontend-integration.md`](./frontend-integration.md) (FE).
> BE = `backend-dev-flow` (DB → schema → service → controller/route → test). FE = `frontend-dev-flow` (schema → service → queries → hooks → UI).
> Endpoint **belum boleh dipakai FE** sampai lolos gate §C ([`./frontend-integration.md §9`](./frontend-integration.md)).

**Status global:** ✅ **BACKEND SELESAI** (Fase BE-0…BE-5 implemented & hijau: migration `inventory_rm_init`, 22 test pass, `rtk tsc` bersih untuk scope RM). **Fase FE belum** → `frontend-dev-flow`.

---

## Fase BE-0 — Database (`backend-database`)
- [x] Tambah enum `SupplierSource { LOCAL IMPORT }` di `api/prisma/schema.prisma` (dipakai `Supplier.source`).
- [x] Tambah model `RawMaterial`, `UnitRawMaterial`, `RawMatCategories`, `Supplier`, `SupplierMaterial` (lihat README §5 — termasuk `@@index([deleted_at, updated_at])`; relasi modul belum-ada dibuang; `RawMatCategories` & `SupplierMaterial` **tanpa kolom `status`** — lifecycle via `deleted_at` RawMaterial).
- [x] `cd api && bunx prisma migrate dev --name inventory_rm_init` + `bunx prisma generate`.
- [x] Verifikasi `src/generated/prisma/enums.ts` mengekspor `SupplierSource`.
- [x] (Global doc di-update bila perlu: `DATABASE.md` tambah RM + relasi supplier.)

## Fase BE-1 — Lib / util
- [x] `bun add exceljs` (kalau belum dari FG) — export CSV.
- [x] `api/src/lib/utils/pagination.ts` — `GetPagination(page, take)` → `{ skip, take }` (reuse dari FG bila sudah ada).
- [x] `api/src/lib/utils/upsert-slug.ts` — `getOrCreateSlug(model, name)` → id (slugify + upsert by slug; dipakai unit & category).
- [x] `api/src/lib/utils/upsert-supplier.ts` — `getOrCreateSupplier(tx, { name, country, source })` → `supplier_id` (slugify nama → upsert by slug; default `addresses: ""`).
- [x] `api/src/lib/index.ts` — `normalizeSlug(name)` (kalau belum ada).

## Fase BE-2 — Schema (`backend-schema-dto`)
- [x] `api/src/modules/application/inventory/rm/rm.schema.ts`:
  - [x] `SupplierRefSchema` + `RequestSupplierMaterialSchema` (refine: `supplier_id` ATAU `supplier`).
  - [x] Request: `RequestRMSchema` (+ `RequestRMDTO = z.infer` di BE — service konsumsi data ter-parse; FE mirror pakai `z.input`).
  - [x] Response: `ResponseSupplierMaterialSchema`, `ResponseRMSchema` (+ `ResponseRMDTO`). `updated_at` **nullable**.
  - [x] Query: `QueryRMSchema` (+ `QueryRMDTO`) — `take` max **100**, param `trash`, `sortOrder` default `desc`.
  - [x] Bulk/param: `BulkIdsRMSchema`, `RequestRMParamSchema`.

## Fase BE-3 — Service (`backend-service`) — TDD
- [x] Test dulu (`src/test/inventory/rm/rm.service.test.ts`), lalu `rm.service.ts` (fungsi terekspor):
  - [x] `buildRMWhere` (default `deleted_at: null`; `trash` → `{ not: null }`; filter category_id/unit_id/supplier_id; search ILIKE name/barcode/unit/category/supplier).
  - [x] `buildRMOrderBy` (whitelist; `category`→`raw_mat_category.name`).
  - [x] `normalizeSuppliers` (set/clear/skip) + `syncSuppliers` (deleteMany notIn + upsert by `supplier_id_raw_material_id`).
  - [x] `create` — `$transaction(getOrCreateSlug(unit/category) + getOrCreateSupplier(inline) + rawMaterial.create + supplier_materials.createMany)`; P2002 → `ApiError(400)` barcode; P2003/P2025 → 404 supplier; Decimal→Number.
  - [x] `update` — partial; pertahankan unit/category lama; `suppliers` absent = skip, `[]` = clear; P2002 → 400; 404 bila tak ada.
  - [x] `softDelete` / `bulkDelete` — `deleted_at = now()`; sudah deleted → 400; bulk count 0 → 404.
  - [x] `hardDelete` / `bulkHardDelete` — `delete`/`deleteMany({ deleted_at: { not: null } })`; belum di trash → 400; bulk count 0 → 404; cascade `supplier_materials`. (Konsistensi dgn FG `force/:id` + `bulk/force`.)
  - [x] `restore` — `deleted_at = null`; belum deleted → 400.
  - [x] `clean` — `deleteMany({ deleted_at: { not: null } })`; kosong → 400. (Pre-check FK 409 lintas-modul ditunda.)
  - [x] `list` — pagination + map DTO (Decimal→Number, flatten suppliers).
  - [x] `detail` — RM + unit + category + suppliers[]; 404.
  - [x] `export` — `EXPORT_COLUMNS` + `visibleColumns` (+ grup `supplier_details`) + `EXPORT_MAX_ROWS` guard → `workbook.csv.writeBuffer()`. Header di-inline (tidak import dari modul import yang di-skip).

## Fase BE-4 — Controller & Route (`backend-controller-routes`)
- [x] `rm.controller.ts` — handler fn terekspor: `getValidated<T>(c, "json"|"query"|"param")`, panggil `rmService.*`, `logActivity(c, ...)` (lihat README §9), `ApiResponse.sendSuccess(c, data, <code>, query?)`. Export = `c.body(buffer)` + header `text/csv`. (+ `forceDeleteHandler` / `bulkForceDeleteHandler`.)
- [x] `rm.route.ts` — `new Hono()`; daftar **path spesifik sebelum `/:id`** (README §4: `/export`, `/bulk`, `/bulk/force`, `/restore/:id`, `/force/:id`, `/clean`); `validate("json"|"query"|"param", Schema)`; `export default rmRoute`.
- [x] `inventory.route.ts` parent — `use("*", authMiddleware, requireActive)` + `route("/rm", rmRoute)` (di samping `/fg`).
- [x] Pastikan mount `app.route("/api/app/inventory", inventoryRoute)` di `api/src/app.ts`.

## Fase BE-5 — Route test + verifikasi
- [x] `src/test/inventory/rm/rm.route.test.ts` (`app.request()` full flow + auth gate 401/403).
- [x] **Contract test** (gate §C): response asli lolos `ResponseRMSchema.safeParse()`.
- [x] `rtk tsc --noEmit` clean · `cd api && bun test src/test/inventory/rm` hijau.
- [x] Update Postman folder `Inventory → RM` (sudah di-bootstrap; isi body example real).

## Fase FE — `frontend-dev-flow` (setelah BE integration-ready)
- [ ] `rm.schema.ts` (mirror 1:1, **diff vs BE = 0**; `@/shared/types` ekspor `SupplierSource`).
- [ ] `rm.service.ts` (fungsi terekspor, `apiFetch`; export CSV raw fetch+blob; tanpa changeStatus/bulkStatus).
- [ ] `rm.queries.ts` (queryOptions factory) + route loader.
- [ ] `use.rm.ts` (5 hooks: READ/WRITE/ACTION/TableState/QueryWrapper).
- [ ] Komponen (List/Form multi-supplier/Dialog/Columns/Trash toggle) → `frontend-dev-flow` + `frontend-ui-design`.
- [ ] Test FE (Vitest + RTL) → `frontend-testing`.
- [ ] Update gate §C table → ✅ Ready per endpoint.
</content>
