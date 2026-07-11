# Inventory Transaction

Modul untuk pergerakan stok antar lokasi. Grouping by **transactional concept** (transfer, return, audit, adjustment) — entity (FG/RM) jadi child supaya helper shared (mis. `transfer-workflow.ts`) terlihat eksplisit dan tambah concept baru tidak men-scatter folder entity.

## Sub-modul (concept-first)

| Concept    | Path          | Status                         | Scope per entity                                                          |
| ---------- | ------------- | ------------------------------ | ------------------------------------------------------------------------- |
| Transfer   | `transfer/`   | ✅ FG & RM active              | FG: WH FG ↔ WH FG, WH FG → Outlet · RM: WH RM ↔ WH RM                     |
| Count      | `count/`      | ✅ FG active · 🔵 RM phase 2   | Stock opname per lokasi (DRAFT→COUNTING→REVIEW→APPROVED + REOPEN)         |
| Return     | `return/`     | 🔵 Future                      | Auto-create dari item REJECTED transfer                                   |
| Adjustment | `adjustment/` | 📋 RM spec approved 2026-06-11 | Koreksi manual approval-gated (DRAFT→PENDING→APPROVED/REJECTED/CANCELLED) |

## Konvensi umum

- **Doc number prefix** per concept+entity (`FGT` FG Transfer, `RMT` RM Transfer planned). Generator di `api/src/lib/utils/doc-number.ts`.
- **State machine 8-state** untuk transfer-like flow (PENDING → APPROVED → SHIPMENT → RECEIVED → FULFILLMENT → COMPLETED/PARTIAL/MISSING/REJECTED + CANCELLED). Helper di `api/src/lib/transfer-workflow.ts`.
- **Audit trail** via `StockMovement.ref_type` + `ref_id` (kolom ditambah saat FG Transfer migration).
- **Photo evidence** 3 stage: `PACKED` / `RECEIVED` / `FULFILLED`.
- **Status REJECTED = terminal** di Phase 1 (Return module deferred ke phase berikutnya).
- **CSV export only** (per skill `backend-export-csv` — UTF-8 BOM + CRLF + ExcelJS `csv.writeBuffer()`).

## Lihat juga

- [Frontend integration (parent)](./frontend-integration.md)
- Sub-modul **Transfer · FG**: [README](./transfer/fg/README.md) · [FE Integration](./transfer/fg/frontend-integration.md)
- Sub-modul **Transfer · RM**: [README](./transfer/rm/README.md) · [FE Integration](./transfer/rm/frontend-integration.md)
- Sub-modul **Count** (Stock Opname): [README](./count/README.md) · [FE Integration](./count/frontend-integration.md)
    - **Count · FG**: [README](./count/fg/README.md) · [FE Integration](./count/fg/frontend-integration.md)
- Sub-modul **Adjustment** (Manual Adjustment): [README](./adjustment/README.md) · [FE Integration](./adjustment/frontend-integration.md)
    - **Adjustment · RM**: [README](./adjustment/rm/README.md) · [FE Integration](./adjustment/rm/frontend-integration.md)
- ~~Issuance~~ dipindah ke FG (FG-only): lihat [../fg/issuance/README.md](../fg/issuance/README.md)
