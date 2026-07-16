---
name: exchange-rate-master
description: Desain modul Exchange Rate — master data kurs IDR vs USD/CNY/EUR dari Bank Indonesia, shared untuk kalkulasi PO pembelian barang impor
metadata:
    type: project
---

# Exchange Rate — Master Data Design

**Tanggal:** 2026-06-17  
**Status:** Approved — siap implementasi  
**Author:** Brainstorming session (Claude + Developer)

---

## Konteks & Keputusan

### Latar belakang

ERP Flamboyan membutuhkan data kurs IDR vs mata uang asing untuk kalkulasi Purchase Order (PO) pembelian barang impor. Modul ini merupakan shared master data yang dikonsumsi oleh modul purchasing dan potensi modul lainnya di kemudian hari.

Dokumen ini merupakan port + redesign dari project lama, disesuaikan dengan stack dan arsitektur ERP baru.

### Keputusan utama

| Aspek            | Keputusan                                                           | Alasan                                                                                       |
| ---------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Source kurs      | Bank Indonesia SOAP (`wskursbi.asmx`)                               | Rate resmi pemerintah, gratis, authoritative untuk dokumen formal/pajak                      |
| Tipe rate        | Sell rate (kurs jual BI)                                            | Impor = beli valas dari BI, pakai kurs jual                                                  |
| Currencies       | USD, CNY, EUR                                                       | Sesuai supplier aktif; tidak butuh JPY untuk saat ini                                        |
| Persistence      | DB-primary (`exchange_rate_history`), no Redis cache                | Rate berubah sekali sehari; DB query latest < 1ms dengan index; Redis masih ada untuk BullMQ |
| Refresh schedule | `15 8 * * 1-5` Asia/Jakarta                                         | BI publish ~08:00 WIB hari kerja; 15 menit buffer                                            |
| Weekend/libur    | Stale-fallback dari DB (record terakhir)                            | BI tidak publish di hari non-kerja; `stale: true` jika `fetched_at > 26h`                    |
| Stale detection  | `fetched_at > 26 jam`                                               | Sederhana, tidak butuh kalender libur nasional                                               |
| PO integration   | Snapshot rate di PO: FK ke `exchange_rate_history.id` + salin nilai | Audit trail: PO selalu bisa reconstruct "rate berapa waktu PO dibuat"                        |
| Path             | `/api/app/master/exchange-rates`                                    | Master data shared, dikelompokkan di bawah `/master/` bersama master data lain               |
| XML parsing      | `fast-xml-parser`                                                   | BI SOAP return XML; Bun tidak punya built-in XML parser                                      |

---

## Prisma Schema

```prisma
model ExchangeRateHistory {
  id         String   @id @default(uuid())
  usd_sell   Decimal  @db.Decimal(12, 2)
  cny_sell   Decimal  @db.Decimal(12, 2)
  eur_sell   Decimal  @db.Decimal(12, 2)
  fetched_at DateTime
  created_at DateTime @default(now())

  @@index([fetched_at(sort: Desc)])
  @@map("exchange_rate_history")
}
```

**Catatan schema:**

- Tidak ada `updated_at` — append-only log, record tidak pernah diupdate
- Tidak ada `deleted_at` — immutable audit data, tidak boleh dihapus
- `Decimal(12,2)` — presisi kalkulasi keuangan (float bisa drift); contoh: `16250.50`
- `fetched_at` = timestamp saat fetch dari BI (bukan DB insert time)
- `@@index([fetched_at(sort: Desc)])` — melayani `findFirst({ orderBy: { fetched_at: 'desc' } })`

**SOP:** `backend-database`

---

## Zod Schema & DTO

```ts
// exchange-rate.schema.ts
import { z } from "zod";

export const ResponseExchangeRateSchema = z.object({
    id: z.string().guid(),
    base: z.literal("IDR"),
    rates: z.object({
        USD: z.number(),
        CNY: z.number(),
        EUR: z.number(),
    }),
    fetched_at: z.coerce.date(),
    stale: z.boolean(),
});

export type ResponseExchangeRateDTO = z.infer<
    typeof ResponseExchangeRateSchema
>;
```

**Catatan schema:**

- Tidak ada `RequestExchangeRateSchema` — kedua endpoint tidak punya request body
- Tidak ada `QueryExchangeRateSchema` — `GET /` tidak butuh filter/pagination
- `stale` = computed di service layer, tidak disimpan di DB
- `id` disertakan agar PO module bisa store FK ke history record

**SOP:** `backend-schema-dto`

---

## Endpoints

**Base path:** `/api/app/master/exchange-rates`  
Auth middleware diwarisi dari `appRoutes`.

| Method | Path       | Auth                           | Response                  | Status |
| ------ | ---------- | ------------------------------ | ------------------------- | ------ |
| `GET`  | `/`        | semua role                     | `ResponseExchangeRateDTO` | 200    |
| `POST` | `/refresh` | `master:exchange_rate:refresh` | `ResponseExchangeRateDTO` | 200    |

**Error catalog:**

| HTTP | Message                                             | Trigger                                                   |
| ---- | --------------------------------------------------- | --------------------------------------------------------- |
| 401  | `UNAUTHORIZED`                                      | Bearer absent/expired                                     |
| 403  | `FORBIDDEN`                                         | Non-authorized hit `POST /refresh`                        |
| 503  | `Exchange rate unavailable, please try again later` | DB kosong + BI down (cold start)                          |
| 502  | `Failed to fetch rate from Bank Indonesia`          | BI SOAP error saat `POST /refresh` — return stale dari DB |

**Flow `GET /`:**

```
DB findFirst(orderBy: { fetched_at: 'desc' })
  → found  → return DTO, stale = (now - fetched_at) > 26h
  → empty  → throw 503
```

**Flow `POST /refresh`:**

```
fetch BI SOAP (3 parallel: USD, CNY, EUR)
  → success → DB insert → return DTO (stale: false)
  → error   → DB findFirst → return DTO (stale: true) + log 502
  → error + DB empty → throw 503
```

**Log activity (SOP wajib):**

- `GET /` — tidak di-log (read-only)
- `POST /refresh` — `logActivity(c, 'CREATE', 'Force refreshed exchange rate from Bank Indonesia')`

**SOP:** `backend-controller-routes`

---

## Permission Key Baru

Tambahkan ke `src/lib/permissions.ts`:

```ts
MASTER: {
  EXCHANGE_RATE_REFRESH: {
    key: 'master:exchange_rate:refresh',
    description: 'Force refresh kurs dari Bank Indonesia',
  },
},
```

Seed ke position `DEVELOPER` di `prisma/seed.ts`.

---

## Service Logic

```ts
// exchange-rate.service.ts

// getLatest(): ambil record terbaru dari DB
async function getLatest(): Promise<ResponseExchangeRateDTO>;

// refresh(): fetch BI SOAP → insert DB → return DTO
async function refresh(): Promise<ResponseExchangeRateDTO>;

// isStale(fetchedAt: Date): boolean
// true jika (now - fetchedAt) > 26 jam
function isStale(fetchedAt: Date): boolean;

// mapToDTO(record): ResponseExchangeRateDTO
// Decimal → number, computed stale
function mapToDTO(record: ExchangeRateHistory): ResponseExchangeRateDTO;
```

**Anti-pattern yang wajib dihindari (SOP `backend-service`):**

- Tidak ada N+1 — `getLatest` = satu query saja
- Tidak ada floating promise di processor
- BI SOAP 3 calls dijalankan `Promise.all` (parallel, bukan sequential)

---

## Worker / Cron

**Queue:** `fx-rate-refresh`  
**Schedule:** `15 8 * * 1-5` `Asia/Jakarta` (Senin–Jumat, 08:15 WIB)  
**Retry:** 3x attempts, backoff fixed 30 menit

```ts
// Processor flow (exchange-rate.processor.ts)
1. Promise.all([fetchBI('USD'), fetchBI('CNY'), fetchBI('EUR')])
2. Parse XML → extract sell rate
3. prisma.exchangeRateHistory.create({ usd_sell, cny_sell, eur_sell, fetched_at })
4. return { success: true }

// On error: throw → BullMQ retry; DB record lama tetap melayani GET /
```

**Bootstrap saat worker init (`worker.ts`):**

```ts
// 1. Register repeatable cron (idempotent via stable jobId)
await queue.add(
    "refresh",
    {},
    {
        repeat: { cron: "15 8 * * 1-5", tz: "Asia/Jakarta" },
        jobId: "fx-rate-refresh-cron",
    },
);

// 2. Cold start: DB kosong → langsung fetch sekali
const latest = await prisma.exchangeRateHistory.findFirst({
    orderBy: { fetched_at: "desc" },
});
if (!latest) await queue.add("refresh-bootstrap", {});
```

**BI SOAP endpoint:**

```
GET https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursLokal3
params: mts={USD|CNY|EUR}, startdate={yyyy-mm-dd}, enddate={yyyy-mm-dd}
```

---

## Utility

```ts
// exchange-rate.utils.ts

export type SupportedCurrency = "USD" | "CNY" | "EUR";

export function convertToIdr(
    amount: number,
    currency: SupportedCurrency,
    rates: Record<SupportedCurrency, number>,
): number {
    return Math.round(amount * rates[currency]);
}
```

**Usage di PO module (nanti):**

```ts
import { convertToIdr } from "../master/exchange-rate/exchange-rate.utils.js";

const rateRecord = await exchangeRateService.getLatest();
const totalIdr = convertToIdr(500, "USD", rateRecord.rates);

// Simpan di PO:
// po.exchange_rate_id = rateRecord.id      ← FK ke history
// po.usd_sell        = rateRecord.rates.USD ← snapshot value
```

---

## Directory Structure

```
src/
├── modules/application/
│   └── master/
│       ├── master.route.ts
│       └── exchange-rate/
│           ├── exchange-rate.schema.ts
│           ├── exchange-rate.service.ts
│           ├── exchange-rate.controller.ts
│           ├── exchange-rate.route.ts
│           ├── exchange-rate.worker.ts
│           └── exchange-rate.utils.ts
│
├── queues/
│   └── exchange-rate.processor.ts
│
└── worker.ts                         ← tambah registerQueue('fx-rate-refresh', ...)

prisma/
└── schema.prisma                     ← tambah ExchangeRateHistory model

src/lib/
└── permissions.ts                    ← tambah MASTER.EXCHANGE_RATE_REFRESH
```

**Perubahan `app.routes.ts`:**

```ts
appRoutes.route("/rbac", rbacRoute);
appRoutes.route("/master", masterRoute); // baru
```

---

## Dependencies Baru

| Package           | Alasan                                                               |
| ----------------- | -------------------------------------------------------------------- |
| `fast-xml-parser` | Parse XML response dari BI SOAP; Bun tidak punya built-in XML parser |

Install: `bun add fast-xml-parser`

---

## Testing Plan

**Unit (`src/test/master/exchange-rate/service.test.ts`):**

- `getLatest()` return DTO dengan `stale: false` jika `fetched_at` < 26h
- `getLatest()` return DTO dengan `stale: true` jika `fetched_at` > 26h
- `getLatest()` throw 503 jika DB kosong
- `refresh()` insert record baru dan return `stale: false`
- `refresh()` return stale jika BI SOAP gagal + DB ada record
- `refresh()` throw 503 jika BI SOAP gagal + DB kosong
- `convertToIdr(500, 'USD', { USD: 16000, CNY: 2200, EUR: 17500 })` = `8000000`

**Integration (`src/test/master/exchange-rate/route.test.ts`):**

- `GET /api/app/master/exchange-rates` → 200 + DTO shape valid
- `GET /api/app/master/exchange-rates` tanpa auth → 401
- `POST /api/app/master/exchange-rates/refresh` tanpa permission → 403
- `POST /api/app/master/exchange-rates/refresh` dengan permission → 200

**SOP:** `backend-testing`

---

## Backend SOP Checklist

- [ ] **Database** — `ExchangeRateHistory` model + `@@index([fetched_at(sort: Desc)])` + migration (`backend-database`)
- [ ] **Schema & DTO** — `ResponseExchangeRateSchema` + `ResponseExchangeRateDTO` (`backend-schema-dto`)
- [ ] **Service** — `getLatest`, `refresh`, `isStale`, `mapToDTO`; no N+1; BI fetch parallel (`backend-service`)
- [ ] **Controller** — thin handler; `ApiResponse.sendSuccess`; `logActivity` di `POST /refresh` (`backend-controller-routes`)
- [ ] **Routes** — mount di `master.route.ts`; `requirePerm('master:exchange_rate:refresh')` di refresh endpoint (`backend-controller-routes`)
- [ ] **Permissions** — tambah `MASTER.EXCHANGE_RATE_REFRESH` ke `permissions.ts` + seed DEVELOPER
- [ ] **Worker** — `exchange-rate.processor.ts` terdaftar di `worker.ts`; bootstrap cold-start handling
- [ ] **Type safety** — `rtk tsc --noEmit` hijau; no `any` (`backend-type-safety`)
- [ ] **Test** — unit service + integration routes; `bun test` hijau (`backend-testing`)
- [ ] **Dependency** — `bun add fast-xml-parser`

---

## References

- Spec lama: `api/_temp/exchange-rate/README.md`
- Consumers (nanti): `purchasing/purchase-order/` via `convertToIdr` + FK ke `exchange_rate_history.id`
- Permissions: `src/lib/permissions.ts`
