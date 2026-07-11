# Spec: RM Export Redesign

**Date:** 2026-07-06  
**Branch:** `feature/inventory-rm-export`  
**Status:** Approved — ready for implementation plan

---

## 1. Background

`exportCsv` di `rm.service.ts` sudah berjalan (preferred-supplier-only, round-trip safe), tetapi memiliki tiga gap:

1. **`visibleColumns` tidak ada** — `QueryRMSchema` tidak punya field ini; export selalu full columns.
2. **BOM tidak ada** — SOP wajib UTF-8 BOM; Excel pada macOS gagal decode accent tanpa BOM.
3. **Kolom `currency` + `priceIdr` belum ada** — `Supplier` sekarang punya `currency` (IDR/USD/CNY/EUR); harga IDR perlu dihitung dari exchange rate module.

---

## 2. Scope

| Item | In Scope | Out of Scope |
|---|---|---|
| `visibleColumns` di `QueryRMSchema` + `exportCsv` | ✅ | |
| UTF-8 BOM pada CSV output | ✅ | |
| Kolom `CURRENCY` + `PRICE IDR` (display-only) | ✅ | |
| Multi-supplier per baris | ❌ | Hanya preferred supplier |
| DB migration / kolom baru | ❌ | Compute on-the-fly |
| Import schema round-trip kolom baru | ❌ | Display-only, import abaikan |
| JPY support | ❌ | `SupplierCurrency` belum punya JPY |

---

## 3. Arsitektur

### Layer flow (export)

```
Controller
  → getValidated<QueryRMDTO>(c, "query")
  → exchangeRateService.getLatest()          ← inject rates (Approach A)
  → rmService.exportCsv(query, rates)        ← rates sebagai parameter
  → new Response(buffer, { text/csv })
```

### Kenapa Approach A (controller inject rates)

- S1 SOP: service tidak boleh import service lain → controller inject adalah satu-satunya pilihan tanpa duplikasi lib.
- Service tetap testable in isolation: rates di-mock lewat parameter.
- `getLatest()` throw `ServiceUnavailableError` → global handler → 503 otomatis.

---

## 4. Perubahan File

### 4.1 `import/import.schema.ts` — SSOT headers

Tambah `currency` dan `priceIdr` ke `RM_EXPORT_DISPLAY_HEADERS`:

```ts
export const RM_EXPORT_DISPLAY_HEADERS = {
    currency: "CURRENCY",
    priceIdr: "PRICE IDR",
    updatedBy: "UPDATED BY",
} as const;
```

`RM_EXPORT_ALL_HEADERS` dan `RM_EXPORT_COLUMN_KEYS` otomatis ikut karena spread + `Object.keys`.

### 4.2 `rm.schema.ts` — QueryRMSchema

```ts
visibleColumns: z.string().trim().optional(),
```

Tidak ada schema pair baru (R005 — hanya extend existing `QueryRMSchema`).

### 4.3 `rm.service.ts` — exportCsv

**Signature baru:**
```ts
type RatesMap = { USD: number; CNY: number; EUR: number };

export const exportCsv = async (
    query: QueryRMDTO,
    rates: RatesMap,
): Promise<Buffer>
```

**visibleColumns filter** (mirror pola `supplier.service.ts → exportCsv`):
```ts
const allowedKeys = query.visibleColumns
    ? query.visibleColumns
          .split(",")
          .map((k) => k.trim())
          .filter((k): k is keyof typeof RM_EXPORT_ALL_HEADERS =>
              Object.hasOwn(RM_EXPORT_ALL_HEADERS, k))
    : RM_EXPORT_COLUMN_KEYS;
```

**Private helper toIdr:**
```ts
const toIdr = (price: number, currency: string, rates: RatesMap): number =>
    currency === "IDR" ? price : price * (rates[currency as keyof RatesMap] ?? 0);
```

**Row data tambahan:**
```ts
currency: preferred?.supplier.currency ?? "",
priceIdr: preferred
    ? toIdr(preferred.unit_price.toNumber(), preferred.supplier.currency, rates)
    : 0,
```

**BOM prepend:**
```ts
const csvBuf = await wb.csv.writeBuffer() as unknown as Buffer;
const bom    = Buffer.from('﻿', 'utf8');
return Buffer.concat([bom, csvBuf]);
```

### 4.4 `rm.controller.ts` — exportCsvHandler

```ts
import * as exchangeRateService from "../../master/exchange-rate/exchange-rate.service.js";

export const exportCsvHandler = async (c: Context) => {
    const query  = getValidated<QueryRMDTO>(c, "query");
    const er     = await exchangeRateService.getLatest();
    const buffer = await rmService.exportCsv(query, er.rates);
    return new Response(buffer as unknown as BodyInit, {
        status: 200,
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="rm-export-${Date.now()}.csv"`,
        },
    });
};
```

### 4.5 Tests

**`rm.service.test.ts`** — `rmService.exportCsv`:
- Pass `mockRates = { USD: 16000, CNY: 2200, EUR: 17500 }` ke `exportCsv({}, mockRates)`.
- Tambah test: `visibleColumns` filter — hanya kolom yang di-request yang muncul di header CSV.

**`rm.routes.test.ts`** — GET `/export`:
- Tambah test: `?visibleColumns=slug,name,price` → CSV hanya punya 3 kolom.

---

## 5. Kolom CSV (final order)

| Key | Header | Type | Source |
|---|---|---|---|
| `slug` | `SLUG` | round-trip | `RawMaterial.slug` |
| `barcode` | `BARCODE` | round-trip | `RawMaterial.barcode` |
| `name` | `MATERIAL NAME` | round-trip | `RawMaterial.name` |
| `category` | `CATEGORY` | round-trip | `raw_mat_category.name` |
| `unit` | `UOM` | round-trip | `unit.name` |
| `moq` | `MOQ` | round-trip | preferred `min_buy` |
| `minStock` | `MIN STOCK` | round-trip | `RawMaterial.min_stock` |
| `leadTime` | `LEAD TIME` | round-trip | preferred `lead_time` |
| `supplier` | `SUPPLIER` | round-trip | preferred `supplier.code` |
| `price` | `PRICE` | round-trip | preferred `unit_price` |
| `currency` | `CURRENCY` | display-only | preferred `supplier.currency` |
| `priceIdr` | `PRICE IDR` | display-only | `toIdr(price, currency, rates)` |
| `updatedBy` | `UPDATED BY` | display-only | `RawMaterial.updated_by` |

---

## 6. Error behavior

| Kondisi | Response |
|---|---|
| `total > EXPORT_MAX_ROWS` | 400 — "Data terlalu besar..." |
| Exchange rate tidak ada di DB | 503 — `ServiceUnavailableError` (dari `getLatest()`) |
| `visibleColumns` berisi key invalid | Key diabaikan (filter `Object.hasOwn`) |

---

## 7. SOP Compliance

| Rule (ID) | Applies? | How satisfied |
|---|---|---|
| Schema 4-pair + Iron Law (R005) | Yes | Extend `QueryRMSchema`; tidak ada pair baru |
| Mutation handler logActivity (R002) | N/A | GET /export — bukan mutasi |
| ≥2 mutations → $transaction (R003) | N/A | Tidak ada mutasi |
| Single mutation try/catch (R007) | N/A | Tidak ada mutasi |
| ApiResponse not c.json (R004) | Yes | `new Response(buffer)` — per export SOP |
| Route default export (R006) | Yes | `rm.route.ts` sudah `export default rmRoute` |
| DB isolation — only service touches prisma (D1) | Yes | `rm.service` + `exchange-rate.service` touch DB; controller orchestrates |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Cross-service import di controller (bukan service→service) |
| Index design (backend-database) | N/A | Tidak ada kolom DB baru |
| Raw SQL safety (backend-service §B) | N/A | Tidak ada raw SQL |
| HTTP status codes | Yes | 200 export; 400 max rows; 503 no rates |
| Type safety — no any (backend-type-safety) | Yes | `RatesMap` typed; `as unknown as Buffer` dengan comment reason |
| Testing — unit + integration (backend-testing) | Yes | Service test (mock rates + visibleColumns) + route test (visibleColumns param) |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada pipeline |
| Export CSV SOP | Yes | BOM + round-trip headers (SSOT di import.schema.ts) + EXPORT_MAX_ROWS |
