# QC full inspection: CODE review of the contract track, round 1

- Reviewed commit: 0e9b5c5c1 (`git diff 12454eb99..0e9b5c5c1 -- apps packages`, tasks T6 and T7)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (1 high, 6 medium, 3 low)

The migration was applied only on local databases of this job, so the fixes edit it in place. No forward migration is needed.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | Two direct transactions can store two results of one order: the I5 guards read the history without a lock | Accepted. Both guards lock the lot, then read the history in a statement of their own, and refuse another isolation than read committed. Probe: the second result waits, then is refused, for both kinds |
| F2 | medium | One statement can insert an order before its owner, and the owner is then no HOLD | Accepted. A missing owner is refused at once |
| F3 | medium | A line of 0 boxes can join a committed full count | Rejected as a guard. The line changes no quantity, no opened box count, and no stock, and no product path adds a line after the count. Only the wording of a derived note can differ. The clause of data.md I3 and N16 now names lines with boxes |
| F4 | medium | `checked_qty` accepts NaN | Accepted. The CHECK refuses NaN |
| F5 | medium | An update at repeatable read does not see a committed order | Accepted. The I7 guards refuse another isolation. No product code updates a check |
| F6 | medium | A NUL in `lot_slug` of the move reaches the database | Accepted. `refuseNulCharacter`, with a test that failed first |
| F7 | medium | `openedBoxes` has a boolean that switches its behavior (G09) | Accepted. The parameter is gone; `findCountBoxIssues` takes all boxes for a full count |
| F8 | low | A full count of 20 lines runs the deferred check 21 times | Rejected. A count has at most 20 lines, and each check reads one indexed count. One check per line keeps the guard simple |
| F9 | low | The test of an old answer does not hold the rows of AC21, and no assertion reads `created_at` | Accepted. New case with the rows of AC21; each missing field of an order is refused |
| F10 | low | `[:space:]` depends on the collation, so a nonbreaking space can pass as a reason | Accepted. Both CHECKs use the character set of `qc_lots_supplier_batch_check` |

Also taken from the coverage text: the two CHECKs of `qc_decisions` are one statement, so the table is scanned once.
