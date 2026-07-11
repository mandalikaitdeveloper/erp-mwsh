# TODO — Inventory / Unit

## 2026-06-05 — Pindah lokasi + FG-FK guard ✅

- [x] Pindah dari `inventory/rm/unit/` ke `inventory/unit/` (source, test, docs)
- [x] Route remount `/api/app/inventory/units` (was `/inventory/rm/units`)
- [x] `deleteUnit` + `bulkDelete` cek FK ke FG juga (sebelumnya RM-only — silent SetNull bug)
- [x] Error message updated: `"Satuan masih digunakan: ${rmCount} Raw Material, ${fgCount} Finished Goods"`
- [x] Bulk error: `"Beberapa unit (...) masih digunakan oleh Raw Material atau Finished Goods"`
- [x] `rethrowPrismaError` P2003 message updated
- [x] Test FG-FK guard +3 (FG-only, RM+FG mix, bulk FG-only) — all pass

---

> Kontrak: [`./README.md`](./README.md) + [`./frontend-integration.md`](./frontend-integration.md). BE = `backend-dev-flow`, FE = `frontend-dev-flow`.

**Status global:** ✅ **BACKEND SELESAI** (Fase BE-2…BE-5 implemented & hijau; bagian dari 70 test RM, `rtk tsc` bersih). **Fase FE belum** → `frontend-dev-flow`.

---

## Fase BE-0/BE-1 — DB & util
- [x] Model `Unit` (sebelumnya `UnitRawMaterial`, kemudian merge jadi shared FG+RM). Migrasi terakhir: `rm_unit_nullable_setnull` (2026-06-05).
- [x] `normalizeSlug`, `GetPagination` sudah ada.

## Fase BE-2 — Schema
- [x] `unit/unit.schema.ts`: `RequestUnitSchema`, `QueryUnitSchema` (take max 100, sort `name/slug/id`), `BulkIdsUnitSchema`, `RequestUnitParamSchema`, `ResponseUnitSchema`.

## Fase BE-3 — Service (TDD)
- [x] Test dulu (`src/test/inventory/rm/unit/unit.service.test.ts`), lalu `unit.service.ts` (fungsi terekspor):
  - [x] `create` — `slug = normalizeSlug(name.trim())`; P2002 → 400.
  - [x] `update` — name wajib (400 bila absent); recompute slug; P2025 → 404.
  - [x] `detail` — 404 bila tak ada.
  - [x] `list` — search name/slug + sort + pagination.
  - [x] `deleteUnit` — FK-guard `rawMaterial.count({ unit_id })`; dipakai → 400; aman → `{deleted:1}`; 404.
  - [x] `bulkDelete` — guard via `unitRawMaterial.findMany({ raw_material: { some:{} } })`; dipakai → 400 (sebut nama); count 0 → 404.

## Fase BE-4 — Controller & Route
- [x] `unit.controller.ts` — handler terekspor; `getValidated`; `logActivity`; `sendSuccess` (201 create, 200 sisanya).
- [x] `unit.route.ts` — `/bulk` sebelum `/:id`; `export default unitRoute`.
- [x] `rm.route.ts` — `rmRoute.route("/units", unitRoute)` sebelum `/:id`.

## Fase BE-5 — Test + verifikasi
- [x] `unit.route.test.ts` (full flow + auth gate + FK-guard 400).
- [x] Contract `ResponseUnitSchema.safeParse()`.
- [x] `rtk tsc --noEmit` clean · `bun test src/test/inventory/rm/unit` hijau.
- [x] Postman `Inventory → RM → Units`.

## Fase FE — `frontend-dev-flow`
- [ ] `unit.{schema,service,queries}.ts` + `use.unit.ts` (5 hooks) + komponen + test FE.
</content>
