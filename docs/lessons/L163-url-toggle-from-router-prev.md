# L163 — Multi-select toggle read the rendered URL value during a pending navigation

Date: 2026-11-14 · Area: frontend · Source: browser · Status: active
Keywords: toggle, multi-select, url, search, navigate, pending, loader, lost-update, category_slugs

## Symptom

UIT C-01: on Forecast RM, the user ticked "Main Bottle" and then "Shrink" in "Kategori RM". The URL kept only `category_slugs=shrink`. It happened when the second tick came before the list loader finished (250 ms gap with a slow API).

## Cause

`RmCategoryFilter` built the next list from its `value` prop, the committed URL. The route loader depends on the search, so the router keeps the new location pending until the loader resolves. A second tick in that window started from the old list. Vitest passed because the mocked router never had a pending navigation.

## Rule

Compute a toggle of a URL list inside the navigate search updater (prev), never from the rendered search value.

## Guard

`useForecastRmTableState().toggleCategorySlug` toggles inside `navigate({ search: (prev) => … })`. TanStack Router passes the pending location as `prev` (`router-core` `buildLocation`).
Test 1: `index.test.tsx` "a second tick while the first navigation is pending keeps both categories".
Test 2: `use.rm.test.tsx` "toggleCategorySlug adds and removes one slug against the search the router passes".
Fold the rule into `frontend-route` (URL state) at the next fold.

## Evidence

`docs/testing/forecast-rm-category-filter-fe-uit.md` (C-01, 2026-11-14 run); browser probe with a 1.5 s delayed `GET /api/app/forecast/rm` (before: `shrink`, after: `main-bottle,shrink`).
