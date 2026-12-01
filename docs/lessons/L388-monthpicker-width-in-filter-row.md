# L388 — Give MonthPicker a fixed width in a flex filter row

Date: 2026-12-01 · Area: frontend · Source: user · Status: active
Keywords: MonthPicker, w-full, filter-row, flex-1, search, layout, item-stock

## Symptom

The user opened "Stok FG Item" (`/warehouse/item-stock/fg`) on staging. The month picker filled the whole filter row and ran past the card edge. The search box shrank to its icon, and the "Filter" button was off screen. The user called the layout unusable.

## Cause

The `MonthPicker` trigger has `w-full` in its base classes (`apps/web/src/components/ui/form/month-picker.tsx:50`). The Daftar filter row passed no width (`stock-daftar.tsx:92`). The search wrapper used `md:flex-1` with a zero basis, so the picker took the row. Every other caller passes `w-44` or wraps the picker in a fixed-width box. The S7a reviews and tests did not look at the rendered row.

## Rule

In a flex filter row, give MonthPicker a fixed width; its trigger defaults to w-full.

## Guard

None yet. The plan of `feature/live-stock` fixes the item stock filter rows. A task of that plan adds this rule to the filter row section of `frontend-ui`. The Plan gate blocks that skill edit before the start bundle.

## Evidence

The user's screenshot and words on 2026-12-01 ("gila kamu ya buat desain seperti itu"). Module docs: `docs/modules/warehouse/item-stock-live/README.md` → Clarifications, Session 2026-12-01.
