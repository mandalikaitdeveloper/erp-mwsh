# Exchange Rate (Master)

**Base Path:** `/api/app/master/exchange-rates`
**Source:** `src/modules/application/master/exchange-rate/`
**Prisma Model:** `ExchangeRateHistory`

Modul untuk mengambil dan menyimpan kurs valuta asing (USD, CNY, EUR) dari SOAP API Bank Indonesia (BI), dijalankan secara cron job otomatis setiap pagi hari kerja. Terdapat juga endpoint untuk membaca kurs terbaru dan force refresh secara manual.

---

## 1. Scope & Fitur

| Fitur         | Method | Endpoint   | Deskripsi                                                                        |
| ------------- | ------ | ---------- | -------------------------------------------------------------------------------- |
| Baca Kurs     | GET    | `/`        | Mengambil kurs terbaru (stale >26 jam ditandai flag `stale: true`)               |
| Force Refresh | POST   | `/refresh` | Tarik kurs sekarang juga (membutuhkan permission `master:exchange_rate:refresh`) |

**Out of scope:**

- API eksternal selain BI (saat ini hardcode ke endpoint BI).
- Kurs currency selain USD, CNY, EUR.

---

## 2. Arsitektur & Flow

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as ExchangeRateController
    participant Svc as ExchangeRateService
    participant Worker as BI SOAP Worker
    participant DB as Postgres (exchange_rate_history)

    FE->>API: GET /api/app/master/exchange-rates
    API->>Svc: getLatest()
    Svc->>DB: findFirst(orderBy: fetched_at desc)
    DB-->>Svc: record (or throw if empty)
    Svc-->>API: ResponseExchangeRateDTO
    API-->>FE: 200 OK + data

    FE->>API: POST /api/app/master/exchange-rates/refresh
    API->>Svc: refresh()
    Svc->>Worker: fetchBiRates()
    Worker->>BI: GET BI SOAP Endpoint (XML)
    BI-->>Worker: XML Response
    Worker-->>Svc: parsed rates
    Svc->>DB: create(data)
    DB-->>Svc: new record
    Svc-->>API: ResponseExchangeRateDTO
    API-->>FE: 200 OK + data
```

---

## 3. DTO / Schema

```ts
import { z } from "zod";

export const RequestExchangeRateSchema = z.object({});
export type RequestExchangeRateDTO = z.infer<typeof RequestExchangeRateSchema>;

export const ResponseExchangeRateSchema = z.object({
    id: z.string().guid(),
    base: z.string(), // "IDR"
    rates: z.object({
        USD: z.number(),
        CNY: z.number(),
        EUR: z.number(),
    }),
    fetched_at: z.date(),
    stale: z.boolean(),
});
export type ResponseExchangeRateDTO = z.infer<
    typeof ResponseExchangeRateSchema
>;
```

| Field        | Tipe     | Contoh / Keterangan            |
| ------------ | -------- | ------------------------------ |
| `id`         | uuid     | PK                             |
| `base`       | string   | `IDR`                          |
| `rates.USD`  | number   | Nilai jual USD                 |
| `rates.CNY`  | number   | Nilai jual CNY                 |
| `rates.EUR`  | number   | Nilai jual EUR                 |
| `fetched_at` | datetime | Waktu data ditarik dari BI     |
| `stale`      | boolean  | `true` jika usia data > 26 jam |

---

## 4. Routing

| Method | Path       | Request Body | Response                      | Permission                     |
| ------ | ---------- | ------------ | ----------------------------- | ------------------------------ |
| GET    | `/`        | -            | 200 `ResponseExchangeRateDTO` | `(Authenticated)`              |
| POST   | `/refresh` | -            | 200 `ResponseExchangeRateDTO` | `master:exchange_rate:refresh` |

---

## 5. Database

```prisma
model ExchangeRateHistory {
  id         String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  usd_sell   Decimal  @db.Decimal(19, 4)
  cny_sell   Decimal  @db.Decimal(19, 4)
  eur_sell   Decimal  @db.Decimal(19, 4)
  fetched_at DateTime @default(now())

  @@index([fetched_at(sort: Desc)])
  @@map("exchange_rate_history")
}
```

---

## 6. Error Catalog

| HTTP Status | Message                                           | Trigger                                                           |
| ----------- | ------------------------------------------------- | ----------------------------------------------------------------- |
| 401         | Unauthorized                                      | Token tidak valid                                                 |
| 403         | Permission required: master:exchange_rate:refresh | User tidak punya hak untuk refresh manual                         |
| 503         | Exchange rate unavailable, please try again later | Database kosong, dan fetch gagal (atau sedang tidak bisa ditarik) |

---

## 7. Testing

Integration test:
`bun test src/test/master/exchange-rate/route.test.ts`
Unit test (Utils):
`bun test src/test/master/exchange-rate/utils.test.ts`
Unit test (Service):
`bun test src/test/master/exchange-rate/service.test.ts`

---

## 8. Checklist

- [x] Schema & DTO
- [x] Service
- [x] Database Migration
- [x] Worker & Cron Processor
- [x] Controller & Route
- [x] TDD
- [x] Postman
- [x] Documentation

---

## 9. Referensi Silang

- `api/docs/CONVENTIONS.md`
- `api/docs/ERROR_HANDLING.md`
