# L495 — A plan case named a pager button that the shared pager does not have

Date: 2026-12-05 · Area: process · Source: execution · Status: active
Keywords: plan, case, shared component, DataTablePagination, pager, wireframe, reuse, custom control, feature-plan, T20.4

## Symptom

The `fe` worker of T20 built its own pager with page number buttons in the feature folder and hid the shared one (`showPagination={false}`). Its report says that the shared pager has directional buttons only.

## Cause

Case T20.4 of the plan said that a click on "2" asks page 2. The wireframe of `ui.md` shows `< 1 2 3 >`. The plan author did not read `data-table-pagination.tsx`: it shows "page / pages" and four arrow buttons. The worker met the case text and broke the reuse rule (`AGENTS.md` → Coding guidelines 3).

## Rule

Before a plan case names a control of a shared component, read the component; write its real label.

## Guard

none yet. The plan change of T20.4 names the button "Halaman berikutnya", and a fix dispatch replaces the feature pager. Follow-up at the fold: one line in `feature-plan` → Task rules.

## Evidence

T20 commit `6e128fd58` (`sampling-standard-list-table.tsx`, the `nav` block); the `fe` ledger rows of T20 and the main ledger row `plan-change T20.4` of `docs/plans/2026-12-04-qc-sampling-standard.md`.
