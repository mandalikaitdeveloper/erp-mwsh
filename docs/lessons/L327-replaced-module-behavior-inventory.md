# L327 — Inventory replaced module behavior

Date: 2026-11-27 · Area: process · Source: user · Status: active
Keywords: replace, old module, behavior, FG, RM, item, discovery, Others, import

## Symptom

The user found that the item import allowed Others only for RM ("masa hanya di RM padahal FG juga bisa is_others"), then
asked for a review of the FG and RM behaviors that the design missed. The review added BR20–BR27.

## Cause

Discovery listed the rules from the request and the module docs, not from the code of the FG and RM modules that the
item module replaces. These old behaviors had no BR: Others on FG, SKU lock on edit, and new units and sizes on save.
Bulk Others, import skip mode, duplicate rows, print, and permanent delete had no BR either.

## Rule

When a module replaces old modules, list each old behavior from code as a BR or a non-goal.

## Guard

none yet: add a discovery step to `feature-discovery` (step 2, codebase findings) at the next fold.

## Evidence

Plan 1 notes N8 and N9, tasks T25–T30 in `docs/plans/2026-11-27-item-foundation.md`; `docs/modules/item/README.md`
BR20–BR27 and the Clarifications entries of 2026-11-27.
