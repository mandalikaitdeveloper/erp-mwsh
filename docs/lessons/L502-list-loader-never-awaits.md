# L502 — List loader never awaits

Date: 2026-12-07 · Area: frontend · Source: user · Status: active
Keywords: loader, await, pendingComponent, RoutePending, search, skeleton, startQuery, FD05

## Symptom

The user reported: searching or filtering Forecast FG shows the full page skeleton and the search input lags. A scratch loader test gave `expected 'blocked' to be 'resolved'`. 32 list routes in 12 modules had the same loader.

## Cause

Each list route had `loaderDeps: ({ search }) => ({ search })` and a loader that awaited or returned its list query. Every URL search change reran the loader, and after `defaultPendingMs` (300 ms) the router replaced the page with `RoutePending`. The skill told new loaders to return `queryClient.query(...)`.

## Rule

Start a URL-search list with startQuery in the loader; never await or return the list query.

## Guard

`frontend-route/SKILL.md` → Loaders table and `frontend-dev-flow/references/rules.md` FD05 name `startQuery` / `startInfiniteQuery`; `frontend-code-review` FD05 row flags a list loader that awaits; one loader test per route uses `loaderOutcome` (`apps/web/src/test/lib/loader-probe.ts`).

## Evidence

Plan `docs/plans/2026-12-07-list-search-loading.md` (Discovery → root cause); helper commit `992f9fbb6`; skill commit `243a3815e`; tests `apps/web/src/test/forecast/forecast-route-loader.test.ts` and the other `*-loaders.test.ts` files.
