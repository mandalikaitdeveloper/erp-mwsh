# L643 — A dependent field sat on an earlier wizard step than its controlling field

Date: 2026-12-22 · Area: frontend · Source: browser · Status: active
Keywords: wizard, builder, step, dependent, field, ui.md

## Symptom

Live browser QA found no checkbox "Wajib uji khusus" in the FG Builder of a new FG. The checkbox sat on the Detail step and showed only while "Rencanakan Pembelian" was on.

## Cause

The `ui.md` wireframe drew "Rencanakan Pembelian" on the Detail step. In code that setting is on the later Pembelian step, so the Detail step always saw it off.

## Rule

Place a dependent field on the wizard step of its controlling field; read the step components first.

## Guard

`apps/web/src/test/item/fg/builder/fg-builder-special-test.test.tsx`: the Pembelian step cases and the case that the Detail step shows no checkbox.

## Evidence

QA finding Q5 in `docs/qa/2026-12-22-item-s12d-followups.md`; design fix `250151be8`; screenshot `.design-board/qa/item-s12d-followups/02b-fg-builder-plan-on.png` (local).
