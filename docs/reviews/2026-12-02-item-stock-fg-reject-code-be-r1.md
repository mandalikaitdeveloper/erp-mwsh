# CODE review r1 — item stock FG reject, track be (S7b)

- Stage: CODE (Full tier), track be, round 1.
- Reviewed commit: `1e2d59331` (branch `feature/item-stock-fg-reject-be`, base `fab9ca600`).
- Builder: Claude Code (claude:haiku, position BE).
- Reviewer: Codex CLI (codex:gpt-6-luna, effort high), seven parallel slices of at most five files in the detached review worktree. The reviewers wrote no file.
- Diff: `git diff fab9ca600..1e2d59331` (4471 lines).

| Slice | Files | Dispatch | Verdict |
|---|---|---|---|
| B1 | `item-stock-ledger.ts` and its test, `reject-write.shared.ts`, `reject.schema.ts`, `item-stock.route.ts` | `ctx_cf6d520da630` | APPROVED, 0 findings |
| B2 | create in `reject.service.ts`; create, date, number, idempotency tests | `ctx_660423e1598f` | APPROVED, 0 findings |
| B3 | reverse in `reject.service.ts`; reverse, reverse idempotency, reverse race, replay race tests | `ctx_743be3837cd0` | APPROVED, 0 findings |
| B4 | `reject-read.shared.ts`, list and detail; list, detail, read-tx, search-escape tests; `lib/sql-like.ts` | `ctx_bd8b00540525` | APPROVED, 0 findings |
| B5 | `reject-attachment.shared.ts`, upload and download; attachment upload, download, race tests | `ctx_ed567c86f6dc` | APPROVED, 0 findings |
| B6 | `reject.route.ts`, `reject.controller.ts`; route, upload route, log-text tests | `ctx_5ab42f5e698d` | APPROVED, 0 findings |
| B7 | race and end-to-end tests, `reject.fixture.ts`, the BE security evidence | `ctx_03604aca9980` | APPROVED, 0 findings |

## Result

APPROVED: 0 high, 0 medium, 0 low from the reviewer.

## Orchestrator note

| ID | Severity | Path | Finding | Disposition |
|---|---|---|---|---|
| O-B1 | low | `apps/api/src/modules/application/warehouse/item-stock/reject/reject.route.ts:26-27` | The route comment cites "L-route order", which is not a lesson ID | accepted: fixed on the integration branch before the whole-branch CODE review, which covers it |
