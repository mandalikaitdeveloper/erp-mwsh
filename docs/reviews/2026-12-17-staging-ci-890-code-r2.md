# CODE review r2: staging-ci-890

Reviewer: codex:gpt-6-luna, effort medium (`codex exec -s read-only`), chosen by the user (2026-12-17)
Builder: claude:sonnet · Base: staging (1a2ac5166) · Diff without `docs/plans`
Reviewed commit: 065307e24 · Verdict: APPROVED (round 2)

## Round 1 (commit 0956710ce, three slices of at most 140 lines, L513)

| Slice | Files | Reply | Disposition |
|---|---|---|---|
| s1a | notifications, shipment-arrival migration tests, fixture comment | first run BLOCKED (unread), rerun REVISE | F1 medium accepted: scope the `pg_constraint` query with `conrelid` (fixed in 065307e24) |
| s1b | rm-planning-item-key, forecast-item-key migration tests | first run BLOCKED (diff scope), rerun REVISE | F1 medium accepted: first forecast delete test lacked `confdeltype = 'r'` (fixed in 065307e24) |
| s2 | item-planning fixture, import.forecast, setup.reset, L573 | REVISE | F1 medium rejected: base code also reused the first warehouse for every item type (base file lines 275-282), behavior unchanged. F2 low rejected: the new case covers a stale unit id (`items_unit_id_fkey`), not a RESTRICT rule |

## Round 2 (delta 0956710ce..065307e24)

Verdict: APPROVED. Findings: none. The reviewer confirmed both fixes and both rejections.

## Gates after the fixes

`test:migration` for the two changed files: 40 pass, 0 fail. The earlier full run (13383 pass) used the same code except these two test edits.

## Candidate lessons

- A codex slice prompt that says "read every file in full" and "grep callers" without a path list can end BLOCKED. Name the diff path, the plan path, and say "do not answer BLOCKED for other slices" (round 1b worked). No new lesson: `review-lessons.md` already covers it.
