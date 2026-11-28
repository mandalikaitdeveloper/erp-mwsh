# L337 — Check every column source of an export

Date: 2026-11-28 · Area: review · Source: review · Status: active
Keywords: export, import, round trip, columns, channel master, inactive, design

## Symptom

DESIGN review r1 F1 was high. The design promised an import of the current FG rekap CSV without edits. That export lists every channel of the master. The import refuses an inactive channel column.

## Cause

The design checked the header shape of the export only. It did not check where the columns come from. `inventory/issuance/fg/issuance.service.ts:526` reads the whole channel master. A second gap was the seeded channel ALL, which the current multi import refuses.

## Rule

Before a design promises an export imports again, list where each export column comes from.

## Guard

none yet. The user kept the refusal, and the docs state the limit (BR19, AC16b). The design checklist has no line for it.

## Evidence

`docs/reviews/2026-11-27-item-issuance-design-r1.md` F1; Clarifications DESIGN review r1 and round 4 in `docs/modules/item/issuance/README.md`.
