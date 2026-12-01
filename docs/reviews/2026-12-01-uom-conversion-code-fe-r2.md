# CODE review r2 — unit conversion, track fe

Reviewed SHA: b70950c9d (delta 66e383e53..b70950c9d, 21 files, 4 slices) · Reviewer: claude:sonnet, effort medium (Orca workers ctx_aeeca96198a9, ctx_20ee185eba0c, ctx_571d00439606, ctx_5f61f89557b3, detached review worktree) · Builder: codex:gpt-6.1-terra · Date: 2026-12-01
Previous round: [r1](2026-12-01-uom-conversion-code-fe-r1.md)

| Slice | Closes | Verdict | New findings |
|---|---|---|---|
| 1 page, route, list | S2-F1..F4 | APPROVED | L1-1 `openConversion` not memoized (columns rebuilt); L1-2 leftover `void` and class-name check in list tests; L1-3 test title vs content, no Ubah-with-permission test |
| 2 sheet, check, level rows, form schema | S3-F1..F4 | APPROVED | L2-1 union form schema hides root-level issues (pick the schema by mode); L2-2 a child equal to the new base unit stays until the refine message |
| 3 sheet and hook tests | S3-F5, S4-F3 sheet, S1-F1 | APPROVED | L3-1 test name "shows loading and retries" tests retry only; L3-2 double blank lines |
| 4 item field and item tests | S4-F1..F3, S5-F2, S5-F3, S6-F1, S6-F2 | APPROVED | L4-1 `setValue` inside the value parser (reviewer: acceptable); L4-2 double blank lines |

Result: every round 1 finding is closed; 0 high, 0 medium open. The loop closes at r2 (APPROVED).

Low findings: the user rule is to fix lows on the same branch before ready. L1-1, L1-2, L1-3, L2-1, L2-2, L3-1, L3-2, L4-2 are accepted and fixed in one batch (fix-C), with one delta round on that commit (a later edit to the target needs a review round). L4-1 is accepted as is: the reviewer marks it acceptable, a test pins the behavior (clear when the base is unknown), and moving it is a refactor without a defect.
