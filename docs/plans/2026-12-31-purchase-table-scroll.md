# Plan: Purchase table scrolling

Date: 2026-12-31 · Branch: `feature/purchase-table-scroll` · Tier: Fast · Job: feature
Modules: [Purchase](../modules/purchase/README.md)

## Brief

- Goal: Let users scroll rows without moving the pointer to a pinned column.
- Expected result: Scroll vertically by default. Use Shift and the wheel or a horizontal trackpad gesture to scroll columns.
- Non-goals: Keep the layout, pinning, data, API, and Forecast RM interaction unchanged.

## Design

The center wheel handler in `apps/web/src/components/ui/table/use-center-scroll.ts` converts vertical movement to horizontal movement.
Allow [Purchase tables](../modules/purchase/ui.md) to keep native vertical scrolling across pinned and center cells, including headers.
Apply this behavior to PO lists, items, approvals, deletion logs, tracking, deliveries, and payments.
Reuse the existing horizontal handler for Shift, trackpads, and the bottom rail. Preserve mouse drag, touch, and browser zoom.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI | `apps/web/src/components/ui/table/`, `apps/web/src/features/purchase/`, table tests | frontend-dev-flow, frontend-ui, frontend-testing | Fail the wheel regression first. Test both axes, pins, headers, rail, zoom, and unchanged defaults. Verify with Chromium. | – |
| T2 | fe | FE | Verification | Web checks and security evidence | frontend-security-review, frontend-verify | Run the frontend gate, UI tests and security scan. Hand off the local branch. | T1 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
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
