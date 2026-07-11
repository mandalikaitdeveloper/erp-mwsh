# TODO — Inventory / RM / Supplier

> Checklist layer-by-layer. Kontrak: [`./README.md`](./README.md) (BE) + [`./frontend-integration.md`](./frontend-integration.md) (FE).
> BE = `backend-dev-flow`. FE = `frontend-dev-flow`. Endpoint belum boleh dipakai FE sampai lolos gate §C ([`./frontend-integration.md §9`](./frontend-integration.md)).

**Status global:** ✅ **BACKEND SELESAI** (Fase BE-2…BE-5 implemented & hijau: 22 test pass, `rtk tsc` bersih). **Fase FE belum** → `frontend-dev-flow`.

---

## Fase BE-0 — Database (`backend-database`)
- [x] Model `Supplier` + `SupplierMaterial` + enum `SupplierSource` **sudah ada** (migrate `inventory_rm_init`). **Tidak ada migration baru** (hard-delete, tanpa `deleted_at`/`status`).

## Fase BE-1 — Lib / util
- [x] `normalizeSlug`, `GetPagination` sudah ada (dari RM). Tidak ada util baru.

## Fase BE-2 — Schema (`backend-schema-dto`)
- [x] `api/src/modules/application/inventory/rm/supplier/supplier.schema.ts`:
  - [x] `RequestSupplierSchema` (+ `RequestSupplierDTO = z.infer` di BE; FE mirror `z.input`).
  - [x] `QuerySupplierSchema` (+ DTO) — `take` max **100**, sort whitelist `country/name/updated_at/created_at`.
  - [x] `BulkIdsSupplierSchema`, `RequestSupplierParamSchema`.
  - [x] `ResponseSupplierMaterialLinkSchema` + `ResponseSupplierSchema` (nested; `unit_price`/`min_buy` number).

## Fase BE-3 — Service (`backend-service`) — TDD
- [x] Test dulu (`src/test/inventory/rm/supplier/supplier.service.test.ts`), lalu `supplier.service.ts` (fungsi terekspor):
  - [x] `create` — `slug = normalizeSlug(name)`; P2002 phone→400 / slug→400; lainnya→400.
  - [x] `update` — partial; recompute slug bila `name` berubah; P2025 → 404.
  - [x] `detail` — `SUPPLIER_SELECT` + nested `supplier_materials.raw_material`; 404 bila tak ada.
  - [x] `list` — pagination + search (name/phone/country) + sort + nested; Decimal→Number.
  - [x] `deleteSupplier` — FK-guard via `supplierMaterial.count`; dipakai → 400; aman → `{deleted:1}`; 404.
  - [x] `bulkDelete` — guard via `supplier.findMany({ supplier_materials: { some:{} } })`; dipakai → 400 (sebut nama); `deleteMany`; count 0 → 404.
  - [x] `rethrowPrismaError` — P2002 (target phone/slug) → 400; P2025 → 404.

## Fase BE-4 — Controller & Route (`backend-controller-routes`)
- [x] `supplier.controller.ts` — handler fn terekspor; `getValidated`; `logActivity` (lihat README §9); `sendSuccess` (201 create, 200 sisanya).
- [x] `supplier.route.ts` — `new Hono()`; `/bulk` **sebelum** `/:id`; `validate(...)`; `export default supplierRoute`.
- [x] `rm.route.ts` — tambah `rmRoute.route("/suppliers", supplierRoute)` **sebelum** `rmRoute.get("/:id", …)`.

## Fase BE-5 — Route test + verifikasi
- [x] `src/test/inventory/rm/supplier/supplier.route.test.ts` (full flow + auth gate 401/403 + FK-guard 400).
- [x] **Contract test** (gate §C): response asli lolos `ResponseSupplierSchema.safeParse()`.
- [x] `rtk tsc --noEmit` clean · `bun test src/test/inventory/rm/supplier` hijau.
- [x] Update Postman folder `Inventory → RM → Suppliers` (sudah di-bootstrap; isi body example real).

## Fase FE — `frontend-dev-flow` (setelah BE integration-ready)
- [ ] `supplier.schema.ts` (mirror 1:1, **diff vs BE = 0**; `@/shared/types` ekspor `SupplierSource`).
- [ ] `supplier.service.ts` (fungsi terekspor; tanpa export/trash/status).
- [ ] `supplier.queries.ts` (queryOptions factory) + route loader.
- [ ] `use.supplier.ts` (5 hooks: READ/WRITE/ACTION(delete+bulkDelete)/TableState/QueryWrapper).
- [ ] Komponen (List/Form/Dialog/Columns + tampilan RM terkait) → `frontend-dev-flow` + `frontend-ui-design`.
- [ ] Test FE → `frontend-testing`.
- [ ] Update gate §C table → ✅ Ready per endpoint.
</content>
