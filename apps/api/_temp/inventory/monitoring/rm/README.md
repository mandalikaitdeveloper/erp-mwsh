# Module: Inventory · Monitoring · RM Stock

> **Status:** 🟢 **BE SELESAI (v1).** Schema + service + controller + route + test live di `/api/app/inventory/monitoring/rm`. Spec: [`../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md`](../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md).

**Base path**: `/api/app/inventory/monitoring/rm`.
**Source**: `api/src/modules/application/inventory/monitoring/rm/` — sub-folder per fitur:
- `stock/stock.{schema,service,controller,route}.ts` — list + summary + adjust
- `movement/movement.{schema,service,controller,route}.ts` — list + correct
- `rm.route.ts` — mount `/stock` + `/movement` (scope-level)
**Prisma model**: `RMStock`, `StockMovement (entity_type=RM)`, dgn relasi balik ke `RawMaterial` + `StockLocation`.
**Tests**: `api/src/test/inventory/monitoring/rm/{stock,movement}.service.test.ts`.

RM Stock Monitoring **paralel 1:1 dengan FG Stock Monitoring** ([`../fg/README.md`](../fg/README.md)), kecuali perbedaan domain berikut:

| Aspek | FG | RM |
|---|---|---|
| Master entity | `FinishGood` | `RawMaterial` |
| State table | `FGStock` | `RMStock` |
| `entity_type` di ledger | `"FG"` | `"RM"` |
| Lokasi valid | WAREHOUSE/FINISH_GOODS + OUTLET | **WAREHOUSE/RAW_MATERIAL only** (Outlet & WH FG ditolak 400) |
| `qty` type | `Int` (botol) | `Decimal(18,2)` (gram/ml/dll) |
| Field naming | `fg_id`, `fg_code`, `fg_name` | `rm_id`, `rm_code`, `rm_name` |
| Master metadata utk UI | code/name + size/type | name + barcode + unit (uom) + category |

> **Catatan khusus:**
> 1. **Lokasi guard**: hanya `WAREHOUSE` dengan `warehouse_type=RAW_MATERIAL`. Outlet ditolak (RM bukan untuk dijual langsung).
> 2. **Decimal qty**: `RMStock.qty` = `Decimal(18,2)`. Service accept `number` di Zod (preprocess), DB simpan presisi 2 desimal.
> 3. **Allow negative qty** (oversell flag) — sama dgn FG.
> 4. **Movement immutable + correction**, **lazy seed**, **audit log** semuanya sama dgn FG.
> 5. **Movement ledger sharing**: `StockMovement` tabel sama dgn FG (polymorphic). RM endpoint filter `entity_type=RM`.

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List stok pivot | `GET /api/app/inventory/monitoring/rm/stock` | `?search`, `?location_id`, `?page`, `?take`, `?sortBy`, `?sortOrder`. |
| Summary total | `GET /api/app/inventory/monitoring/rm/stock/summary` | `{ total_qty, total_skus, total_locations }`. |
| Adjust stok | `POST /api/app/inventory/monitoring/rm/stock/adjust` | **201**. Body: `{ rm_id, location_id, mode: 'IN'\|'OUT', qty, reason }`. Lokasi WAJIB WH RM. |
| **Import stok (preview)** | `POST /api/app/inventory/monitoring/rm/stock/import/preview` | **201**. Multipart `file` (CSV/XLSX). Header: `BARCODE`, `CURRENT STOCK`. Max 5000 baris. Decimal qty supported. |
| **Import stok (preview detail)** | `GET /api/app/inventory/monitoring/rm/stock/import/preview/:import_id` | **200**. Rows + meta (`name`, `category`, `unit`) dari Redis cache (TTL 5 menit). |
| **Import stok (execute)** | `POST /api/app/inventory/monitoring/rm/stock/import/execute` | **202**. Body: `{ import_id, location_id }`. Enqueue BullMQ. SET semantics: qty di-replace; satu StockMovement per delta. Lokasi WAJIB WH RM. |
| **Import stok (status)** | `GET /api/app/inventory/monitoring/rm/stock/import/status/:import_id` | **200**. `{ state, progress, result?, failedReason? }`. |
| List movement | `GET /api/app/inventory/monitoring/rm/movement` | `?rm_id`, `?location_id`, `?type`, `?page`, `?take`, `?sortOrder`. |
| Correct movement | `POST /api/app/inventory/monitoring/rm/movement/correct/:id` | **201**. Body: `{ reason }`. |

### Out of scope (fase berikutnya)

- **Stock transfer** RM (WH RM → WH RM antar pabrik) — modul `inventory/transfer`.
- **Goods receipt** RM (PO IN) — modul `inventory/gr`.
- **Production**: RM OUT (raw consumption) + FG IN — modul `production`.
- **Min stock alert** (RM master sudah punya `min_stock` global tapi tidak dipakai di MVP).
- **Per-location min_stock override**, **batch/lot/expiry** — YAGNI.

---

## 2. Arsitektur & Flow

Identik FG ([`../fg/README.md#2-arsitektur--flow`](../fg/README.md#2-arsitektur--flow)) dengan substitusi:
- `rm.service.adjust` validate lokasi `WAREHOUSE` + `warehouse_type=RAW_MATERIAL`.
- `qty_before` / `qty_after` Decimal-aware.

### Mermaid: Adjust IN flow (RM)

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as rm/stock.route
    participant V as validate("json", RequestAdjustRMStockSchema)
    participant C as stock.controller.adjustHandler
    participant S as stock.service.adjust
    participant DB as Prisma/PG

    FE->>R: POST /stock/adjust { rm_id, location_id, mode:"IN", qty:500.5, reason:"Receiving" }
    R->>V: Zod parse
    V->>C: c.set("validated:json", parsed)
    C->>S: adjust(body, user.email)
    S->>DB: BEGIN TX
    S->>DB: stockLocation.findUnique(loc_id, include: warehouse)
    Note over S,DB: Guard: kind=WAREHOUSE + warehouse_type=RAW_MATERIAL
    S->>DB: rawMaterial.findFirst(rm_id, deleted_at:null)
    S->>DB: rMStock.findUnique((rm_id, loc_id)) → qty_before
    S->>DB: stockMovement.create({entity_type:"RM", type:"IN", qty:500.5, ...})
    S->>DB: rMStock.upsert({(rm_id, loc_id)} → qty: qty_after})
    DB-->>S: { rm_id, location_id, qty: qty_after, movement_id }
    S-->>C: ResponseRMStockAdjustDTO
    C->>DB: logActivity (CREATE: "Stock RM <code> @<loc.code>: IN 500.5 (Receiving)")
    C-->>FE: 201 { status:"success", data:{...} }
```

---

## 3. DTO / Schema (SSOT)

Schema mirror FG dengan substitusi field naming + Decimal qty. Source: `api/src/modules/application/inventory/monitoring/rm/{stock,movement}.schema.ts`.

### 3.1 Stock Request — `RequestAdjustRMStockDTO`

| Field | Tipe | Required | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `rm_id` | `number` int positive | ✅ | — | Active RM only (soft-deleted tolak 400). |
| `location_id` | `number` int positive | ✅ | — | Active StockLocation, kind=WAREHOUSE/RAW_MATERIAL **only**. |
| `mode` | `"IN" \| "OUT"` | ✅ | enum | OUT boleh oversell. |
| `qty` | `number` positive | ✅ | > 0, max 2 decimals | RM Decimal. Service preprocess via Zod. |
| `reason` | `string` | ✅ | 1..255 | Wajib audit. |

### 3.2 Stock Response — `ResponseRMStockDTO`

| Field | Tipe | Catatan |
| :--- | :--- | :--- |
| `rm_id` | `number` | = `RawMaterial.id` |
| `barcode` | `string \| null` | Master RM barcode (nullable per master schema). |
| `name` | `string` | Master RM |
| `unit` | `string` | UnitRawMaterial.name snapshot |
| `category` | `string \| null` | RawMatCategories.name snapshot (nullable) |
| `locations` | `SupplyLocationQtyDTO[]` | Sorted asc by `location_code`. Tiap elemen `{ location_id, location_code, location_name, qty }`. |
| `total` | `number` | Sum qty across visible locations. |
| `updated_at` | `Date \| null` | Latest stock row updated_at; null kalau master belum punya row stock. |

### 3.3 Query — `QueryRMStockDTO`

Sama dengan FG ([`../fg/README.md#33-query--queryfgstockdto`](../fg/README.md#33-query--queryfgstockdto)) dengan `sortBy` enum: `name` / `barcode` / `total` / `updated_at`.

### 3.4 Adjust Response

```ts
{ rm_id: number; location_id: number; qty: number; movement_id: number }
```

### 3.5 Summary Response

Sama dgn FG: `{ total_qty: number; total_skus: number; total_locations: number }`.

### 3.6 Movement Response — `ResponseRMMovementDTO`

Sama dgn FG dengan field naming `rm_*`. `qty`/`qty_before`/`qty_after` mencerminkan Decimal (BE coerce ke number).

---

## 4. Routing

Semua endpoint terproteksi `authMiddleware + requireActive`.

| # | Method | Path | Body / Query | Status | Error utama |
| :--- | :--- | :--- | :--- | :---: | :--- |
| 1 | GET | `/stock` | `QueryRMStockDTO` | 200 | 400 |
| 2 | GET | `/stock/summary` | — | 200 | — |
| 3 | POST | `/stock/adjust` | `RequestAdjustRMStockDTO` | **201** | 400 (loc bukan WH RM / rm invalid) / 404 |
| 4 | GET | `/movement` | `QueryRMMovementDTO` | 200 | 400 |
| 5 | POST | `/movement/correct/:id` | `RequestCorrectMovementDTO` | **201** | 400 / 404 |

---

## 5. Database / Indexes

Lihat spec §4. `RMStock(rm_id, location_id) UNIQUE`. `StockMovement` shared dengan FG (polymorphic).

---

## 6. Error catalog

| HTTP | Pesan | Trigger |
| :--- | :--- | :--- |
| 400 | `Validation Error` | Zod fail |
| 400 | `Qty harus > 0` | qty ≤ 0 |
| 400 | `Lokasi bukan WH RM` | location_id refers ke WH FG / Outlet / soft-deleted |
| 400 | `RM tidak ditemukan / sudah dihapus` | rm_id miss / soft-deleted |
| 400 | `Tidak bisa correct atas movement correction` | correct dipanggil pada row type=CORRECTION |
| 400 | `Movement ini sudah dikoreksi` | correction sudah pernah dibuat untuk movement target |
| 404 | `Lokasi tidak ditemukan` | location_id miss |
| 404 | `Movement tidak ditemukan` | correct target id tidak ada |

---

## 7. Testing

Lokasi: `api/src/test/inventory/monitoring/rm/{stock,movement}.service.test.ts`. Skenario sama dgn FG ([spec §9](../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md#9-testing)) dgn substitusi domain RM + lokasi guard RM-only.

---

## 8. Activity log

```ts
{
  activity:    "CREATE",
  description: "Stock RM <rm.code> @<location.code>: <mode> <qty> (<reason>) #movement<id>",
  email:       <account.email>,
}
```

Untuk correction: `"Stock RM <rm.name> @<location.code>: CORRECTION of #<original.id> (<reason>) #movement<id>"`.

---

## 9. Referensi silang

- Konvensi global: [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) · [`../../../../AUTH.md`](../../../../AUTH.md) · [`../../../../DATABASE.md`](../../../../DATABASE.md)
- Sibling: [`../fg/README.md`](../fg/README.md) (pola identik, lokasi FG+Outlet)
- **Sub-scope import (BullMQ async):** [`./stock/import/README.md`](./stock/import/README.md) · [`./stock/import/frontend-integration.md`](./stock/import/frontend-integration.md)
- Master RM: [`../../rm/README.md`](../../rm/README.md)
- Master warehouse: [`../../../warehouse/README.md`](../../../warehouse/README.md) (filter `?type=RAW_MATERIAL` di picker untuk form RM adjust)
- Kontrak FE: [`./frontend-integration.md`](./frontend-integration.md) · Module-level: [`../frontend-integration.md`](../frontend-integration.md)
- Spec stock + movement: [`../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md`](../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md)
- Spec stock import: [`../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md`](../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md)
