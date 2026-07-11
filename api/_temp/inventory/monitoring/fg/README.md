# Module: Inventory · Monitoring · FG Stock

> **Status:** 🟢 **BE SELESAI (v1).** Schema + service + controller + route + test live di `/api/app/inventory/monitoring/fg`. Spec: [`../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md`](../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md).

**Base path**: `/api/app/inventory/monitoring/fg`.
**Source**: `api/src/modules/application/inventory/monitoring/fg/` — sub-folder per fitur:
- `stock/stock.{schema,service,controller,route}.ts` — list + summary + adjust
- `movement/movement.{schema,service,controller,route}.ts` — list + correct
- `fg.route.ts` — mount `/stock` + `/movement` (scope-level)
**Prisma model**: `FGStock`, `StockMovement (entity_type=FG)`, dgn relasi balik ke `FinishGood` + `StockLocation`.
**Tests**: `api/src/test/inventory/monitoring/fg/{stock,movement}.service.test.ts`.

FG Stock Monitoring menyediakan **rekap stok per FG** (pivot location), **summary total**, **manual adjust IN/OUT** dengan reason, **movement history** (stock card), dan **correction pattern** atas movement lama. Lokasi yang valid: WH FG + Outlet (RM warehouse ditolak).

> **Catatan khusus:**
> 1. **Lazy seed**: row `FGStock` baru muncul saat first IN movement. List left-join — master tanpa stok muncul dengan `locations: []`, `total: 0`.
> 2. **Allow negative qty** (oversell). FE wajib tampilkan badge bila `qty < 0` (label "oversold").
> 3. **Movement immutable**. Salah input → `POST /movement/correct/:id` buat correction (type=CORRECTION) dengan delta reverse.
> 4. **Validasi lokasi strict**: hanya `WAREHOUSE/FINISH_GOODS` atau `OUTLET`. RM warehouse tolak 400.
> 5. **Supply route outlet** (dari modul outlet v2) **TIDAK** dipakai sebagai constraint adjust di MVP — hanya metadata untuk modul transfer berikutnya.

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| List stok pivot | `GET /api/app/inventory/monitoring/fg/stock` | `?search`, `?location_id`, `?page`, `?take`, `?sortBy`, `?sortOrder`. Default include all lokasi. |
| Summary total | `GET /api/app/inventory/monitoring/fg/stock/summary` | `{ total_qty, total_skus, total_locations }`. |
| Adjust stok | `POST /api/app/inventory/monitoring/fg/stock/adjust` | **201**. Body: `{ fg_id, location_id, mode: 'IN'\|'OUT', qty, reason }`. TX: validate → write movement → upsert state. |
| **Import stok (preview)** | `POST /api/app/inventory/monitoring/fg/stock/import/preview` | **201**. Multipart `file` (CSV/XLSX). Header: `FG CODE`, `CURRENT STOCK`. Max 5000 baris. |
| **Import stok (preview detail)** | `GET /api/app/inventory/monitoring/fg/stock/import/preview/:import_id` | **200**. Rows + meta dari Redis cache (TTL 5 menit). |
| **Import stok (execute)** | `POST /api/app/inventory/monitoring/fg/stock/import/execute` | **202**. Body: `{ import_id, location_id }`. Enqueue BullMQ. SET semantics: qty di-replace; satu StockMovement per delta (IN/OUT, reason="Bulk stock import"). |
| **Import stok (status)** | `GET /api/app/inventory/monitoring/fg/stock/import/status/:import_id` | **200**. `{ state, progress, result?, failedReason? }`. |
| List movement | `GET /api/app/inventory/monitoring/fg/movement` | `?fg_id`, `?location_id`, `?type`, `?page`, `?take`, `?sortOrder`. |
| Correct movement | `POST /api/app/inventory/monitoring/fg/movement/correct/:id` | **201**. Body: `{ reason }`. Tulis movement baru type=CORRECTION dgn `correction_of_id=:id`. |

### Out of scope (fase berikutnya)

- **Stock transfer** (WH FG → Outlet, WH FG → WH FG) — modul `inventory/transfer`.
- **Goods receipt** (PO IN) — modul `inventory/gr`.
- **POS sales** (Outlet FG OUT) — kontrak future untuk POS external.
- **Low-stock alert** / threshold notification.
- **Opname / discrepancy** view.

---

## 2. Arsitektur & Flow

### Layer map

```
┌──────────── inventory/monitoring/fg/fg.route.ts ──────────────────────┐
│ Hono router, base /api/app/inventory/monitoring/fg                    │
│  .route("/stock",    stockRoute)                                      │
│  .route("/movement", movementRoute)                                   │
└──────────────────────┬────────────────────────────────────────────────┘
                       ▼
┌──── stock/stock.controller + movement/movement.controller ────────────┐
│ getValidated<T>(c, "json"|"query"|"param")                            │
│ panggil stockService.*  /  movementService.*                          │
│ logActivity(c, "CREATE", "Stock FG <code> @<loc>: <mode> <qty> ...")  │
└──────────────────────┬────────────────────────────────────────────────┘
                       ▼
┌──── stock/stock.service + movement/movement.service ──────────────────┐
│ adjust → $transaction: validate loc+fg, read FGStock, write movement, │
│            upsert FGStock                                              │
│ list   → paginate finishGood + fetch FGStock(fg_id IN ids) + pivot JS │
│ summary→ aggregate FGStock                                            │
│ correct→ $transaction: load original, reverse delta, write CORRECTION │
│            movement, upsert FGStock                                    │
└──────────────────────┬────────────────────────────────────────────────┘
                       ▼
              Prisma → PostgreSQL (FGStock + StockMovement + StockLocation)
```

### Mermaid: Adjust IN flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as fg/stock.route
    participant V as validate("json", RequestAdjustFGStockSchema)
    participant C as stock.controller.adjustHandler
    participant S as stock.service.adjust
    participant DB as Prisma/PG

    FE->>R: POST /stock/adjust { fg_id, location_id, mode:"IN", qty:10, reason:"Opening" }
    R->>V: Zod parse
    V->>C: c.set("validated:json", parsed)
    C->>S: adjust(body, user.email)
    S->>DB: BEGIN TX
    S->>DB: stockLocation.findUnique(loc_id, include: warehouse)
    S->>DB: finishGood.findFirst(fg_id, deleted_at:null)
    S->>DB: fGStock.findUnique((fg_id, loc_id)) → qty_before
    S->>DB: stockMovement.create({entity_type:"FG", type:"IN", qty, qty_before, qty_after, reason, created_by})
    S->>DB: fGStock.upsert({(fg_id, loc_id)} → qty: qty_after)
    DB-->>S: { fg_id, location_id, qty: qty_after, movement_id }
    S-->>C: ResponseFGStockAdjustDTO
    C->>DB: logActivity (CREATE: "Stock FG <code> @<loc.code>: IN 10 (Opening)")
    C-->>FE: 201 { status:"success", data:{...} }
```

---

## 3. DTO / Schema (SSOT)

Lihat **block Zod lengkap** di spec §5 ([link](../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md#5-zod-schemas)). Source: `api/src/modules/application/inventory/monitoring/fg/{stock,movement}.schema.ts` (rencana).

### 3.1 Stock Request — `RequestAdjustFGStockDTO`

| Field | Tipe | Required | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `fg_id` | `number` int positive | ✅ | — | Active FG only (soft-deleted tolak 400). |
| `location_id` | `number` int positive | ✅ | — | Active StockLocation, kind=WAREHOUSE/FINISH_GOODS atau kind=OUTLET. |
| `mode` | `"IN" \| "OUT"` | ✅ | enum | OUT boleh menyebabkan qty_after negative (oversell). |
| `qty` | `number` int positive | ✅ | > 0 | Untuk FG: integer (botol). |
| `reason` | `string` | ✅ | 1..255 | Wajib audit. |

### 3.2 Stock Response — `ResponseFGStockDTO`

| Field | Tipe | Catatan |
| :--- | :--- | :--- |
| `fg_id` | `number` | = `FinishGood.id` |
| `code` / `name` | `string` | Master FG |
| `locations` | `SupplyLocationQtyDTO[]` | Sorted asc by `location_code`. Tiap elemen `{ location_id, location_code, location_name, qty }`. |
| `total` | `number` | Sum qty across locations visible (respect `?location_id`). |
| `updated_at` | `Date \| null` | Latest stock row updated_at; null kalau master belum punya row stock. |

### 3.3 Query — `QueryFGStockDTO`

| Param | Tipe | Default | Catatan |
| :--- | :--- | :--- | :--- |
| `page` / `take` | `number` | 1 / 25 (max 500) | |
| `search` | `string` | — | ILIKE pada FG `code` + `name`. |
| `location_id` | `number` | — | Optional filter: stock rows + total dibatasi 1 lokasi. |
| `sortBy` | enum | `updated_at` | `code` / `name` / `total` / `updated_at`. Sort by `total` butuh groupBy aggregate (di-handle service). |
| `sortOrder` | enum | `desc` | asc / desc |

### 3.4 Adjust Response

```ts
{ fg_id: number; location_id: number; qty: number; movement_id: number }
```

### 3.5 Summary Response

```ts
{ total_qty: number; total_skus: number; total_locations: number }
```

### 3.6 Movement Response — `ResponseFGMovementDTO`

| Field | Tipe | Catatan |
| :--- | :--- | :--- |
| `id` | `number` | StockMovement.id |
| `fg_id` / `fg_code` / `fg_name` | `number` / `string` | Master FG snapshot (lookup di service) |
| `location_id` / `location_code` | `number` / `string` | StockLocation snapshot |
| `type` | `"IN" \| "OUT" \| "CORRECTION"` | |
| `qty` / `qty_before` / `qty_after` | `number` | Decimal di DB, coerced to number |
| `reason` | `string` | |
| `correction_of_id` | `number \| null` | Set kalau type=CORRECTION |
| `created_by` | `string` (email) | |
| `created_at` | `Date` | |

---

## 4. Routing

Semua endpoint terproteksi `authMiddleware + requireActive` (warisi dari `app.routes.ts`).

| # | Method | Path | Body / Query | Status | Error utama |
| :--- | :--- | :--- | :--- | :---: | :--- |
| 1 | GET | `/stock` | `QueryFGStockDTO` | 200 | 400 |
| 2 | GET | `/stock/summary` | — | 200 | — |
| 3 | POST | `/stock/adjust` | `RequestAdjustFGStockDTO` | **201** | 400 (loc/fg invalid) / 404 (loc miss) |
| 4 | GET | `/movement` | `QueryFGMovementDTO` | 200 | 400 |
| 5 | POST | `/movement/correct/:id` | `RequestCorrectMovementDTO` | **201** | 400 (sudah dikoreksi / target CORRECTION) / 404 |

---

## 5. Database / Indexes

Lihat spec §4 untuk Prisma block lengkap. Ringkasan:

- `FGStock(fg_id, location_id) UNIQUE` + indexes per-side.
- `StockMovement` indexes: `(entity_type, entity_id)`, `(entity_type, entity_id, created_at)`, `(location_id)`, `(correction_of_id)`.
- `StockMovement.location` cascade ke `StockLocation` = **Restrict** (audit safety). Hard-delete StockLocation dengan ledger row → tertolak.

Migration: `prisma/migrations/<timestamp>_stock_fg_rm_movement_init/`.

---

## 6. Error catalog

| HTTP | Pesan | Trigger |
| :--- | :--- | :--- |
| 400 | `Validation Error` | Zod fail (mode/qty/reason invalid) |
| 400 | `Qty harus > 0` | qty ≤ 0 |
| 400 | `Lokasi bukan WH FG atau Outlet` | location_id refers ke WH RM atau location.deleted_at != null |
| 400 | `FG tidak ditemukan / sudah dihapus` | fg_id miss / soft-deleted |
| 400 | `Tidak bisa correct atas movement correction` | correct dipanggil pada row type=CORRECTION |
| 400 | `Movement ini sudah dikoreksi` | correction sudah pernah dibuat untuk movement target |
| 404 | `Lokasi tidak ditemukan` | location_id miss |
| 404 | `Movement tidak ditemukan` | correct target id tidak ada |

---

## 7. Testing

Lokasi: `api/src/test/inventory/monitoring/fg/{stock,movement}.service.test.ts`. Lihat spec §9 untuk daftar test case detail.

---

## 8. Activity log

Mutasi sukses men-trigger `logActivity`:

```ts
{
  activity:    "CREATE",
  description: "Stock FG <fg.code> @<location.code>: <mode> <qty> (<reason>) #movement<id>",
  email:       <account.email>,
}
```

Untuk correction: `"Stock FG <fg.code> @<location.code>: CORRECTION of #<original.id> (<reason>) #movement<id>"`.

---

## 9. Referensi silang

- Konvensi global: [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) · [`../../../../AUTH.md`](../../../../AUTH.md) · [`../../../../DATABASE.md`](../../../../DATABASE.md)
- Sibling: [`../rm/README.md`](../rm/README.md) (pola identik, lokasi RM-only)
- **Sub-scope import (BullMQ async):** [`./stock/import/README.md`](./stock/import/README.md) · [`./stock/import/frontend-integration.md`](./stock/import/frontend-integration.md)
- Master FG: [`../../fg/README.md`](../../fg/README.md)
- Master location: [`../../../outlet/README.md`](../../../outlet/README.md) · [`../../../warehouse/README.md`](../../../warehouse/README.md)
- Kontrak FE: [`./frontend-integration.md`](./frontend-integration.md) · Module-level: [`../frontend-integration.md`](../frontend-integration.md)
- Spec stock + movement: [`../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md`](../../../../superpowers/specs/2026-05-29-stock-fg-rm-monitoring-mvp-design.md)
- Spec stock import: [`../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md`](../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md)
