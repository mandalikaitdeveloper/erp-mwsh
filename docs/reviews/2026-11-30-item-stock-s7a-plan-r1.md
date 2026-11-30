# PLAN review r1 — item stock S7a

- Reviewed commit: aceab95f9
- Reviewer: codex:gpt-6-luna, effort high, Orca worker, detached review worktree, `git status` clean before and after each slice
- Author: claude:sonnet (Orca worker), position ARC (Mikael)
- Slices: A = T1-T17, ownership, merge points, Execution Context, ledger vs api/data/flow; B = T18-T33, coverage map, open items vs ui.md and README
- Round verdict: REVISE (A APPROVED, B REVISE one medium, ACCEPTED)

## Slice A — APPROVED

Summary: [Certain] No findings. Tasks, ownership, the BE/FE contract, verification, lock and idempotency, query batching, and the stated deviations agree with the checked sources.

## Slice B — REVISE

- id: B-F1
  severity: medium
  rule: L217 (and L268: each clause of a multi-clause AC has its own test case)
  path: docs/plans/2026-11-30-item-stock-s7a.md:68
  evidence: T19's AC63 UI case verifies only `location_slug` on apply and reset; README AC63 (line 368) also requires that Kondisi REJECT applied alone shows only ABC-10, and ui.md lines 136-138 list Kondisi as an AC63 filter element.
  fix: Add a UI test case that applies Kondisi REJECT alone and asserts the URL/query and the visible ABC-10 row.
  Disposition: ACCEPTED. Checked README.md:368 (three clauses: Lokasi, Kondisi alone, Reset) and the T19 Verification (Lokasi and reset only). Fix: add the Kondisi-alone clause as its own case in T19 (and the matching route test case in the be task that covers AC63, if it lacks it).
