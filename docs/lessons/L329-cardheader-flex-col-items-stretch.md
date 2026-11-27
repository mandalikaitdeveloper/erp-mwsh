# L329 — Stretch a flex-col CardHeader

Date: 2026-11-27 · Area: frontend · Source: browser · Status: active
Keywords: cardheader, card, items-start, items-stretch, flex-col, py-6, padding, filter

## Symptom

Live QA at 393 px on `/warehouse/gfg-sby`, tab Stok. The month picker, the search, and the zero-stock switch were
about 180 px wide, not the card width. The placeholder "Cari kode atau nama" was cut. At desktop width the
Stok and Transfer Stok cards also showed a double empty band above their content.

## Cause

`CardHeader` (`apps/web/src/components/ui/card.tsx`) carries `grid … items-start`. A feature that overrides it with
`flex flex-col` keeps `items-start`. In a column flex, every child then shrinks to its content width. `Card` itself carries
`py-6 gap-6`; a header and content with their own padding then add a second band. Component tests in jsdom do not show
either problem.

## Rule

When a CardHeader uses flex-col, add items-stretch; its base items-start keeps children content-wide.

## Guard

None yet. Fixed in `stock-section.tsx` (`items-stretch`) and with `gap-0 py-0` on the Stok and Transfer Stok cards
(commits `35e7eacb6` and `33add0445`). Follow-up: add the two notes to `frontend-ui` → Shared composites on a `docs/`
branch. A skill edit needs a reviewer of another model family (flow §2.0).

## Evidence

Plan `docs/plans/2026-11-27-warehouse-list-detail-layout.md` → Record, Live QA round 2, findings (2) and (4);
screenshots taken in the Orca browser on 2026-11-27.
