# Plan for the Item Stock template boundary tests

Date 2026-12-02 · Branch `chore/back-merge-stock-opname-csv` · Tier Bug · Job CI fix
Module: Warehouse Item Stock

## Brief

Make the 10,000 and 10,001 live FG template tests independent of other fixtures in the serial suite.

## Design

CI PR #686 returned `IMPORT_TEMPLATE_TOO_LARGE` in both 10,000-row tests.
The fixture adds a seed item plus the requested extra rows. Both suites assume zero live FG items exist before seeding.
The production query counts all non-deleted FG items. The limit is 10,000 and the next item must trigger 400.
The two test files pass alone. A scratch test reproduces the same failure with one pre-existing FG item.
Seed only the difference between the desired total and the current live FG count. Include the seed item in that difference.
Keep both boundary assertions. No application behavior changes.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `import.fixture.ts`, `import.template.test.ts`, `import.routes.test.ts`, `docs/lessons/L412`, `docs/lessons/README.md` | `backend-testing`, `bug-fix` | Preserve the extra-row helper contract, prove 10,000 and 10,001 with pre-existing live FG, and run the full import test directory. | – |

## Execution Context

- Plan approved: user, 2026-12-02
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6-luna
- Code reviewer: claude:sonnet, effort low
- Review cap: 5
- Finish: update existing staging PR #686
- Team mode: team
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=Mikael Aditya N

## Preflight and baseline

- Worktree: `/tmp/stock-opname-csv/back-merge`; branch: `chore/back-merge-stock-opname-csv`; base HEAD: `b720f1542ea2f08bbf10e61b41d19b2745011561`.
- `.env.test` targets `flamboyan_backmerge_686_test`; Redis targets `127.0.0.1:6391`, DB 1. The database connection reports the expected name and zero other active connections; Redis responds `PONG`.
- `apps/api/.env` is absent in this worktree. No development database was used; the explicitly authorized test target passed the `_test` name guard.
- Baseline: `bun run --cwd apps/api test src/test/warehouse/item-stock/import/import.template.test.ts src/test/warehouse/item-stock/import/import.routes.test.ts` — exit 0, 74 pass, 0 fail.
- RED: the same scoped command with a live FG fixture under a prefix outside the suite cleanup scope exited 1, with 70 pass and 4 fail. Both 10,000-row template tests returned `IMPORT_TEMPLATE_TOO_LARGE`, and the 10,001-row fixtures exceeded their requested totals.
- GREEN: the same scoped command exited 0, with 74 pass, 0 fail, and 161 expectations. Both tests now include an unrelated live FG row outside their cleanup prefix and assert exact totals.
- API typecheck: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` — exit 0.
- Fixture cleanup: read-only count in `flamboyan_backmerge_686_test` found zero rows under `ist-%`, `outside-ist-%`, `irt-%`, and `outside-irt-%`.
- `git diff --check` — exit 0. No application source changed. CI was not rerun as requested; coordinator owns review and push.

## Follow-up after CI run 46900521757

- CI passed both AC87 boundary tests but failed eight worker tests because callers relied on `seedBulkFgItems` creating one template row plus `count` extra rows.
- RED: `bun run --cwd apps/api test src/test/warehouse/item-stock/import` — exit 1, 233 pass, 8 fail, 241 tests. Failures: chunk 2, retry 4, final-status 2; both AC87 cases passed.
- Fix: restore `seedBulkFgItems` extra-row behavior. Add `seedBulkFgItemsToLiveTotal` as a wrapper and use it only in the four AC87 boundary tests.
- GREEN: the same full-directory command — exit 0, 241 pass, 0 fail, 752 expectations, 16 files. Template 5 pass; routes 69 pass; chunk 6 pass; retry 4 pass; final-status 4 pass.
- API typecheck: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` — exit 0.
- Lesson L412 records caller inspection before shared helper contract changes. Keep the guard in the lesson for this patch.
- `lessons.ts check` passed with 18 active lessons; fold due is recorded for a separate docs branch.
- No application source changed. CI was not rerun; CODE review and CI are pending with the coordinator.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Discovery | T1 | Codex | b720f1542 | Item Stock template and routes test | 0 | 74 pass in isolation. |
| Discovery | T1 | Codex | b720f1542 | Scratch test with a pre-existing live FG | 1 | 10,001 live rows. The 10,000-row test returns `IMPORT_TEMPLATE_TOO_LARGE`. |
| Preflight | T1 | Codex | b720f1542 | Scoped template and route suites | 0 | `flamboyan_backmerge_686_test`, Redis 6391/DB1; 74 pass, 0 fail. |
| Execute | T1 | Codex | b720f1542 → aacea2061 | Scoped template and route suites | 0 | 74 pass, 0 fail, 161 expectations; includes unrelated FG outside fixture cleanup prefixes. |
| Review | CODE r1 | Claude Sonnet Low | aacea2061 | Read-only diff review | 0 | [Approved](../reviews/2026-12-02-staging-item-stock-template-ci-code-r1.md). |
| RED follow-up | T1 | Codex | 1e78b53aa | Full Item Stock import directory | 1 | 233 pass, 8 fail, 241 tests; failures were chunk 2, retry 4, final-status 2. AC87 passed. |
| Execute follow-up | T1 | Codex | 1e78b53aa → 232abc9ea | Full Item Stock import directory | 0 | 241 pass, 0 fail, 752 expectations; template 5, routes 69, chunk 6, retry 4, final-status 4 passed. |
| Verify follow-up | T1 | Codex | 232abc9ea | API typecheck | 0 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`. |
| Lesson | T1 | Codex | 232abc9ea | L412 | 0 | Checked every `seedBulkFgItems` caller and preserved its extra-row behavior. |
| Review | CODE r2 | Claude Sonnet Low | e14bbcfd5 | Read-only delta review | 0 | [Approved](../reviews/2026-12-02-staging-item-stock-template-ci-code-r2.md). Rechecked all 241 tests and zero leftover AC87 fixture rows. |
| QA | Staging merge | Codex and Claude Sonnet Low | 46bdf556b | Scoped Item Stock and Stock Opname suites, read-only merge review | 0 | 842 pass and zero fail. Reuse the staging helper name `fillLiveFgItems`. The merge review approved the resolution. |
