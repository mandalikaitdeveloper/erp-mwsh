# TODO — Inventory / RM / Category

> Kontrak: [`./README.md`](./README.md) + [`./frontend-integration.md`](./frontend-integration.md). BE = `backend-dev-flow`, FE = `frontend-dev-flow`.

**Status global:** ✅ **BACKEND SELESAI** (Fase BE-2…BE-5 implemented & hijau; bagian dari 70 test RM, `rtk tsc` bersih). **Fase FE belum** → `frontend-dev-flow`.

---

## Fase BE-0/BE-1 — DB & util
- [x] Model `RawMatCategories` sudah ada (`inventory_rm_init`, **tanpa kolom `status`**). Tanpa migration baru.
- [x] `normalizeSlug`, `GetPagination` sudah ada.

## Fase BE-2 — Schema
- [x] `category/category.schema.ts`: `RequestCategorySchema` (name only, **tanpa status**), `QueryCategorySchema` (take max 100, sort `name/created_at/updated_at`, **tanpa filter status**), `BulkIdsCategorySchema`, `RequestCategoryParamSchema`, `ResponseCategorySchema` (+ timestamps).

## Fase BE-3 — Service (TDD)
- [x] Test dulu (`src/test/inventory/rm/category/category.service.test.ts`), lalu `category.service.ts` (fungsi terekspor):
  - [x] `create` — `slug = normalizeSlug(name.trim())`; P2002 → 400.
  - [x] `update` — name wajib (400 bila absent); recompute slug; P2025 → 404. **Tanpa changeStatus.**
  - [x] `detail` — 404 bila tak ada.
  - [x] `list` — search name/slug + sort + pagination (**tanpa filter status**).
  - [x] `deleteCategory` — FK-guard `rawMaterial.count({ raw_mat_categories_id })`; dipakai → 400; aman → `{deleted:1}`; 404.
  - [x] `bulkDelete` — guard via `rawMatCategories.findMany({ raw_mat: { some:{} } })`; dipakai → 400 (sebut nama); count 0 → 404.

## Fase BE-4 — Controller & Route
- [x] `category.controller.ts` — handler terekspor; `getValidated`; `logActivity`; `sendSuccess` (201 create, 200 sisanya). **Tanpa changeStatus handler.**
- [x] `category.route.ts` — `/bulk` sebelum `/:id`; `export default categoryRoute`. **Tanpa `PATCH /:id/status`.**
- [x] `rm.route.ts` — `rmRoute.route("/categories", categoryRoute)` sebelum `/:id`.

## Fase BE-5 — Test + verifikasi
- [x] `category.route.test.ts` (full flow + auth gate + FK-guard 400).
- [x] Contract `ResponseCategorySchema.safeParse()`.
- [x] `rtk tsc --noEmit` clean · `bun test src/test/inventory/rm/category` hijau.
- [x] Postman `Inventory → RM → Categories`.

## Fase FE — `frontend-dev-flow`
- [ ] `category.{schema,service,queries}.ts` + `use.category.ts` (5 hooks) + komponen + test FE.
</content>
