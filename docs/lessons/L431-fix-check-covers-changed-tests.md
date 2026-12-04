# L431 — Fix check skipped the folder of a changed test

Date: 2026-12-04 · Area: process · Source: verify · Status: active
Keywords: test:ui, scope, folder, fix, hook, caller, my-tasks, baseline

## Symptom

The O7 baseline on `feature/item-stock-s7c2` failed one web UI test. The test was `my-tasks.invalidation.test.tsx`, case "BR17 starting a stock opname invalidates the my-tasks count". It threw `TypeError` when it read `slug` at `use.stock-opname.ts:276`.

## Cause

Fix batch A of CODE review fe r1 changed the start hook to read `data.warehouse.slug`. The same batch also edited `my-tasks.invalidation.test.tsx`. The fix check ran `test:ui` on four folders only: `stock-opname`, `transfer`, `item-stock`, and `components`. The `my-tasks` folder was not in the list, so the old fixture `{} as never` broke the test unseen. The CODE review saw only the diff and the passing check output.

## Rule

Scope a fix's test run to every folder holding a changed test or a caller of a changed hook.

## Guard

None yet in a skill. The orchestrator now lists the test folders of a fix spec from `git diff --name-only`. It also adds the folders of the callers of each changed hook (`codegraph callers`). A skill line in `orchestrator/references/worker-spec.md` → Track checks is a follow-up for a `docs` branch.

## Evidence

Plan ledger of `docs/plans/2026-12-04-item-stock-s7c2.md`: row baseline O7 (web `test:ui` 1 of 4323 failed) and row fix fe r1 (checks on four folders). Log: `/tmp/item-stock-s7c2/baseline/web-ui.log`.
