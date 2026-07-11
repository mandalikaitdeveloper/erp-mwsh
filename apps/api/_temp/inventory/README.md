# Module: Inventory

> **Status:** 🟡 **PARTIAL (docs-first).** **FG** & **RM** (core + sub-modul: size/type/import/issuance, unit/category/supplier/import) **BE selesai & di `main`** (FE TBD). Turunan lain (recipes/BOM, dst.) **masih rancangan** — menyusul via `backend-dev-flow` saat dikerjakan. Status detail per-scope ada di tabel di bawah. Referensi arsitektur: `api_temp/src/module/application/inventory/`.

**Base path**: `/api/app/inventory` (modul application kedua setelah `me`).
**Source (rencana)**: `api/src/modules/application/inventory/` — satu router parent `inventory.route.ts` me-mount tiap scope (`fg`, `rm`, …) + gate `authMiddleware + requireActive` diwarisi sub-route (pola modul `me`).
**Mount (rencana)**: `app.route("/api/app/inventory", inventoryRoute)` di `api/src/app.ts`.

> **Inventory = grouping routing saja.** Tidak ada fitur/endpoint di level root `/api/app/inventory` — semua fitur hidup di sub-modul (`fg`, nanti `rm`, dst.). Karena itu **tidak ada `frontend-integration.md` level-modul**; kontrak BE→FE lengkap ada di tiap scope (`fg/frontend-integration.md`). Konvensi lintas-scope cukup merujuk dokumen global.

Modul inventory mengelola data master & stok barang: **Finished Goods (FG)**, **Raw Material (RM)**, serta turunannya (recipes/BOM, stok gudang & outlet, transfer, issuance, dst.). **FG** & **RM** (core + sub-modul lookup CRUD unit/category/supplier/size/type + import async + FG issuance) sudah **BE-implemented**; turunan lain (recipes/BOM, dst.) masih rancangan.

---

## Sub-modul (scope)

| Scope | Base path | Prisma model | Status | Doc |
| :--- | :--- | :--- | :--- | :--- |
| **FG** (Finished Goods) | `/api/app/inventory/fg` | `FinishGood`, `FinishGoodSize`, `FinishGoodType` | ✅ BE implemented (FE TBD) | [`./fg/README.md`](./fg/README.md) · [`./fg/frontend-integration.md`](./fg/frontend-integration.md) |
| **RM** (Raw Material) | `/api/app/inventory/rm` | `RawMaterial`, `Unit` (shared FG), `RawMatCategories`, `Supplier`, `SupplierMaterial` | ✅ BE implemented (FE TBD) | [`./rm/README.md`](./rm/README.md) · [`./rm/frontend-integration.md`](./rm/frontend-integration.md) |
| **FG · Size** (sub) | `/api/app/inventory/fg/sizes` | `FinishGoodSize` | ✅ BE implemented (FE TBD) — CRUD lookup; hard-delete + FK-guard; 68/68 tests pass | [`./fg/size/README.md`](./fg/size/README.md) · [`./fg/size/frontend-integration.md`](./fg/size/frontend-integration.md) |
| **FG · Type** (sub) | `/api/app/inventory/fg/types` | `FinishGoodType` | ✅ BE implemented (FE TBD) — CRUD lookup; hard-delete + FK-guard; 68/68 tests pass | [`./fg/type/README.md`](./fg/type/README.md) · [`./fg/type/frontend-integration.md`](./fg/type/frontend-integration.md) |
| **FG · Import** (sub) | `/api/app/inventory/fg/import` | `FinishGood` + masters (BullMQ + Redis) | ✅ BE implemented (FE TBD) — async CSV/XLSX; skip/update mode + restore-warning | [`./fg/import/README.md`](./fg/import/README.md) · [`./fg/import/frontend-integration.md`](./fg/import/frontend-integration.md) |
| **FG · Issuance** (sub, FG-only) | `/api/app/inventory/fg/issuance` | `FGIssuance`, enum `IssuanceType` | ✅ BE implemented (FE TBD) — manual entry agregat pengeluaran FG per bulan × channel (forecast input); lock manual admin (per-row/period-wide); cutover legacy `ALL` → channeled via const `ISSUANCE_CHANNELED_FROM_PERIOD=24318`; full Prisma ORM + Serializable isolation utk race | [`./fg/issuance/README.md`](./fg/issuance/README.md) · [`./fg/issuance/frontend-integration.md`](./fg/issuance/frontend-integration.md) · [`./fg/issuance/TODO.md`](./fg/issuance/TODO.md) |
| **FG · Issuance · Import** (sub) | `/api/app/inventory/fg/issuance/import` | (writes ke `FGIssuance` existing) | ✅ BE implemented (FE TBD) — async BullMQ + 4 endpoint (preview 201, get-preview 200, execute 202, status 200); CSV/XLSX (3-kolom CODE\|PRODUK?\|TOTAL); period/type/mode global di execute body; admin/superadmin/dev via NEW `requireRole` middleware; lock guard skip+report; 54/54 tests pass | [`./fg/issuance/import/README.md`](./fg/issuance/import/README.md) · [`./fg/issuance/import/frontend-integration.md`](./fg/issuance/import/frontend-integration.md) · [`./fg/issuance/import/TODO.md`](./fg/issuance/import/TODO.md) |
| **Unit** (UOM master, shared FG+RM) | `/api/app/inventory/units` | `Unit` | ✅ BE implemented (FE TBD) — pindah dari `rm/unit/` (2026-06-05), FG-FK guard | [`./unit/README.md`](./unit/README.md) · [`./unit/frontend-integration.md`](./unit/frontend-integration.md) |
| **RM · Category** (sub) | `/api/app/inventory/rm/categories` | `RawMatCategories` | ✅ BE implemented (FE TBD, tanpa status) | [`./rm/category/README.md`](./rm/category/README.md) · [`./rm/category/frontend-integration.md`](./rm/category/frontend-integration.md) |
| **RM · Supplier** (sub) | `/api/app/inventory/rm/suppliers` | `Supplier` | ✅ BE implemented (FE TBD) | [`./rm/supplier/README.md`](./rm/supplier/README.md) · [`./rm/supplier/frontend-integration.md`](./rm/supplier/frontend-integration.md) |
| **RM · Import** (sub) | `/api/app/inventory/rm/import` | `RawMaterial` + masters (BullMQ + Redis) | ✅ BE implemented (FE TBD) | [`./rm/import/README.md`](./rm/import/README.md) · [`./rm/import/frontend-integration.md`](./rm/import/frontend-integration.md) |
| **Monitoring · FG Stock** | `/api/app/inventory/monitoring/fg` | `FGStock`, `StockMovement` (polymorphic) | ✅ BE implemented (FE TBD) — list pivot + summary + adjust IN/OUT + movement ledger immutable + correct | [`./monitoring/fg/README.md`](./monitoring/fg/README.md) · [`./monitoring/fg/frontend-integration.md`](./monitoring/fg/frontend-integration.md) |
| **Monitoring · RM Stock** | `/api/app/inventory/monitoring/rm` | `RMStock`, `StockMovement` (polymorphic) | ✅ BE implemented (FE TBD) — paralel FG; lokasi RM-only (WH RAW_MATERIAL) | [`./monitoring/rm/README.md`](./monitoring/rm/README.md) · [`./monitoring/rm/frontend-integration.md`](./monitoring/rm/frontend-integration.md) |
| **Transaction · Transfer · FG** | `/api/app/inventory/transaction/transfer/fg` | `FGTransfer`, `FGTransferItem`, `FGTransferPhoto` + `StockMovement` (ref_type=FG_TRANSFER) | ✅ BE implemented (FE TBD) — 8-state workflow + multi-cycle qty; WH FG ↔ WH FG, WH FG → Outlet; REJECTED terminal — Return module deferred | [`./transaction/README.md`](./transaction/README.md) · [`./transaction/transfer/fg/README.md`](./transaction/transfer/fg/README.md) · [`./transaction/transfer/fg/frontend-integration.md`](./transaction/transfer/fg/frontend-integration.md) |
| **Transaction · Transfer · RM** | `/api/app/inventory/transaction/transfer/rm` | `RMTransfer`, `RMTransferItem`, `RMTransferPhoto` + `StockMovement` (ref_type=RM_TRANSFER) | ✅ BE implemented (FE TBD) — WH RM ↔ WH RM; qty Decimal(18,2) toleransi 0.0001; reuse `transfer-workflow.ts` + `buildHistoryFromStages` (computed history, shared dengan FG) | [`./transaction/transfer/rm/README.md`](./transaction/transfer/rm/README.md) · [`./transaction/transfer/rm/frontend-integration.md`](./transaction/transfer/rm/frontend-integration.md) |
| **Period Close** | `/api/app/inventory/period` | `InventoryPeriod`, `StockSnapshot` | ✅ BE implemented (FE TBD) — tutup periode per-lokasi per-bulan setelah Stock Opname APPROVED; snapshot qty frozen + movement ledger queryable; 28 tests pass | [`./period/README.md`](./period/README.md) · [`./period/frontend-integration.md`](./period/frontend-integration.md) |

> FG · **Size** & **Type** BE selesai (CRUD lookup, clone SOP RM unit; hard-delete + FK pre-check; FE TBD). FG · **Import** async pipeline CSV/XLSX (sibling 1:1 RM import) dengan `mode` skip/update + restore-from-trash warning. FG create/update tetap meng-_inline-create_ `FinishGoodSize` & `FinishGoodType` via `getOrCreate*` — sub-modul size/type menambah manajemen eksplisit (rename/hapus/list), berdampingan dgn inline-create.

---

## Konvensi se-modul

Karena inventory hanya grouping routing, konvensi boundary (casing, tanggal, pagination, envelope), error, dan auth **tidak diduplikasi** di level modul — tiap scope merujuk langsung ke dokumen global:

- [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md) · [`../../DATABASE.md`](../../DATABASE.md)

Konvensi FE spesifik scope (queryKey `["inventory.fg", …]`, enum re-derive, dll.) ditulis di kontrak per-scope: [`./fg/frontend-integration.md`](./fg/frontend-integration.md).

## Referensi

- Skill: `module-documentation` (dokumen ini), `backend-dev-flow`, `frontend-dev-flow`.
- Arsitektur referensi (porting): `api_temp/src/module/application/inventory/fg/`.
