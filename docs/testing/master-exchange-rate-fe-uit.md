# Master exchange rate FE UIT

Browser status: run, 3 of 3 cases pass (2026-11-14, user approved the browser run). Source:
commit `f85c616c3` (T7); API on `:3000` (Redis DB 5) and Vite on `:3001`; disposable local
database `flamboyan_sop_review` (seeded, no rate row for E-01 and E-02; one row inserted with SQL
for E-03); Playwright Chromium at 1366 × 860 and 390 × 844. The worker did not run, so no Bank
Indonesia call happened.
Plan: [2026-11-14-sop-review-findings](../plans/2026-11-14-sop-review-findings.md). Module docs: [master/exchange-rate](../modules/master/exchange-rate/README.md).

## Accounts

| Actor | Permission keys |
|---|---|
| Seeded developer account (system position) | all keys (system bypass) |

A non-system account without `master:exchange_rate:refresh` is covered by the UI test
`exchange-rate-unavailable.test.tsx` ("hides the refresh action").

## Browser cases

| Case | Actor | Steps | Expected result | Result |
|---|---|---|---|---|
| E-01 | Developer | No rate row. Open **Kurs Valuta**. | No `POST /api/app/master/exchange-rates/refresh`. The page shows "Data kurs belum tersedia" and "—" in each card. | Pass on desktop and mobile: 0 refresh POSTs; alert shown. |
| E-02 | Developer | Same page, 390 px wide. | No horizontal scroll; the alert and the **Perbarui kurs** button fit. | Pass. |
| E-03 | Developer | Insert one rate row with SQL. Reload. | Four rate cards show `Rp …`; no alert. | Pass on desktop and mobile: no alert, 0 refresh POSTs. |

## Automated evidence

- `apps/web/src/test/master/exchange-rate/exchange-rate-route-loader.test.ts`: 503 resolves to `null`, no refresh, no retry; other errors reach the error component.
- `apps/web/src/test/master/exchange-rate/use.exchange-rate.test.tsx`: refresh writes the rates query and the success notice; a 429 reaches the error toast.
- `apps/web/src/test/master/exchange-rate/exchange-rate-unavailable.test.tsx`: alert text; button only with the key; disabled while pending.
- Screenshots (local, not committed): `<scratchpad>/visual/exchange-rate-{empty,filled}-{desktop,mobile}.png`.
