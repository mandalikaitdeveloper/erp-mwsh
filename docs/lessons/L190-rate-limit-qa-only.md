# L190 — Plan 429 as a QA case

Date: 2026-11-18 · Area: process · Source: review · Status: active
Keywords: rateLimiter, 429, NODE_ENV, test, QA

## Symptom

DESIGN r1 F6 added a 30-per-minute report limit. The orchestrator found that `rateLimiter` returns early under `NODE_ENV=test` (`apps/api/src/middleware/rate.limit.ts:110`), so no `bun test` can prove the 429.

## Cause

The design assumed every acceptance criterion can become an automated API test.

## Rule

Plan a 429 acceptance case as QA black box; rateLimiter skips every request under NODE_ENV=test.

## Guard

`sales-analytics.route-guard.test.ts` asserts that both report routes carry the limiter; QA black box BB20 proves the 429 on a dev server.

## Evidence

`docs/reviews/2026-11-16-forecast-sales-analytics-design-r1.md` (F6 disposition); `docs/qa/2026-11-18-forecast-sales-analytics.md` (BB20).
