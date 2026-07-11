# Module: Inventory · Monitoring

> **Status:** 🟢 **BE SELESAI (v1).** Sub-modul stock monitoring FG dan RM live di `/api/app/inventory/monitoring/{fg,rm}` (5 endpoint per domain = 10 total). Spec: [`../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md`](../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md).

**Base path**: `/api/app/inventory/monitoring`.
**Source**: `api/src/modules/application/inventory/monitoring/{fg,rm}/` — masing-masing scope punya sub-folder `stock/` + `movement/`, dengan file SOP-compliant `[feature].{schema,service,controller,route}.ts` di dalamnya. Scope-level mount: `{fg,rm}/{fg,rm}.route.ts` me-mount `/stock` + `/movement`. Top-level: `monitoring.route.ts` → `.route("/fg", fgRoute).route("/rm", rmRoute)`.
**Mount parent**: `inventory.route.ts` tambah `inventoryRoute.route("/monitoring", monitoringRoute)`.

> **Monitoring = grouping routing untuk sub-modul stock (FG + RM).** Tidak ada endpoint di level `/monitoring`; semua fitur hidup di sub-scope.

---

## Sub-modul (scope)

| Scope | Sub-fitur | Base path | Prisma model | Status | Doc |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FG Stock** | List + Summary + Adjust | `/api/app/inventory/monitoring/fg/stock` | `FGStock`, `StockMovement` (entity_type=FG) | ✅ BE done (FE TBD) | [`./fg/README.md`](./fg/README.md) · [`./fg/frontend-integration.md`](./fg/frontend-integration.md) |
| **FG Movement** | List + Correct | `/api/app/inventory/monitoring/fg/movement` | `StockMovement` (entity_type=FG) | ✅ BE done (FE TBD) | [`./fg/README.md`](./fg/README.md) §1, §3.6 |
| **FG Stock Import** | Preview + Execute + Status (BullMQ) | `/api/app/inventory/monitoring/fg/stock/import` | `FGStock`, `StockMovement`, `FinishGood` (lookup) | ✅ BE done (FE TBD) | [`./fg/stock/import/README.md`](./fg/stock/import/README.md) · [`./fg/stock/import/frontend-integration.md`](./fg/stock/import/frontend-integration.md) |
| **RM Stock** | List + Summary + Adjust | `/api/app/inventory/monitoring/rm/stock` | `RMStock`, `StockMovement` (entity_type=RM) | ✅ BE done (FE TBD) | [`./rm/README.md`](./rm/README.md) · [`./rm/frontend-integration.md`](./rm/frontend-integration.md) |
| **RM Movement** | List + Correct | `/api/app/inventory/monitoring/rm/movement` | `StockMovement` (entity_type=RM) | ✅ BE done (FE TBD) | [`./rm/README.md`](./rm/README.md) §1 |
| **RM Stock Import** | Preview + Execute + Status (BullMQ) | `/api/app/inventory/monitoring/rm/stock/import` | `RMStock`, `StockMovement`, `RawMaterial` (lookup) | ✅ BE done (FE TBD) | [`./rm/stock/import/README.md`](./rm/stock/import/README.md) · [`./rm/stock/import/frontend-integration.md`](./rm/stock/import/frontend-integration.md) |

> Konvensi FE se-modul + index lengkap → [`./frontend-integration.md`](./frontend-integration.md) (module-level tipis, ≤200 baris).

---

## Arsitektur shared

- **State tables**: 2 tabel per domain (`FGStock`, `RMStock`) — type-safe FK ke master + `StockLocation`. Unique `(entity_id, location_id)`.
- **Movement ledger**: 1 tabel polymorphic `StockMovement` (`entity_type`, `entity_id`, `location_id`, `type`, `qty`, `qty_before`, `qty_after`, `reason`, `correction_of_id?`, `created_by`, `created_at`). Immutable; koreksi via movement baru dengan `type=CORRECTION` + `correction_of_id` set.
- **Lazy seed**: row stock dibuat saat first IN movement; list pakai left-join master ↔ stock (master tanpa stock muncul dgn `locations=[]`, `total=0`).
- **Allow negative qty** (oversell flag) — FE tampilkan badge.
- **Lokasi guard strict**: FG → `WAREHOUSE/FINISH_GOODS` + `OUTLET`; RM → `WAREHOUSE/RAW_MATERIAL` only.
- **Audit log**: setiap adjust + correct invoke `logActivity(c, "CREATE", "Stock <FG|RM> <code> @<loc.code>: <mode> <qty> (<reason>)")`.

---

## Konvensi se-modul

Lihat dokumen global: [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md) · [`../../../AUTH.md`](../../../AUTH.md) · [`../../../DATABASE.md`](../../../DATABASE.md). Konvensi FE spesifik (queryKey `["inventory.monitoring.fg", ...]`, dll.) ditulis per-scope.

## Referensi

- Spec stock + movement (MVP): [`../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md`](../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md)
- Spec stock import: [`../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md`](../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md)
- Plan stock import: [`../../../superpowers/plans/2026-05-29-fg-rm-stock-import.md`](../../../superpowers/plans/2026-05-29-fg-rm-stock-import.md)
- Arsitektur referensi (porting): `api_temp/src/module/application/inventory-v2/monitoring/` · `api_temp/src/module/application/rawmat/stock/import/`
- Modul terkait (future): `inventory/transfer`, `inventory/gr`, `production`, POS (external project).
