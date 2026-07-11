# TODO — Inventory / FG (Finished Goods)

> Checklist implementasi layer-by-layer. Kontrak: [`./README.md`](./README.md) (BE) + [`./frontend-integration.md`](./frontend-integration.md) (FE).
> BE = `backend-dev-flow` (DB → schema → service → controller/route → test). FE = `frontend-dev-flow` (schema → service → queries → hooks → UI).
> Endpoint **belum boleh dipakai FE** sampai lolos gate §C ([`./frontend-integration.md §9`](./frontend-integration.md)).

**Status global:** 🟢 **Backend FG SELESAI (BE-0…BE-5) & di `main`** — DB + util + schema + service + controller/route + test (52 test FG: 20 service + 12 route + 20 lib/util util sebelumnya). Endpoint live di `/api/app/inventory/fg`. Berikutnya: **Fase FE** (`frontend-dev-flow`) — mirror schema, service, queries, hooks, komponen.

---

## Fase BE-0 — Database (`backend-database`) ✅
- [x] Tambah enum `GENDER { WOMEN MEN UNISEX }` & `FGStatus { PENDING ACTIVE FAVOURITE }` di `api/prisma/schema.prisma`.
- [x] Tambah model `FinishGood` (FG), `FinishGoodSize`, `FinishGoodType` (lihat README §5 — termasuk `@@index([deleted_at])`, tanpa `unit_id`/relasi modul belum-ada).
- [x] `cd api && bunx prisma migrate dev --name inventory_fg_init` (`20260525084012_inventory_fg_init`) + `bunx prisma generate`.
- [x] Verifikasi `src/generated/prisma/enums.ts` mengekspor `GENDER` & `FGStatus`.
- [x] Global doc di-update: `DATABASE.md` + `CONVENTIONS.md §3` (`products`→`finish_goods`). Merged ke `main`.

## Fase BE-1 — Lib / util ✅
> BE-1 selesai — 3 util + 6 test (`bun test src/test/lib` hijau), `exceljs@4.4.0` terinstal. Merged ke `main`.
- [x] `bun add exceljs` (export CSV, dipakai BE-3) — `exceljs@4.4.0`, kompatibel Bun.
- [x] `api/src/lib/utils/pagination.ts` — `GetPagination(page, take)` → `{ skip, take }` (+ test).
- [x] `api/src/lib/utils/upsert-size.ts` — `getOrCreateSize(tx, sizeMl)` → `id` (atomic `upsert FinishGoodSize.size`) (+ test).
- [x] `api/src/lib/utils/upsert-slug.ts` — `getOrCreateSlug(model, name)` generik (delegate `{upsert}`, dipakai `tx.finishGoodType` & lookup RM) → `id` (`normalizeSlug` + atomic upsert) (+ test).

## Fase BE-2 — Schema (`backend-schema-dto`) ✅
> BE-2 selesai — `fg.schema.ts` dibuat, `tsc` clean, parse sanity OK (defaults/coerce/response "60 ML"). Doc §3 + frontend-integration §1/§2 disinkronkan verbatim ke kode (BE=doc=FE mirror). Merged ke `main`.
- [x] `api/src/modules/application/inventory/fg/fg.schema.ts`:
  - [x] Request: `RequestFGSchema` (+ `RequestFGDTO = z.input`). Pesan error pakai idiom Zod 4 (`{ error }`); `z_value`/`lead_time` pakai `z.coerce.number`.
  - [x] Response: `ResponseFGSchema` (+ `ResponseFGDTO`), `ResponseFGDetailSchema = ResponseFGSchema` (ramping). Blok recipes/stock dicatat komentar untuk fase berikutnya (tidak diimplement).
  - [x] Query: `QueryFGSchema` (+ `QueryFGDTO`) — `take` max **100**, param `trash`.
  - [x] Bulk/param: `BulkStatusFGSchema`, `BulkIdsFGSchema`, `StatusParamFGSchema` (+ `StatusParamFGDTO`), `RequestFGParamSchema` (+ `RequestFGParamDTO`).

## Fase BE-3 — Service (`backend-service`) — TDD ✅ (di branch `feat/inventory-fg-be3`)
> Selesai & terverifikasi: `fg.service.ts` (sibling 1:1 `rm.service.ts`), **20/20 test hijau** (`bun test src/test/inventory/fg`), `tsc` clean. Fix BE-2: `RequestFGDTO` → `z.infer` (coerce output untuk service, samakan dgn RM). ⚠️ **Belum merge ke `main`** — `setup.ts`/`schema.prisma` shared dgn kerja RM yang belum di-commit (lihat spec §7); merge menunggu keputusan urutan.
- [x] Test dulu (`src/test/inventory/fg/fg.service.test.ts`), lalu `fg.service.ts` (fungsi terekspor):
  - [x] `buildFGWhere` (default `deleted_at: null`; `trash` → `{ not: null }`; filter type/size/gender/status; search ILIKE).
  - [x] `buildFGOrderBy` (whitelist; `type`→`type.name`, `size`→`size.size`).
  - [x] `create` — `$transaction(getOrCreateSize + getOrCreateSlug + finishGood.create)`; P2002 → `ApiError(400)`; Decimal→Number.
  - [x] `update` — partial; pertahankan code/type/size lama; P2002 → 400; 404 bila tak ada.
  - [x] `status` / `bulkStatus` — set `FGStatus` (item aktif saja; status-on-trash → 400); 404 / count 0.
  - [x] `softDelete` / `bulkDelete` — `deleted_at = now()` (+ guard 400 ganda); `restore` — `deleted_at = null` (+ guard 400 non-deleted).
  - [x] `clean` — `deleteMany({ deleted_at: { not: null } })`; kosong → 400. (Cascade lintas-modul ditunda.)
  - [x] `list` — pagination + map DTO (Decimal→Number, `size`→`"60 ML"`, `type`→nama).
  - [x] `detail` — ramping (FG + type + size); 404.
  - [x] `exportCsv` — reuse `list()` + `visibleColumns` + `EXPORT_MAX_ROWS` guard → `workbook.csv.writeBuffer()`.

## Fase BE-4 — Controller & Route (`backend-controller-routes`) ✅
> Selesai — sibling 1:1 `rm.controller.ts`/`rm.route.ts`. `tsc` exit 0. Route test (`app.request()`) ditahan ke BE-5 (sesuai keputusan).
- [x] `fg.controller.ts` — 11 handler fn terekspor: `getValidated<T>`, panggil `fgService.*`, `logActivity(c, ...)`, `ApiResponse.sendSuccess(c, data, <code>, query?)`. exportHandler = `c.body(buffer as unknown as ArrayBuffer)` + header `text/csv` (`data-finish-goods.csv`).
- [x] `fg.route.ts` — `new Hono()`; **path spesifik sebelum `/:id`**; `validate(...)`; `status/:id` pakai `validate("param") + validate("query", StatusParamFGSchema)`; `export default fgRoute`.
- [x] `inventory.route.ts` parent — tambah `route("/fg", fgRoute)` (gate `authMiddleware + requireActive` sudah ada, diwarisi). Parent dibuat saat RM landing.
- [x] Mount: `app.routes.ts` sudah `route("/inventory", inventoryRoute)` + `app.ts` mount app.routes → FG reachable di `/api/app/inventory/fg`.

## Fase BE-5 — Route test + verifikasi ✅
> Selesai — **FG suite 32/32 hijau** (20 service + 12 route), `tsc` exit 0. Dikerjakan langsung di `main`.
- [x] `src/test/inventory/fg/fg.route.test.ts` (`app.request()` full flow + auth gate 401/403, status/trash, bulk, export). Mirror SOP `rm.route.test.ts`.
- [x] **Contract test** (gate §C): response create lolos `ResponseFGSchema.safeParse()` + cek `size="60 ML"`/`type`/`status`.
- [x] `bunx tsc --noEmit` clean · `bun test src/test/inventory/fg` hijau (32/32).
- [x] Postman folder `Inventory → FG` — body Create/Update sudah real (code/name/size/type/gender/status/…; tanpa product_type/review_period).

## Sub-modul
- [x] **Import (CSV/XLSX async)** — BE selesai, lihat [`./import/TODO.md`](./import/TODO.md).
- [ ] **Sheet sync (Google Sheets)** 🟡 PLANNED — spec [`../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md`](../../../superpowers/specs/2026-06-04-fg-sheet-sync-design.md); checklist BE-0…BE-6 + FE di [`./sheet/TODO.md`](./sheet/TODO.md).
- [ ] **Size CRUD** — placeholder ([`./size/`](./size/)).
- [ ] **Type CRUD** — placeholder ([`./type/`](./type/)).

---

## Fase FE — `frontend-dev-flow` (setelah BE integration-ready)
- [ ] `fg.schema.ts` (mirror 1:1, **diff vs BE = 0**; `@/shared/types` ekspor `GENDER`/`FGStatus`).
- [ ] `fg.service.ts` (fungsi terekspor, `apiFetch`; export CSV raw fetch+blob).
- [ ] `fg.queries.ts` (queryOptions factory) + route loader.
- [ ] `use.fg.ts` (5 hooks: READ/WRITE/ACTION/TableState/QueryWrapper).
- [ ] Komponen (List/Form/Dialog/Columns/Trash toggle) → `frontend-dev-flow` + `frontend-ui-design`.
- [ ] Test FE (Vitest + RTL) → `frontend-testing`.
- [ ] Update gate §C table → ✅ Ready per endpoint.
