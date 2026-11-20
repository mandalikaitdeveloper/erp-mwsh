# Plan: outlet stock code NUL

Date: 2026-11-20 · Branch: `bugfix/outlet-stock-code-nul` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: integration API (outlet stock, stock documents, client outlets)

## Brief

- Goal: `GET /api/integration/v1/outlets/{code}/stock` answers 500 for a code with a NUL character.
- Expected result: a code with a control character gets 422 `VALIDATION_ERROR`; valid codes behave as today.
- Non-goals: removing the trim of the outlet code (a contract change for POS clients, H06); the global sanitizer.

## Design

Symptom (reproduced 2026-11-20 on `origin/main` `e3e1b3b3e`, scratch worktree): `/outlets/ITSTK%00X/stock`
→ 500 `Unhandled Exception`; tab, newline, DEL → 404. Expected 422 `VALIDATION_ERROR`: source
`docs/integration/README.md:58` (invalid param → 422). Root cause: `integrationOutletCode`
(`packages/shared/src/integration/catalog/catalog.schema.ts:48`) trims and checks only the length; the
sanitizer rejects NUL in query params only (`apps/api/src/middleware/sanitizer.ts:10`), so a path NUL
reaches Prisma and Postgres rejects it unmapped. Fix at the cause: the helper rejects control
characters `\u0000`–`\u001f` and `\u007f` after the trim, so the stock path, `location.code`, and
`stock_outlet_codes` share it. No valid input changes: outlet codes match `\S+`
(`packages/shared/src/outlet/outlet.schema.ts:14`). Same rule as the outlet detail fix `1d0490729` and L183.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | shared contract, endpoint | `packages/shared/src/integration/catalog/catalog.schema.ts` and its test, `packages/shared/src/integration/stock-document/stock-document.schema.test.ts` (sibling `location.code`), `apps/api/src/test/integration/outlet-stock.routes.test.ts`, `apps/api/src/lib/integration-openapi.ts` (param `pattern`), `apps/api/src/test/integration/openapi.test.ts`, `docs/integration/openapi.v1.json` | `backend-endpoint`, `backend-testing` | `bun run --cwd apps/api test src/test/integration/outlet-stock.routes.test.ts` (NUL 500 and tab/newline/DEL 404 fail first); `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test src/test/integration`; `bun run --cwd apps/api integration:openapi` | – |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline, handed to an Orca agent when the Main executor is not this session (DRP L181)
- Main executor: claude:sonnet as an Orca agent (user, 2026-11-20)
- Code reviewer: codex:gpt-6-luna, effort high
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=n/a
- Test slot: `flamboyan_osn_test` (REDIS_DB 9); development `flamboyan_osn` (REDIS_DB 8)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | – | claude:opus-5-5 | `e3e1b3b3e` | `bun run --cwd apps/api test src/test/integration/outlet-stock.routes.test.ts` (scratch worktree) | 1 | NUL → 500 `Unhandled Exception`; tab, newline, DEL → 404; 18 pass, 4 fail |

## Record

Bug report: PENDING (`bug-fix` §8)

QA report: n/a — validation of one param; no screen or form change

Lessons: PENDING
