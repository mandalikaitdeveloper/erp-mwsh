# L074 — A hook swap in a component breaks tests in other folders that mock the old hook

Date: 2026-11-05 · Area: frontend · Source: verify · Status: active
Keywords: vi.mock, hook, test:ui, scoped, QueryClient, stale-mock

## Symptom

The full `bun run --cwd apps/web test:ui` on `main` failed 2 tests in `src/test/reports/master-reports.test.tsx` with `No QueryClient set, use QueryClientProvider to set one`. The stack trace pointed to `useReadableSupplierOptions` inside `RMList`.

## Cause

Commit `de8b4e20` replaced `useSupplierQuery` in `RMList` with a new supplier-options hook. The test in `src/test/reports/` still mocked `useSupplierQuery`, so the real hook ran `useQuery` without a provider. The fix ran `test:ui` only for `src/test/inventory`, and the CI job `frontend-ui` did not run (billing block), so the break reached `main`.

## Rule

After you change the hooks a component calls, run every test file that renders it, in any folder.

## Guard

`frontend-verify` step 3 already requires the full `test:ui` once before the PR; a scoped run is not that step. Find the readers with `grep -rln "<Component>" apps/web/src/test`. No machine check: none yet.

## Evidence

Commit `de8b4e20` (PR #202); fix on branch `feature/erp-favicon` in `apps/web/src/test/reports/master-reports.test.tsx`, 18 of 18 tests pass, full `test:ui` 1348 of 1348.
