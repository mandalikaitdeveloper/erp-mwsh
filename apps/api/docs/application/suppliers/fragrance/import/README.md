# Sub-module: Suppliers / Fragrance / Import

## 0. Meta

| | |
|---|---|
| **Base path** | `/api/app/suppliers/fragrance/import` |
| **Source** | `src/modules/application/suppliers/fragrance/import/` |
| **Tests** | `src/test/suppliers/fragrance/import/` |
| **Prisma model** | `Supplier` (`is_fragrance = true`) |
| **Parent sub-module** | [`docs/application/suppliers/fragrance/README.md`](../README.md) |
| **Spec** | `docs/superpowers/specs/2026-07-01-suppliers-import-design.md` |
| **Plan** | `docs/superpowers/plans/2026-07-01-suppliers-import.md` |

Async BullMQ pipeline identik dengan non-fragrance, namun **fully isolated**: queue terpisah (`supplier-fragrance-import`), worker terpisah (`is_fragrance = true` hardcoded), permission terpisah (`supplier:fragrance:*`), dan Redis PREFIX terpisah (`supplier:fragrance:import`).

**Cross-contamination prevention:** Preview phone-conflict check hanya melihat supplier `is_fragrance = true` — tidak akan flag phone yang dimiliki non-fragrance supplier.

---

## 1. Scope & Features

### Dalam scope

| Feature | Endpoint |
|---|---|
| Upload + validasi file CSV fragrance | `POST /preview` |
| Ambil cached preview rows | `GET /preview/:import_id` |
| Enqueue import ke BullMQ | `POST /execute` |
| Poll job state + progress | `GET /status/:import_id` |

### Di luar scope

- Import supplier non-fragrance → lihat [`suppliers/import/`](../../import/README.md)
- Set/toggle `is_fragrance` via import (hardcoded `true` di worker)
- Export CSV fragrance

---

## 2. Architecture & Flow

Arsitektur identik dengan [non-fragrance import](../../import/README.md#2-architecture--flow) dengan perbedaan:

| | Non-Fragrance | Fragrance |
|---|---|---|
| Queue name | `supplier-import` | `supplier-fragrance-import` |
| Redis prefix | `supplier:import` | `supplier:fragrance:import` |
| `is_fragrance` | `false` | `true` |
| Phone DB check scope | semua supplier | hanya `is_fragrance = true` |
| Permission prefix | `supplier:*` | `supplier:fragrance:*` |
| Worker factory | `createSupplierImportWorker` | `createSupplierFragranceImportWorker` |

```mermaid
sequenceDiagram
    participant FE
    participant Route
    participant Service
    participant Redis
    participant BullMQ
    participant Worker
    participant DB

    FE->>Route: POST /fragrance/import/preview (multipart)
    Route->>Service: preview(buffer) [PREFIX=supplier:fragrance:import]
    Service->>DB: findMany phones WHERE is_fragrance=TRUE (cross-contamination safe)
    Service->>Redis: ImportCacheService.save (300s)
    Route-->>FE: 201 {import_id, total, valid, invalid, rows[]}

    FE->>Route: POST /fragrance/import/execute
    Route->>Redis: SET fragrance:import:lock:id NX EX 1800
    Route->>BullMQ: enqueue supplier-fragrance-import queue
    Route-->>FE: 202 {state:"queued"}

    Worker->>DB: bulkUpsertSuppliers(tx, chunk, mode, is_fragrance=TRUE)
    Worker->>Redis: del cache + del lock
```

---

## 3. DTO / Schema (SSOT)

File: `src/modules/application/suppliers/fragrance/import/import.schema.ts`

Fragrance import re-exports **semua types dan schemas** dari non-fragrance schema:

```ts
// src/modules/application/suppliers/fragrance/import/import.schema.ts
export {
    SUPPLIER_IMPORT_HEADERS,
    SupplierImportRowSchema,
    RequestSupplierImportSchema,
    ParamSupplierImportSchema,
    SupplierImportJobPayloadSchema,
} from "../../import/import.schema.js";
export type {
    SupplierImportRowDTO,
    RequestSupplierImportDTO,
    ParamSupplierImportDTO,
    SupplierImportJobPayload,
    ImportMode,
    ImportJobState,
    SupplierImportPreviewRow,
    ResponseSupplierImportDTO,
    ResponseSupplierImportPreviewDTO,
    ResponseEnqueueSupplierImportDTO,
    SupplierImportJobResult,
    ResponseSupplierImportStatusDTO,
} from "../../import/import.schema.js";
```

Lihat [non-fragrance schema](../../import/README.md#3-dto--schema-ssot) untuk definisi lengkap.

**CSV headers dan column order identik** — `SLUG | CODE | NAME | COUNTRY | PHONE | CURRENCY | SOURCE | ADDRESS`.

---

## 4. Routing

| # | Method | Path | Body / Param | Status sukses | Permission | Errors utama |
|---|--------|------|-------------|---------------|------------|--------------|
| 1 | POST | `/suppliers/fragrance/import/preview` | multipart `file` (.csv) | 201 | `supplier:fragrance:read` | 400 (mime/size/empty/header), 413 |
| 2 | GET | `/suppliers/fragrance/import/preview/:import_id` | param `import_id` | 200 | `supplier:fragrance:read` | 404 |
| 3 | POST | `/suppliers/fragrance/import/execute` | `{import_id: uuid, mode}` | 202 | `supplier:fragrance:create` | 400, 409 |
| 4 | GET | `/suppliers/fragrance/import/status/:import_id` | param `import_id` | 200 | `supplier:fragrance:read` | 404 |

**Mount:** `fragranceRoute.route("/import", fragImportRoute)` — sebelum `/:slug` dynamic routes.

---

## 5. Database / Index

Identik dengan non-fragrance. Tidak ada model atau migration baru.

Perbedaan critical:
- `is_fragrance = true` hardcoded di setiap row INSERT
- Phone conflict query filter: `WHERE is_fragrance = TRUE` (cross-contamination prevention)

---

## 6. Error Catalog

Identik dengan [non-fragrance error catalog](../../import/README.md#6-error-catalog), kecuali:

| HTTP | Message | Trigger |
|------|---------|---------|
| 400 | `"Nomor telepon \"{phone}\" sudah digunakan supplier fragrance lain (slug: {slug})"` | Phone di DB (is_fragrance=true) → beda slug |

---

## 7. Testing

```
bun test src/test/suppliers/fragrance/import/
```

**Suite: Supplier Fragrance Import Service** — coverage identik dengan non-fragrance service test. Verifikasi tambahan:

| Scenario | Assert |
|---|---|
| Phone conflict hanya dalam lingkup fragrance | Phone yang sama ada di non-fragrance supplier → tidak dianggap conflict |

---

## 8. Cross-references

- **Global conventions:** [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md)
- **Parent fragrance CRUD:** [`docs/application/suppliers/fragrance/README.md`](../README.md)
- **Non-fragrance import (reference):** [`docs/application/suppliers/import/README.md`](../../import/README.md)
- **FE contract:** [`frontend-integration.md`](./frontend-integration.md)
- **Spec:** `docs/superpowers/specs/2026-07-01-suppliers-import-design.md`
