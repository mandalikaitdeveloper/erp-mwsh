# L250 — Route error retry must rerun the loader

Date: 2026-11-23 · Area: frontend · Source: browser · Status: active
Keywords: route, error, errorComponent, reset, invalidate, loader, retry, Coba-Lagi

## Symptom

QA BB56 made the stock opname list loader fail in the browser. The default route error page showed "Coba Lagi". Two clicks sent no new request, and the page stayed on "Gagal Memuat Halaman".

## Cause

`router.tsx` passed the errorComponent `reset` to `RouteError`. That `reset` clears only the error boundary; the failed loader match stays. TanStack Router reruns a loader only after `router.invalidate()`.

## Rule

Retry a failed route loader with router.invalidate(); the errorComponent reset only clears the boundary.

## Guard

`DefaultRouteError` in `apps/web/src/components/route-error.tsx` calls `router.invalidate()`. Test `apps/web/src/test/components/route-error.test.tsx`. The rule line is in `.agents/skills/frontend-route/references/errors-and-pending.md`.

## Evidence

QA report `docs/qa/2026-11-22-warehouse-stock-opname.md` → BB56; screenshots 24 and 25 in `.design-board/qa/stock-opname/`; test `reloads the route loader through router.invalidate on Coba Lagi, not only the error boundary`.
