# L165 — Shared query options override every reader

Date: 2026-11-14 · Area: frontend · Source: verify · Status: active
Keywords: queryOptions, retry, QueryClient, default, shared query, exchange-rate, purchase, L074

## Symptom

The `branch-finish` full `test:ui` run failed 5 purchase tests ("missing rate hides the IDR approximation" and others). The track runs had covered only `src/test/master`, and both CODE reviews approved the change.

## Cause

A `retry` rule in `exchangeRateQueries.rates()` overrode the QueryClient default of every reader. Purchase tests use `retry: false`, so the rates query retried and passed their wait. The rule also used `instanceof ApiClientError`, which throws when a test mocks `@/lib/api`.

## Rule

Never set retry in a shared queryOptions factory; pass a screen-only rule where that screen uses the query.

## Guard

Test `use.exchange-rate.test.tsx` "sets no retry of its own" pins the shared factory. The screen passes `skipRetryWhenNoRate` itself. L074 still applies: run every test file that renders a changed hook or query.

## Evidence

Plan `docs/plans/2026-11-14-sop-review-findings.md` ledger row `finish fix`; `apps/web/src/test/purchase/po/candidates/components/candidates-list.test.tsx`.
