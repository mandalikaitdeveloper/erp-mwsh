# Purchase POS Open — Backend Scope

- **Base path:** `/api/app/purchase/po` (+ Forecast-owned `GET /api/app/forecast/rm/workorders`)
- **Source folder:** `apps/api/src/modules/application/purchase/po/`
- **Tests path:** `apps/api/src/test/purchase/po/po.*.test.ts`
- **Prisma model:** `PurchaseOrder`, `PurchaseOrderItem`, `POWorkOrderAllocation`, `PurchaseOrderChange`, `PurchaseReceipt`, `PurchaseReceiptItem`, `PurchaseDocumentSequence`
- **Description:** One supplier/currency Purchase Order with multiple RM lines, Forecast Work Order allocation, draft → order → amend → cancel lifecycle, and (Plan 2) atomic receipt/reversal stock posting. Open-by-RM read model and Forecast integration are Plan 3.

## Scope & Features

> The `backend-dev-flow` layer order and per-layer skills (Schema → Service → Controller/Routes → Testing) apply. Read the approved design: `docs/superpowers/specs/2026-08-11-purchase-po-open-design.md`.

| Feature | Endpoint | Permission | Success |
|---|---|---|---|
| List PO docs | `GET /purchase/po` | `purchase:po:read` | 200 |
| Create PO draft | `POST /purchase/po` | `purchase:po:create` | 201 |
| PO detail | `GET /purchase/po/:slug` | `purchase:po:read` | 200 |
| Replace draft | `PUT /purchase/po/:slug` | `purchase:po:create` | 200 |
| Delete draft | `DELETE /purchase/po/:slug` | `purchase:po:create` | 200 |
| Order (publish) | `PATCH /purchase/po/:slug/order` | `purchase:po:order` | 200 |
| Amend ordered | `PATCH /purchase/po/:slug/amend` | `purchase:po:order` | 200 |
| Cancel remainder | `PATCH /purchase/po/:slug/cancel` | `purchase:po:order` | 200 |
| Forecast Work Order list | `GET /forecast/rm/workorders` | `forecast:rm:read` | 200 |
| Post receipt | `POST /purchase/po/:slug/receipts` | `purchase:receipt:create` | 201 |
| Reverse receipt line | `POST /purchase/po/receipts/:receipt_slug/reverse` | `purchase:receipt:reverse` | 201 |

**Out of scope:** Open-by-RM/Forecast aggregate + frontend (Plan 3), RFQ, AP/payment, tax/discount engine, import/export, legacy migration.

## Architecture & Flow

```mermaid
flowchart LR
    DQ[Forecast RM Work Orders] -->|allocate| PO[PurchaseOrder aggregate]
    PO -->|version + typed history| CH[PurchaseOrderChange]
    PO -->|receipt / reversal| RC[PurchaseReceipt / reversal]
    RC -->|atomic| STOCK[RMStock + StockMovement]
```

- Only `*.service.ts` imports Prisma. A single `$transaction` per mutation, row locks (`FOR UPDATE`), atomic monthly sequence, `expected_version` guard (409 on stale), and typed audit history.
- Validation is boundary-first: every route calls `validate(target, schema, 400)`; domain rule failures return 422; stale lifecycle returns 409.
- Receipts and reversals are immutable documents. A normal receipt posts its delta to the receipt month and every later existing `RMStock` snapshot; a reversal posts a linked `CORRECTION` only in the current active month. PO version increments once per document. Idempotency is resolved before version validation; an exact retry returns the persisted `po_version` with no writes, and a reused key with a changed payload returns 409.

## DTO / Schema (SSOT)

Wire contracts live in `@erp/shared/purchase/po/po.schema.ts` (PO) and `@erp/shared/purchase/receipt/receipt.schema.ts` (receipt plan baseline). `apps/api/src/modules/application/purchase/po/po.schema.ts` only re-exports them. Action bodies are derived with `.pick()`/`.required()` at the route; no `RequestCreate*`/`RequestAmend*` exports.

## Routing

| Method + Path | Permission | Status |
|---|---|---|
| `GET /purchase/po` | read | 200 |
| `POST /purchase/po` | create | 201 |
| `GET /purchase/po/:slug` | read | 200 |
| `PUT /purchase/po/:slug` | create | 200 |
| `DELETE /purchase/po/:slug` | create | 200 |
| `PATCH /purchase/po/:slug/order` | order | 200 |
| `PATCH /purchase/po/:slug/amend` | order | 200 |
| `PATCH /purchase/po/:slug/cancel` | order | 200 |

Static/action paths are registered before `/:slug`.

## Database / Index

See [`docs/DATABASE.md`](../../DATABASE.md) Purchase Order section for models, indexes, checks, and the `rm_work_orders_rm_id_fkey ON DELETE RESTRICT` hardening.

## Error Catalog

| HTTP | Trigger |
|---|---|
| 400 | Boundary parse failure (invalid query/param/body) |
| 403 | Missing action permission |
| 404 | PO / item / supplier / Work Order not found |
| 409 | Stale `expected_version`, allocation overflow, sequence exhaustion |
| 422 | Domain transition, inactive source, invalid cancellation distribution, total overflow |

## Transactions & Concurrency

- Draft create/replace/delete, order, amend, and cancel each run in one `$transaction`.
- Work Orders locked ascending by id; allocations processed in stable order.
- Monthly `PurchaseDocumentSequence` locked atomically for `PO-YYYYMM-NNNN`.
- Guarded `updateMany WHERE version = expected_version`; zero rows → 409.

## Testing

```bash
rtk bun test src/test/purchase/po/po.database.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts
rtk bun test src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
```

Real PostgreSQL via `src/test/preload.ts`; run suites sequentially (shared test DB).

## Add-feature Checklist

- Schema → `@erp/shared`; backend re-export only.
- TDD real-DB service/route tests.
- Index/migration for every new `where`/`orderBy`.
- `logActivity` on every mutating handler.
- `rtk bun run check:conventions` / `check:arch` / `typecheck`.
- Update docs + Postman.

## Cross-references

- Design: `docs/superpowers/specs/2026-08-11-purchase-po-open-design.md`
- `docs/DATABASE.md`, `docs/ERROR_HANDLING.md`, `docs/AUTH.md`, `docs/CONVENTIONS.md`
- Plans: `../../../../docs/superpowers/plans/2026-08-11-purchase-po-lifecycle.md` (+ receipt/stock, forecast/frontend)
