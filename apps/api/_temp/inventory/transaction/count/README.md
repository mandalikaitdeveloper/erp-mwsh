# Inventory Transaction · Count (Stock Opname)

Modul **Count** = workflow rekonsiliasi stok fisik vs sistem per lokasi. Output utama: `StockMovement` (ref_type-typed) yang men-snapshot selisih (adjustment).

## Sub-scope per entity & lokasi

| Scope | Path | Status | Target `location.kind` | Stock model | Qty type | Lock policy |
|---|---|---|---|---|---|---|
| **FG (Warehouse)** | `fg/` | ✅ Implemented + revamped 2026-06-09 · **WAREHOUSE-only guard pending (spec 2026-06-10)** | `WAREHOUSE` (`warehouse_type=FINISH_GOODS`) | `FGStock` | `Int` | **Freeze** — semua transfer/issuance/import dikunci |
| **RM** | `rm/` | ✅ Implemented 2026-06-09 (mirror FG revamped) | `WAREHOUSE` (`warehouse_type=RAW_MATERIAL`) | `RMStock` | `Decimal(18,2)` | **Freeze** — semua mutasi RM dikunci |
| **Outlet** | `outlet/` | 📋 **Spec only 2026-06-10** — async POS reconciliation | `OUTLET` | `FGStock` | `Int` | **Hybrid** — POS tetap jalan, transfer in/out dikunci |

> **Pattern utama berubah 2026-06-10:** alih-alih satu modul FG Count yang handle WAREHOUSE + OUTLET, kita pisah jadi `fg/` (warehouse-only) dan `outlet/` (POS-aware async reconciliation). Lihat [spec Outlet Count](../../../../superpowers/specs/2026-06-10-outlet-count-async-reconciliation-design.md) §2 untuk 10 decision yang lock perubahan ini.

## Konvensi umum (semua Count)

- **Doc number prefix**: `OPN-FG` (FG warehouse), `OPN-RM` (RM), `OC-YYYYMM-NNN` (Outlet, snake_case berbeda karena state machine berbeda).
- **State machine 4-state** (FG-WH, RM): `DRAFT → COUNTING → REVIEW → APPROVED` + `CANCELLED`. Loop via `return-for-recount`.
- **State machine 5-state** (Outlet): `DRAFT → COUNTING → RECONCILING → REVIEW → APPROVED` + `CANCELLED`. Tambahan `RECONCILING` = tahap import CSV MOKA → derive `qty_pos_sold` / `qty_expected` / `qty_variance`. Tidak ada Reopen di semua varian — APPROVED terminal final.
- **Lock policy varian**:
  - **FG (warehouse) & RM**: lokasi dengan session aktif (DRAFT/COUNTING/REVIEW) menolak **semua mutasi stok** → 409. Konsumer `assertNoActiveFGCount`/`assertNoActiveRMCount`: Transfer (create + handleShipment + handleFulfillment), Monitoring movement.correct, Monitoring stock.adjust, Bulk stock import. 12 checkpoint total. Issuance FG di-skip (forecasting log, bukan mutasi stok).
  - **Outlet**: lokasi dengan session aktif (DRAFT/COUNTING/RECONCILING/REVIEW) menolak **transfer in/out + manual adjustment + bulk import** → 409 via `assertNoActiveOutletCount`. **POS path EXEMPT** — saat POS internal lahir, endpoint POS akan bypass lock dengan flag `bypassOutletCountLock=true`. Sementara POS belum ada, MOKA POS jalan offline & data ditarik via CSV import di tahap RECONCILING.
- **Form pickers (FE) — WAJIB pakai endpoint Master** (read-only foundation di [`../../master/`](../../master/README.md)). Berlaku untuk semua scope Count:

  | Form field | Endpoint | Hook (existing/TBD) | Scope |
  |---|---|---|---|
  | Location | `GET /master/warehouse?type=FINISH_GOODS` | `useWarehousePicker({ type: "FINISH_GOODS" })` | FG Count |
  | Location | `GET /master/warehouse?type=RAW_MATERIAL` | `useWarehousePicker({ type: "RAW_MATERIAL" })` | RM Count |
  | Location | `GET /master/outlet` | `useOutletPicker({ type? })` *(TBD)* | Outlet Count |
  | PIC (siapa pun aktif) | `GET /master/account?status=ACTIVE` | `useAccountPicker({ status: "ACTIVE" })` | semua scope |
  | FG row (Add Item Row) | `GET /master/fg` | `useFGPicker()` | FG/Outlet Count |
  | RM row (Add Item Row) | `GET /master/rm` | `useRMPicker()` | RM Count |

  **Aturan:** payload master ramping (id + label fields), single-key cache, agresif (stale 5–10 menit), tidak ada `?trash`. Jangan hardcode, jangan call endpoint manajemen penuh (`inventory/*`), jangan bikin endpoint lookup duplikat di count module.
- **Per-session access**: PIC ditentukan **per session** (assignment), bukan role. Manager menunjuk siapa pun aktif. Non-MANAGER/non-DEVELOPER hanya bisa lihat/edit session di mana `pic_account_id === currentUser.id` — selain itu → 404 (tidak leak).
- **Line-by-line approval**: tiap item count punya status sendiri. Session APPROVED tercapai saat **semua** items APPROVED dan **tidak ada** REJECTED.
- **REJECTED tidak bisa di-approve langsung**: harus lewat `return-for-recount` → reset ke COUNTING (Outlet juga reset `qty_pos_sold` + `pos_import_*`) → PIC ulang → Manager review lagi. Item APPROVED **terkunci** di siklus revisi.
- **Chained correction (FG-WH & RM)**: REVIEW→COUNTING loop tidak revert stocks; saat re-`approveAll`, sistem hitung `delta = qty_physical - qty_current_in_stock` dan create movement baru dengan `correction_of_id = previous_movement_id`.
- **Outlet reconciliation formula**: `qty_expected = qty_system_start - qty_pos_sold`, `qty_variance = qty_physical - qty_expected`. POS sales **bukan** movement; hanya delta adjustment yang ter-commit ke `StockMovement` saat approveAll (dengan `ref_type=OUTLET_COUNT`).
- **Variance = 0 = no-op stock-wise**: item tetap APPROVED untuk audit, tidak create StockMovement.
- **MovementRefType extensions**: enum `MovementRefType` punya `FG_COUNT`, `RM_COUNT`, dan **`OUTLET_COUNT`** (pending spec 2026-06-10).
- **CSV export only** per skill `backend-export-csv`. CSV **import** di Outlet (POS reconciliation) ikuti pattern `inventory/fg/import` (preview → apply, Redis cache TTL 300s, REPLACE semantics) tapi **sinkron** (no BullMQ — volume kecil).

## Lihat juga

- [Frontend integration (parent)](./frontend-integration.md)
- **Count · FG (Warehouse)**: [README](./fg/README.md) · [FE Integration](./fg/frontend-integration.md)
- **Count · RM**: [README](./rm/README.md) · [FE Integration](./rm/frontend-integration.md)
- **Count · Outlet**: 📋 docs pending — lihat spec 2026-06-10
- Spec FG original: [`../../../../superpowers/specs/2026-06-08-stock-opname-fg-design.md`](../../../../superpowers/specs/2026-06-08-stock-opname-fg-design.md)
- **Spec FG revamp 2026-06-09**: [`../../../../superpowers/specs/2026-06-09-fg-count-workflow-revamp-design.md`](../../../../superpowers/specs/2026-06-09-fg-count-workflow-revamp-design.md)
- Plan FG revamp: [`../../../../superpowers/plans/2026-06-09-fg-count-workflow-revamp.md`](../../../../superpowers/plans/2026-06-09-fg-count-workflow-revamp.md)
- **Spec RM 2026-06-09**: [`../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md`](../../../../superpowers/specs/2026-06-09-rm-count-workflow-design.md)
- Plan RM: [`../../../../superpowers/plans/2026-06-09-rm-count-workflow.md`](../../../../superpowers/plans/2026-06-09-rm-count-workflow.md)
- **Spec Outlet 2026-06-10** (async POS reconciliation): [`../../../../superpowers/specs/2026-06-10-outlet-count-async-reconciliation-design.md`](../../../../superpowers/specs/2026-06-10-outlet-count-async-reconciliation-design.md)
- Mockup Outlet: [`../../../../../mock/outlet-count.html`](../../../../../mock/outlet-count.html)
- Sibling Transfer (consumer of lock helper): [`../transfer/fg/README.md`](../transfer/fg/README.md)
- Master/Account (dropdown PIC source): [`../../master/account/README.md`](../../master/account/README.md)
- Master/Warehouse (dropdown location FG/RM): `../../master/warehouse.controller.ts`
- Master/Outlet (dropdown location Outlet): `../../master/outlet.controller.ts`
