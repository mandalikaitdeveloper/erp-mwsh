# L191 — Hooks never import components

Date: 2026-11-18 · Area: frontend · Source: review · Status: active
Keywords: FA04, hook, components, cycle, print

## Symptom

CODE fe r1 slice b F2 (medium, FA04): `use.sales-analytics-report.ts` imported the print renderer from `components/`, and `components/index.tsx` imported the hook, which made a cycle.

## Cause

The worker put a pure renderer next to the components that call it. The web gate and the arch tests did not flag a hook that imports from `components/`.

## Rule

Keep a renderer that a hook imports at the feature root; a hook importing components/ breaks FA04.

## Guard

none yet. Follow-up: an arch rule that a `use.*.ts` file never imports from `components/`. The renderer now sits at the feature root (`747eb3c28`).

## Evidence

`docs/reviews/2026-11-18-forecast-sales-analytics-code-fe-r1.md` (b F2).
