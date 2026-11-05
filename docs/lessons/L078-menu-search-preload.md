# L078 — Prevent search hover preloading

Date: 2026-11-04 · Area: frontend · Source: review · Status: active
Keywords: menu, search, preload, router, navigation

## Symptom

PLAN review found that hovering search results could request destination data before selection.
The initial test requirement covered typing and selection but omitted result exploration.

## Cause

The router uses intent preloading by default.
The plan allowed router links without deciding whether result hover should preload each destination.

## Rule

Disable intent preloading for searchable navigation results when selection alone should load destination data.

## Guard

`docs/plans/2026-11-04-menu-search.md` requires CommandItem selections without anchors.
Task T3 requires hover and keyboard tests that reject navigation and preloading before selection.
The menu search regression tests reject preloading before selection.

## Evidence

`apps/web/src/router.tsx:36` sets defaultPreload to intent.
`docs/reviews/2026-11-04-menu-search-plan-r2.md` records F1 and its accepted disposition.
