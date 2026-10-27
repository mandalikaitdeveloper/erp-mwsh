# L053 — Ownership covers test importers

Date: 2026-10-27 · Area: process · Source: execution · Status: active
Keywords: ownership, plan, test, label, sidebar, forecast, removal, fixture

## Symptom

The fe gate failed on `apps/web/src/test/layout/sidebar.permissions.test.ts` after the Purchase menu changed, and later `test/forecast/rm/.../recommendation-work-order-dialog.test.tsx` failed on the renamed "Approve Work Order" button. Neither file had an owner in the plan.

## Cause

The plan listed only files inside the module. Shared screens and tests outside it read the renamed labels and the removed menu entries.

## Rule

Before a plan, grep tests outside the module for each renamed label or removed symbol; give each hit an owner.

## Guard

Rule line in `.agents/skills/feature-plan/SKILL.md` → Ownership rules. No machine check: none yet.

## Evidence

Branch `refactor/purchase-simplify`, commits `ba8db4cc` and `b0c60f64` (orchestrator edits, disclosed and reviewed in CODE r1 and r2).
