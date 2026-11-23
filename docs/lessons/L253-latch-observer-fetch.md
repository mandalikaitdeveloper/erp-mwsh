# L253 — Latch observer-triggered fetches

Date: 2026-11-23 · Area: frontend · Source: review · Status: active
Keywords: IntersectionObserver, fetchNextPage, infinite, latch, sentinel, isFetchingNextPage, cancelRefetch

## Symptom

Codex CODE review r1 finding A-F1 (medium): `use-load-more-sentinel.ts:28` calls `onLoadMore` for every intersecting entry with no in-flight latch. The RED test fired three intersecting callbacks before a rerender: `expected "vi.fn()" to be called 1 times, but got 3 times`.

## Cause

The hook relied on `isFetchingNextPage` to block repeats. React state reaches the observer callback only after the next render, so callbacks in that gap each start `fetchNextPage`. The default `cancelRefetch` then cancels and restarts the fetch.

## Rule

Latch a fetch started from a browser observer in a ref; isFetching state arrives one render late.

## Guard

Test "fires several intersecting callbacks before a rerender" in `apps/web/src/test/components/table/data-table-load-more.test.tsx`; the `called` latch in `apps/web/src/components/ui/table/use-load-more-sentinel.ts`.

## Evidence

Fix `da060cad5`; review `docs/reviews/2026-11-23-po-list-infinite-autoload-code-branch-r1.md`.
