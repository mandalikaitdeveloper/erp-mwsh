# Exchange Rate Module

> Base path: `/api/app/exchange-rates` · Source: `api/src/modules/application/exchange-rate/` · Spec: `api/docs/superpowers/specs/2026-06-08-rm-supplier-currency-design.md`

Modul shared yang menyediakan kurs IDR vs (USD, CNY, EUR, JPY) untuk seluruh aplikasi.
Cache di Redis (TTL 25h), refresh harian via BullMQ cron 06:00 WIB dari open.er-api.com,
stale-fallback bila API down.

---

## Fitur

| Fitur | Endpoint | Auth |
| :--- | :--- | :--- |
| Get current rates | `GET /` | semua role |
| Force refresh | `POST /refresh` | DEVELOPER |

---

## Schema (DTO)

**Source:** `api/src/modules/application/exchange-rate/exchange-rate.schema.ts`

```ts
export const ResponseExchangeRateSchema = z.object({
    base: z.literal("IDR"),
    rates: z.object({
        USD: z.number(),
        CNY: z.number(),
        EUR: z.number(),
        JPY: z.number(),
    }),
    fetched_at: z.coerce.date(),
    stale: z.boolean(),
});
export type ResponseExchangeRateDTO = z.infer<typeof ResponseExchangeRateSchema>;
```

| Field | Type | Catatan |
| :--- | :--- | :--- |
| `base` | `"IDR"` | Selalu IDR — kurs menyatakan berapa IDR per 1 unit foreign |
| `rates.USD` | `number` | IDR per 1 USD |
| `rates.CNY` | `number` | IDR per 1 CNY |
| `rates.EUR` | `number` | IDR per 1 EUR |
| `rates.JPY` | `number` | IDR per 1 JPY |
| `fetched_at` | `Date` | Waktu terakhir kurs di-fetch dari sumber |
| `stale` | `boolean` | `true` bila cache expired dan fallback ke data lama |

---

## Routing

Semua endpoint di bawah base path `/api/app/exchange-rates`. Auth gate diwarisi dari app middleware.

| Method | Path | Body | Response | Status |
| :--- | :--- | :--- | :--- | :--- |
| GET | `/` | — | `ResponseExchangeRateDTO` | 200 |
| POST | `/refresh` | — | `ResponseExchangeRateDTO` | 200 |

---

## Error catalog

| HTTP | Message | Trigger |
| :--- | :--- | :--- |
| 401 | `UNAUTHORIZED` | Bearer absent/expired |
| 403 | `FORBIDDEN` | Non-DEVELOPER POST /refresh |
| 503 | `Kurs belum tersedia, coba lagi nanti` | Cache empty + API down (cold-start scenario) |

---

## Worker

BullMQ queue `fx-rate-refresh`, repeatable schedule `0 6 * * *` (Asia/Jakarta).
Bootstrap job enqueued at worker init. See `api/src/modules/application/exchange-rate/queue/exchange-rate.worker.ts`.

- **Stale-fallback:** bila refresh gagal (API down), data lama di Redis tetap dipakai; response `stale: true`.
- **TTL Redis:** 25 jam — buffer 1 jam dari jadwal harian agar tidak ada window kosong.

---

## Testing

- Unit (mock): `api/src/test/exchange-rate/service.test.ts`
- Integration (live DB+Redis): `api/src/test/exchange-rate/route.test.ts`
- Run: `bun test src/test/exchange-rate/`

---

## References

- Spec: `api/docs/superpowers/specs/2026-06-08-rm-supplier-currency-design.md`
- Consumers: `inventory/rm/supplier/` (via `convertToIdr`), `inventory/rm/rm.service.ts` (pivot snapshot)
- Supplier docs: [`../inventory/rm/supplier/README.md`](../inventory/rm/supplier/README.md)
