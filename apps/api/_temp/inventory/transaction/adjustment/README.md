# Inventory Transaction · Adjustment (Manual Adjustment)

Modul **Adjustment** = workflow koreksi stok formal dengan **approval gate**. Berbeda dari monitoring adjust (quick-fix, ungated), adjustment ini memerlukan session DRAFT → PENDING → MANAGER approve → stock committed. Desain **unified polymorphic** — satu tabel `Adjustment` + `AdjustmentItem` dengan `entity_type` discriminator (RM/FG), mirip `StockMovement`.

## Sub-scope per entity & lokasi

| Scope              | Path      | Status                               | Target `location.kind`                      | Stock model | Qty type               | Lock policy                                           |
| ------------------ | --------- | ------------------------------------ | ------------------------------------------- | ----------- | ---------------------- | ----------------------------------------------------- |
| **RM**             | `rm/`     | 📋 Spec approved 2026-06-11 · BE TBD | `WAREHOUSE` (`warehouse_type=RAW_MATERIAL`) | `RMStock`   | `Decimal(18,2)`        | **Freeze** — transfer/monitoring adjust/count dikunci |
| **FG (Warehouse)** | `fg/`     | 🔵 Future                            | `WAREHOUSE` (`warehouse_type=FINISH_GOODS`) | `FGStock`   | `Int` (stored Decimal) | **Freeze** — sama seperti RM                          |
| **FG (Outlet)**    | `outlet/` | 🔵 Future                            | `OUTLET`                                    | `FGStock`   | `Int` (stored Decimal) | **Freeze** — transfer in/out dikunci                  |

## Konvensi umum (semua Adjustment)

- **Doc number prefix**: `ADJ-YYYYMM-NNN` (shared generator, domain-specific by route).
- **State machine 5-state**: `DRAFT → PENDING → APPROVED / REJECTED / CANCELLED`. Revision loop: REJECTED → revise → DRAFT (revision_count++).
- **No line-by-line approval** — entire session approved/rejected as a unit (berbeda dari Count).
- **Unified polymorphic schema** — `Adjustment` + `AdjustmentItem` with `entity_type` discriminator (RM/FG). `entity_id` is polymorphic (no Prisma FK) — service enforces referential integrity.
- **`entity_type` NOT in request body** — route injects based on endpoint path. Prevents cross-domain injection.
- **Shared Zod schemas** — domain-specific validation (Decimal vs Int qty) handled in controller, not separate schemas.
- **Dual-path adjustment**: monitoring adjust (quick-fix) coexists with formal adjustment module. Monitoring adjust locked during active adjustment session.
- **Drift guard at approval**: stock may have changed between add-time snapshot and approval. Must re-validate or throw 409.
- **Lock policy**: lokasi dengan adjustment aktif (DRAFT/PENDING/REJECTED) menolak transfer, monitoring adjust, dan count start → 409 via `assertNoActiveAdjustment`. Sebaliknya, adjustment create juga menolak jika count aktif.
- **Permission**: creation controlled by RBAC (`adjustment:create`). Approval is firmly MANAGER-only.
- **CSV export only** per skill `backend-export-csv`.
- **MovementRefType.ADJUSTMENT**: single ref_type; entity_type on Adjustment discriminates domain.

## File naming convention

File naming: `adjustment.[layer].ts` (no domain prefix) — directory path already scopes domain:

```
adjustment/
├── adjustment.schema.ts      — shared
├── adjustment.service.ts     — shared
├── adjustment.export.ts      — shared
├── rm/
│   ├── adjustment.controller.ts
│   └── adjustment.route.ts
├── fg/
│   ├── adjustment.controller.ts
│   └── adjustment.route.ts
└── outlet/
    ├── adjustment.controller.ts
    └── adjustment.route.ts
```

## Lihat juga

- [Frontend integration (parent)](./frontend-integration.md)
- **Adjustment · RM**: [README](./rm/README.md) · [FE Integration](./rm/frontend-integration.md)
- **Adjustment · FG**: 🔵 Future
- **Adjustment · Outlet**: 🔵 Future
- **Design spec:** [`../../../../superpowers/specs/2026-06-11-rm-adjustment-design.md`](../../../../superpowers/specs/2026-06-11-rm-adjustment-design.md)
- **Sibling Count (consumer of lock helper):** [`../count/README.md`](../count/README.md)
- **Sibling Transfer (consumer of lock helper):** [`../transfer/README.md`](../transfer/README.md)
