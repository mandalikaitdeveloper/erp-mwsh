# L616 — Wait until a loading select is enabled before the click

Date: 2026-12-22 · Area: frontend · Source: verify · Status: active
Keywords: flaky, SelectForm, isLoading, disabled, combobox, findByRole, waitFor, CI, vitest

## Symptom

CI job `frontend-ui` of PR 1079 failed one test of 4955: `Unable to find role="option" and name "Gudang RM B"`. The same test failed once locally under load.

## Cause

`SelectForm` is disabled while its options load. `findByRole` returns the disabled button at once, and a click on it opens nothing.

## Rule

In a UI test, wait until a SelectForm with loading options is enabled before you click it.

## Guard

The wait in `apps/web/src/test/qc/incoming/incoming-final-dialog.test.tsx` (AC35). No lint rule yet.

## Evidence

With a 50 ms delay on the `destinationWarehouses` mock the test failed the same way; with the wait it passed. Fix `9494eb8ec`.
