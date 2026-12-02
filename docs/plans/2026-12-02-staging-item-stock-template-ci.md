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
| T1 | be | BE | tests | `import.fixture.ts`, `import.template.test.ts`, `import.routes.test.ts` | `backend-testing`, `bug-fix` | Prove 10,000 and 10,001 with a pre-existing live FG fixture. Run the relevant template and route suites, then check PR #686 CI. | – |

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

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Discovery | T1 | Codex | b720f1542 | Item Stock template and routes test | 0 | 74 pass in isolation. |
| Discovery | T1 | Codex | b720f1542 | Scratch test with a pre-existing live FG | 1 | 10,001 live rows. The 10,000-row test returns `IMPORT_TEMPLATE_TOO_LARGE`. |
| Preflight | T1 | Codex | b720f1542 | Scoped template and route suites | 0 | `flamboyan_backmerge_686_test`, Redis 6391/DB1; 74 pass, 0 fail. |
| Execute | T1 | Codex | b720f1542 → aacea2061 | Scoped template and route suites | 0 | 74 pass, 0 fail, 161 expectations; includes unrelated FG outside fixture cleanup prefixes. |
| Review | CODE r1 | Claude Sonnet Low | aacea2061 | Read-only diff review | 0 | [Approved](../reviews/2026-12-02-staging-item-stock-template-ci-code-r1.md). |
