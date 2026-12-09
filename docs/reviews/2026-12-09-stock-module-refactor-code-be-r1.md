# CODE review r1 — be track (stock module refactor)

Stage: CODE · Round: 1 · Reviewed commit: `e0188cfd4` · Range: `8592d633d..e0188cfd4` (branch `bugfix/sop-gate-gaps-be`, with `be2` and `be3` merged)
Reviewer: codex:gpt-6-luna, effort medium · Transport: `cli` row (`codex exec -s read-only`), detached review worktree, seven parallel slices; no file changed
Builder: claude:sonnet-5.5 · Specs: `/tmp/sop-audit/specs/rev-be-B{1..7}.txt`; diffs `/tmp/sop-audit/be-rev/*.diff` with import-only hunks removed

Mechanical part checked by the orchestrator: T13 test edits (939 diff lines) map through `item-stock` → `stock` except 31 added lines (new tests and moved imports), listed for the reviewer in `B1t-odd.txt`.

| Slice | Scope | Verdict | Findings |
|---|---|---|---|
| B1 | T13 | APPROVED | – |
| B2 | contract fixes 00e98220f, T14 | REVISE | BEB2-F1 |
| B3 | T15 | REVISE | BEB3-F1 |
| B4 | T16–T18 lane L | APPROVED | – |
| B5 | T19 | APPROVED | – |
| B6 | T20, DRY fix, T21 | REVISE | BEB6-F1, BEB6-F2 (low) |
| B7 | T22, T23 tests and evidence | REVISE | BEB7-F1, BEB7-F2 |

## Findings and dispositions

- **BEB2-F1 (medium, A04)** `item/item-forecast.service.ts:2,40` imports `Context` from `hono`. **Accepted** → fix dispatch; the violation came with the file from `item/shared/item-forecast.shared.ts` (it was not a `.service.ts` there). The fix also checks why the layer gate missed it.
- **BEB3-F1 (medium, A01)** the slice did not show every T15 file. **Rejected**: `git log -M a8b5b6870 -1 --name-status` moves all seven files of `inventory/shared/` at the contract SHA (R086–R100: pair-rm, prodev-member, pair-invariant, rm-trash, write-body-limit, rm-write, supplier-resolve); `fg-group` did not exist; `find apps/api/src/modules -type d -name shared` is empty; `SHARED_BASELINE` is empty and the N1 gate passes. The import-only filter hid the pure renames.
- **BEB6-F1, BEB6-F2 (low, D05)** the FG and RM stock sort maps typed from the list DTO are reused by `summary`. **Accepted** → separate maps.
- **BEB7-F1 (medium, T23)** the be security evidence keeps the old AB1 text and counts seven AB2 cases (five exist). **Accepted** → fix dispatch.
- **BEB7-F2 (medium, T23)** no `self-review BE` ledger row. **Accepted**; the orchestrator writes the ledger, so it adds the row from the T23 report.

Candidate lessons: BEB2-F1 — a file that becomes `*.service.ts` by rename takes on the service rules (A04) that its old suffix did not have. Recorded with the fix result.
