# Review — item S4-2c fe track (release to GOOD, RM disposal at Gudang QC, opname at Gudang QC), CODE rounds 1–2

- Reviewer: codex gpt-6-luna high (Orca, detached review worktree). Range: `6ce081702..dff959ffe` (branch `feature/item-s4-2-qc-c-fe`).
- Round 1 (`86f0cf2d7`, 3 slices): f1 release APPROVED; f2 disposal REVISE; f3 opname, tab, menu REVISE.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| FC1-f2-F1 | high (reviewer) | `DisposalFormValues` and `toDisposalRequest` are FG-derived, so the RM form contract is incomplete | Rejected: the RM form validates with `RmDisposalFormSchema` (`disposal-form.schema.ts:26-28`, 2 decimals); form values and wire bodies have one shape for both types; the server checks the type rule; `disposal-rm-screens.test.tsx:66` asserts the rendered decimals. The reviewer withdrew it in round 2 |
| FC1-f3-F1 | should-fix | `use.opname-warehouses.ts:14` hides a failed QC lookup, so Gudang QC silently drops from the opname picker | Accepted. Fixed in `dff959ffe` (isError and refetch; Alert with "Coba lagi"; Simpan blocked; 4 tests, RED first) |

- Round 2: f2 APPROVED (withdrawn), f3 APPROVED (`dff959ffe`).
- Lesson: no lesson.

Closed: APPROVED (all slices) at `dff959ffe`.
