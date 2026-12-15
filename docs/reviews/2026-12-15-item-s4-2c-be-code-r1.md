# Review — item S4-2c be track (release to GOOD, RM disposal at Gudang QC, opname at Gudang QC), CODE rounds 1–2

- Reviewer: codex gpt-6-luna high (Orca, detached review worktree). Range: `6ce081702..6802e441d` (branch `feature/item-s4-2-qc-c-be`, with the be2 branch merged at `25be57b50`).
- Round 1 (`ae8a7470b`, 3 slices): b2 ledger and disposal APPROVED; b1 release REVISE; b3 opname, migration, reset REVISE (reply read through `worker-read`).

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| BC1-b1 | – | `reverseRelease` checks state and version before the idempotent replay | Rejected: `storedReplay` (`issue.service.ts:808-809`) and `findQcReplay` after the lock (`:816-817`) run before the state (`:821`) and version (`:822`) checks; the hash binds the expected version. The reviewer withdrew it |
| BC1-b3-F1 | medium | The count freeze test at Q used an incoming that refuses a count anyway | Accepted. Fixed in `6802e441d` (count and decision on countable incomings, 409 with an unchanged snapshot, then the control succeeds after the opname is cancelled) |

- Round 2: b1 APPROVED (withdrawn), b3 APPROVED (`6802e441d`).
- Lesson: no lesson.

Closed: APPROVED (all slices) at `6802e441d`.
