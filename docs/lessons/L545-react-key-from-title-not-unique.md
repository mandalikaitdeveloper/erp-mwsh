# L545 — A menu title is not a unique React key

Date: 2026-12-11 · Area: frontend · Source: live QA · Status: active
Keywords: react key, duplicate key, sidebar, title, rename, Rekomendasi, console error, list

## Symptom

Live QA of PR #857 showed many console errors "Encountered two children with the same key, `Rekomendasi`" on every page with the sidebar.

## Cause

`NavItems` in `apps/web/src/components/layout/sidebar-nav.tsx` used `key={item.title ?? idx}`. With the FG forecast active, `filterSidebarItems` renames both "Forecast RM" and "Sementara" to "Rekomendasi", so two siblings had one key.

## Rule

Key a rendered list by a field that is unique among siblings, or join the index to the title; never by a display title alone.

## Guard

UI test `apps/web/src/test/layout/sidebar-nav.test.tsx` → "QA Q5 renders two Rekomendasi branches without a duplicate React key" fails on a duplicate-key console error.

## Evidence

`docs/qa/2026-12-10-qc-sampling-standard-simplify.md` → Live browser QA, finding Q5; fix commit 2e1c4ae1e.

Staging note (back-merge 2026-12-11): `staging` already names the Sementara branch "Rekomendasi Sementara" (`sidebar.config.ts:822`), so only the key guard and the test came over.
