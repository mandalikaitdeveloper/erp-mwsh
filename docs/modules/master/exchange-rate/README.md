# Master exchange rate

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented
Owner modules: backend `apps/api/src/modules/application/master/exchange-rate/`, contract `packages/shared/src/master/exchange-rate/`, frontend `apps/web/src/features/master/exchange-rate/`
Base path: `/api/app/master/exchange-rates`
Plans: [2026-11-14-sop-review-findings](../../../plans/2026-11-14-sop-review-findings.md)
Legacy docs: `apps/api/docs/application/master/exchange-rate/` (worker, BI SOAP parsing)

## Purpose

The exchange rate is the latest Bank Indonesia selling rate of USD, CNY, EUR, and JPY against
IDR. The worker stores one history row per fetch. Purchase screens and the RM supplier table
convert supplier prices to IDR with the latest row. This folder records the access decision and
the refresh limits from the 2026-11-14 SOP review.

## Codebase findings

- `apps/api/src/modules/application/app.routes.ts:19` applies `authenticate` and `requireActive`
  to every application route.
- `useExchangeRates` and `useConvertToIdr` (`features/master/exchange-rate/use.exchange-rate.ts`)
  read the list in `purchase/po/components/form/po-editor.tsx`, `purchase/po/components/actions/approve-dialog.tsx`,
  `purchase/po/components/actions/amend-drawer.tsx`, `purchase/po/candidates/components/` (list, card,
  compare dialog), and `inventory/rm/components/rm-supplier-table.tsx`. None of them checks a
  rate permission. No read key exists in `packages/shared/src/rbac/permissions.ts`.
- Before this change, the route loader called `POST /refresh` on a 503. With `defaultPreload:
  'intent'` (`apps/web/src/router.tsx`), a hover on the sidebar link could start a Bank Indonesia
  fetch and an activity log row (repo review finding 1).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Any active account | Read the latest rates | none (S01 global lookup read) | global | implemented |
| Rate refresher | Fetch Bank Indonesia rates now | `master:exchange_rate:refresh` | global | implemented |

A system position passes every permission check.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Any active account reads the latest rates. The response holds `id`, `base`, the rates, `fetched_at`, and `stale`. | route (no `requirePerm`), `ResponseExchangeRateSchema` | implemented |
| BR2 | One account starts at most 5 refreshes in 60 s. The 6th answers 429 `RATE_LIMIT_EXCEEDED`. | route `rateLimiter` (`exchange-rate-refresh`) | implemented |
| BR3 | A Bank Indonesia request ends after 15 s, and a response body over 256 KiB is rejected. The refresh then returns the latest stored row, or 503 when none exists. | `exchange-rate.worker.ts` (`BI_FETCH_TIMEOUT_MS`, `BI_MAX_RESPONSE_BYTES`), `exchange-rate.service.ts` | implemented |
| BR4 | Navigation never refreshes. A 503 on the screen shows the empty state; only a refresher sees **Perbarui kurs**. | route loader, `ExchangeRateUnavailable` | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given no rate is stored, when a user opens or hovers **Kurs Valuta**, then no `POST /refresh` is sent and the page shows "Data kurs belum tersedia". | `exchange-rate-route-loader.test.ts`; UIT E-01 |
| AC2 | Given a refresher on the empty state, when the refresh fails, then the error toast shows the backend message. | `use.exchange-rate.test.tsx` (429 case) |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | No token | Call either route without a token | 401 | S01, S20 | `route.test.ts` "401 without token" (both routes) | implemented |
| AB2 | Read without a permission | An active account without a key reads the rates | 200 by decision; the BR1 fields only (no actor or internal field) | S01 (global lookup read) | `route.test.ts` "200 for a token without a permission (global lookup read)" | implemented |
| AB3 | Refresh without a permission | An active account without the key calls `POST /refresh` | 403; no fetch, no row | S01 | `route.test.ts` "403 without permission" | implemented |
| AB4 | Refresh flood | One account sends many refreshes | The 6th inside 60 s gets 429 | S15, S22 | `route.test.ts` "429 on the 6th refresh by one account inside 60 s" | implemented |
| AB5 | Hostile or stalled upstream | Bank Indonesia stalls or sends a huge body | Abort after 15 s; reject past 256 KiB; fallback to the stored row | S23, C04 | `worker.test.ts` timeout and size cap tests; `service.test.ts` "returns stale data from DB when fetchFn throws" | implemented |

The model has no scope (warehouse, outlet, client), so no cross-scope row applies (S09).

## SOP decisions

| Rule | Decision |
|---|---|
| S01 | The list is a global lookup read: no `requirePerm`, listed in `GLOBAL_LOOKUP_READ_ROUTES`. Owner decision 2026-11-14. |
| S15 | Refresh is rate limited per account (5 per 60 s, no block). |
| T02 | The list tests 401 and 200 for a token without a permission; it has no 403 test. |

See [api.md](api.md) and [ui.md](ui.md).
