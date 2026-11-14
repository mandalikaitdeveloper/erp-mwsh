# Master exchange rate — API

Routes: `apps/api/src/modules/application/master/exchange-rate/exchange-rate.route.ts`. Schemas:
`packages/shared/src/master/exchange-rate/`. Every route runs `authenticate` and
`requireActive` first (401 without a valid token, 403 for an account that is not active).

| Method and path | Permission | Schemas | Success | Errors | Status |
|---|---|---|---|---|---|
| `GET /api/app/master/exchange-rates` | none (S01 global lookup read) | `ResponseExchangeRateSchema` | 200 latest rates | 401, 503 (no rate stored yet) | implemented ([plan](../../../plans/2026-11-14-sop-review-findings.md)) |
| `POST /api/app/master/exchange-rates/refresh` | `master:exchange_rate:refresh` | `ResponseExchangeRateSchema` | 200 fresh or latest stored rates | 401, 403, 429 `RATE_LIMIT_EXCEEDED` (6th request in 60 s), 503 (fetch failed and no row stored) | implemented ([plan](../../../plans/2026-11-14-sop-review-findings.md)) |

The refresh writes an activity log row. Postman: folder `Master / Exchange Rate` in
`apps/api/docs/postman/erp-flamboyan.postman_collection.json`.
