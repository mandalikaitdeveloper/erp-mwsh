# Plan: Purchase and Forecast RM table scrolling

Date: 2026-12-31 · Branch: `feature/purchase-table-scroll` · Tier: Fast · Job: feature
Modules: [Purchase](../modules/purchase/README.md), [Forecast RM](../modules/forecast/recommendation-responsive/README.md)

## Brief

- Goal: Let users scroll rows without moving the pointer to a pinned column.
- Expected result: Scroll vertically by default. Use Shift and the wheel or a horizontal trackpad gesture to scroll columns.
- Non-goals: Keep the layout, pinning, data, and API unchanged.

## Design

The center wheel handler in `apps/web/src/components/ui/table/use-center-scroll.ts` converts vertical movement to horizontal movement.
Let all pinned grids keep native vertical scrolling across pinned and center cells, including headers.
Apply this behavior to PO lists, items, approvals, deletion logs, tracking, deliveries, payments, and Forecast RM.
Reuse the existing horizontal handler for Shift, trackpads, and the bottom rail. Preserve mouse drag, touch, and browser zoom.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI | `apps/web/src/components/ui/table/`, table tests, Forecast RM flow | frontend-dev-flow, frontend-ui, frontend-testing | Fail the wheel regression first. Test both axes, pins, headers, rail, zoom, and Forecast RM. Verify with Chromium. | – |
| T2 | fe | FE | Verification | Web checks and security evidence | frontend-security-review, frontend-verify | Run the frontend gate, UI tests and security scan. Hand off the local branch. | T1 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5). The user then requested the same behavior for Forecast RM.
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6
- Code reviewer: none
- Review cap: 0
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| implementation | T1 | codex:gpt-6 | ed7306cd54 → 400bfed9f7 | bun run --cwd apps/web test:ui po-item-view-table.test.tsx src/test/forecast/rm/components/index.test.tsx data-table-grid.test.tsx data-table-persistence.test.tsx --maxWorkers=2 | 0 | Four checks failed before the fix. All 126 targeted tests passed after it. |
| self-review FE | T1 | codex:gpt-6 | 400bfed9f7 | Local Chromium at 1440 × 760 with sample rows | 0 | Reproduced the center and header issue before the change. Verified both axes on PO items, FFO, FP Import, FP Local, and Tester. Checked page scrolling at both ends on PO and FFO. Checked PO drag and keyboard controls. |
| security | T2 | codex:gpt-6 | 400bfed9f7 → 1e8c0a5160 | bun run check:security | 0 | [Security review](../reviews/2026-12-31-purchase-table-scroll-fe-security.md). security-quality: PASS (6 changed files, 1 security scope(s)) |
| verify | T2 | codex:gpt-6 | 400bfed9f7 | NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate | 0 | Conventions passed with three unrelated warnings. Typecheck and 13 architecture tests passed. Logic tests passed 8,265 with six existing skips. |
| verify | T2 | codex:gpt-6 | 400bfed9f7 | bun run --cwd apps/web test:ui --maxWorkers=3 | 0 | All 8,038 tests across 533 files passed. No routes, dependencies or configuration changed. |
| self-review FE | T2 | codex:gpt-6 | 1e8c0a5160 | verify-greps --include-ui, strict parity, workflow, positions, plan and golden checks | 0 | No new UI violations. Only the shared scroll hook changed in production code. Ready for local hand-off. |
