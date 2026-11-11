# L113 — Match test paths to the script glob

Date: 2026-11-11 · Area: process · Source: review · Status: active
Keywords: test:migration, glob, package.json, Verification, plan, path

## Symptom

PLAN review r2 F1: T1 put its migration test in `apps/api/src/test/inventory/rm/`, but T1's Verification runs `bun run test:migration`.

## Cause

`test:migration` runs only `src/test/migration/` (`apps/api/package.json:28`). The author chose the folder from the module. The author did not read the script glob, so that command never ran the test.

## Rule

Before you write a test path into a Verification, check the glob of the package script that runs it.

## Guard

none yet. Follow-up: a `feature-plan` checklist line in the next lessons fold.

## Evidence

`docs/reviews/2026-11-11-rm-supplier-currency-plan-r2.md` F1; the test moved to `apps/api/src/test/migration/supplier-material-currency.migration.test.ts`.
