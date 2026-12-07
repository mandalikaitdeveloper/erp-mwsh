# L507 — Repeated lines need a line id in the response

Date: 2026-12-07 · Area: frontend · Source: review · Status: active
Keywords: FT08, key, index, BR35, repeated, line id, response, React

## Symptom

CODE review of the QA-fix delta (FT08) refused the key `${index}:${component_item_id}` for expanded recipe rows. BR35 allows two lines of one component, and the line response had no id.

## Cause

The S3a-1 contract returned recipe lines without their `production_recipe_lines.id`, so the web had no stable data key for repeated components.

## Rule

When a list allows repeated items, return each row id in the response; key rows by it.

## Guard

`apps/web/src/test/production/recipe/components/recipe-item-row.test.tsx` → "shows both rows of FO-AAA (10,85 and 0,7) and React logs no duplicate-key warning"

## Evidence

commits `421f0c41a`, `e9e9520f5`, `0b8e879da`; `docs/reviews/2026-12-07-item-fg-builder-recipe-code-qafix.md`
