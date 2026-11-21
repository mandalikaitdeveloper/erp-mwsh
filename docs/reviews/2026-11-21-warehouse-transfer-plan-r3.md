# PLAN review r3 — warehouse-transfer

- Reviewed commit: `68eafd20b` (delta `6e2f6741b..68eafd20b`, branch `feature/warehouse-transfer`)
- Author: `claude:claude-fable-5-2`
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), effort high (roster of this run).
- Round: 3 of 5. Verdict: APPROVED. Findings: 1 low. The PLAN loop is closed.

## Accepted risks (low only)

- F1 (low): the T20 and T21 Verification text says the route test checks "renders its screen with
  its loader data". Disposition: accepted, not edited, so the approved commit stays valid. The
  worker specs of T20 and T21 carry the fix: `transfer.routes.test.ts` checks the route options
  (guard, `validateSearch`, the loader that prefetches into the `QueryClient`, the component); the
  screen rendering stays in the `test:ui` component tests.

| Round | Reviewed commit | Verdict | High | Medium | Low | Later changes |
|---|---|---|---|---|---|---|
| r1 | `452f90743` | REVISE | 3 | 5 | 1 | fixed in `6e2f6741b` |
| r2 | `6e2f6741b` | REVISE | 1 | 1 | 0 | fixed in `68eafd20b` |
| r3 | `68eafd20b` | APPROVED | 0 | 0 | 1 | review record and ledger row only |

## Reply

Verdict: APPROVED
Summary: Both accepted findings from round 2 (F1 and F2) are fixed cleanly: T18 now creates all six transfer route files with their real guards, `validateSearch`, and loaders and generates `routeTree.gen.ts` once (N11), T20 and T21 swap the shell components without breaking `typecheck:heap`, and `Execution mode` is back to `PENDING` until the start bundle approval commit. One low-severity wording note remains in the T20/T21 verification text, which does not block execution.

Findings:
- id: F1
  severity: low
  rule: FD05, FQ01
  path: /tmp/warehouse-transfer/plan-r3/plan.md:65-66
  evidence: T20 and T21 `Verification` ask `test:logic src/test/warehouse/transfer` (`transfer.routes.test.ts`, a `.ts` logic test under `apps/web/vitest.logic.config.ts:7-10`) to assert that "each of the four routes renders its screen with its loader data" (T20) and "the detail route renders the detail with its loader data" (T21). Per `/tmp/warehouse-transfer/plan-r3/ui.md:69,109,250`, `/warehouse/transfer/new` has no transfer loader data (only optional `?source` search state and `warehouse-options?entity_type` after `entity_type` selection), and per `.agents/skills/frontend-route/SKILL.md:84-98`, detail/edit routes prefetch into `context.queryClient` and pass route params to the feature component rather than returning `loaderData`.
  fix: When executing T20/T21, verify `Route.options.component` (or `Route.options.loader` prefetching into `QueryClient` for the `$slug` routes and `validateSearch` for `new.tsx`) in `transfer.routes.test.ts`, and keep JSX screen rendering assertions in the `test:ui` component tests.

Coverage:
- Read in order: `/tmp/warehouse-transfer/plan-r3/review-r2.md` (1–42), `/tmp/warehouse-transfer/plan-r3/delta.diff` (1–44), `/tmp/warehouse-transfer/plan-r3/plan.md` (1–195), and `/tmp/warehouse-transfer/plan-r3/ui.md` (1–250).
- Source and skill checks for the delta (T18/T20/T21 routes, route tree, and Vitest logic/UI split): `apps/web/vitest.logic.config.ts`, `apps/web/vitest.ui.config.ts`, `apps/web/vitest.config.ts`, `apps/web/package.json`, `apps/web/src/test/setup.ts`, `apps/web/src/app/(application)/warehouse/index.tsx`, `apps/web/src/app/(application)/warehouse/$slug/index.tsx`, `apps/web/src/app/(application)/purchase/po/$slug/index.tsx`, `apps/web/src/app/(application)/purchase/po/$slug/edit.tsx`, `apps/web/src/test/warehouse/components/detail.test.tsx` (1–50), `.agents/skills/frontend-route/SKILL.md` (1–150), `.agents/skills/frontend-route/templates/form-routes.md` (1–138), `.agents/skills/frontend-testing/SKILL.md` (1–150), `.agents/skills/frontend-auth/references/tests.md` (1–135).
- Verified all 4 delta hunks: T18/T20/T21 `Files` and `Verification` (all 6 routes from `ui.md:38-46` created in T18, `routeTree.gen.ts` dropped from T20/T21, Ownership match at `plan.md:149`), N11 (`plan.md:132-136`), `Execution mode: PENDING` (`plan.md:162`), and the r2 Ledger row (`plan.md:195`).

Limitations:
- Round 3 scope reviewed the delta `6e2f6741b..68eafd20b` and its route/testing context only; unchanged sections outside the delta were not re-audited.
- No shell commands were executed (NO-SHELL RULE).

