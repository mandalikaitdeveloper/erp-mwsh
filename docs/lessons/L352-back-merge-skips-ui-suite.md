# L352 — A back-merge combines tests that no branch ran together

Date: 2026-11-29 · Area: process · Source: verify · Status: active
Keywords: back-merge, staging, main, CI, billing, test:ui, vi.mock, QueryClient, sidebar

## Symptom

The #537 final verify ran `bun run --cwd apps/web test:ui`. Four tests in `apps/web/src/test/item/ui/sidebar.item-menu.test.tsx`
failed with `No QueryClient set, use QueryClientProvider to set one`. The same run failed on `origin/staging` `f77ac85ba`.

## Cause

Warehouse ux-flow slice 2 added `useMyTasksCount` to `SidebarNav` on a branch from `main` (PR #549). `main` did not hold
the item sidebar test of item slice S1b, which lives on `staging`. The back-merge PR #551 joined both. CI was blocked by
billing, so no run combined the new hook with the old test file. That file mocks the other sidebar hooks, not this one.

## Rule

While CI cannot run, run both web suites and the API suite on a back-merge head before merging it.

## Guard

`.agents/skills/branch-finish/SKILL.md` → §2 now says: while CI cannot run, a back-merge head runs `test:logic`, `test:ui`,
and the API suite before its merge. The fix commit on #537 adds the missing `vi.mock` (L074 pattern).

## Evidence

Plan `docs/plans/2026-11-29-zpaginated-list.md`, ledger row T10b; `/tmp/milestone-46/verify-537.log` (EXIT 1 :: test:ui);
the probe on a detached `origin/staging` worktree gave the same 4 failures.
