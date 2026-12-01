# L369 — Mock useNavigate outside RouterProvider

Date: 2026-12-01 · Area: frontend · Source: execution · Status: active
Keywords: useRouter, RouterProvider, useNavigate, vi.mock, stderr, reporter, verbose, warning, vitest

## Symptom

`src/test/purchase/po/rbac.test.tsx` printed `Warning: useRouter must be used inside a <RouterProvider> component!` 9 times, and every test passed. The first repro run with the default reporter showed no stderr at all.

## Cause

`PurchaseOrderActiveDetail` calls `useNavigate()`. The test mocked only `Link` from `@tanstack/react-router`, so the real `useNavigate` ran without router context. The default Vitest reporter in a non-TTY shell hides the stderr of a passed test, so the warning was not seen.

## Rule

Mock useNavigate when a component test has no RouterProvider; find stderr warnings with the verbose reporter.

## Guard

`.agents/skills/frontend-testing/references/patterns.md` → "Router in tests" (the L369 line). The `console.warn` guard in `afterEach` of the detail block of `rbac.test.tsx` fails when this warning returns there.

## Evidence

Commit b74701cca (fix and guard); `docs/plans/2026-12-01-po-rbac-router-warning.md` → Record; `docs/reviews/2026-12-01-po-rbac-router-warning-code-branch-r1.md`.
