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
| launch | T1 | claude:sonnet (Orca agent) | `c40c34bc7` | `orca orchestration worker-start`, dispatch `ctx_e167e93e17ab` | worker_done | DRP Orca run `run_7fad759002c5` |
| task | T1 | claude:sonnet | `c40c34bc7` → `ba797b29f` | outlet-stock routes; shared gate; API integration suite; `integration:openapi`; API typecheck | 0 | RED 18 pass 4 fail → GREEN 22 pass; shared 1561 pass; integration 331 pass |
| security | T1 | claude:sonnet | `ba797b29f` → `b01ee270b` | `backend-security-review`; `check:security` | 0 | [evidence](../reviews/2026-11-20-outlet-stock-code-nul-be-security.md), no high or medium; PASS 9 files |
| verify | T1 recheck | claude:opus-5-5 | `b01ee270b` | `bun run --cwd apps/api build`, web `typecheck`, outlet-stock routes | 0 | web typecheck 0 errors after the API build (the worker's 32 errors were the missing `dist/rpc.d.ts`, L024); routes 22 pass |
| review-CODE | r1 | codex:gpt-6-luna (high) | `26eaa3ce4` | `codex exec -s read-only` in an Orca terminal | APPROVED, 0 open (1 low) | [r1](../reviews/2026-11-20-outlet-stock-code-nul-code-branch-r1.md) |
| verify | branch-finish §2 | claude:opus-5-5 | `26eaa3ce4` (code final) | `backend-verify` 11 steps; `check-commit-msg`; `check-protected-branch` | 0 | API 6394 pass; shared 1561 pass; `security-quality: PASS (10 changed files, 1 security scope(s))`; later commits are review records and ledger rows only |

## Record

Bug: `GET /api/integration/v1/outlets/{code}/stock` answered 500 `Unhandled Exception` for a code with a NUL character; tab, newline, and DEL answered 404.
Root cause: `integrationOutletCode` trimmed and checked only the length, and the sanitizer checks NUL in query params only, so a path NUL reached Prisma and Postgres rejected it unmapped — evidence: `packages/shared/src/integration/catalog/catalog.schema.ts:48` (before), `apps/api/src/middleware/sanitizer.ts:10`, the repro run (ledger row `repro`).
Fix: the helper rejects U+0000–U+001F and U+007F after the trim, for the stock path, `location.code`, and `stock_outlet_codes`; the OpenAPI param documents the rule (`ba797b29f`).
Test: `GET /outlets/{code}/stock — code param validation (follow-up Q3, L183)` (4 cases) — failed before (NUL 500, others 404), passes after; schema tests in `catalog.schema.test.ts` and the sibling in `stock-document.schema.test.ts`.
Verification: outlet-stock routes 22 pass; shared gate 1561 pass; API integration suite 331 pass; `integration:openapi` unchanged after regeneration; API typecheck ✅; web typecheck ✅ after the API build; `security-quality: PASS (9 changed files, 1 security scope(s))`. The full gate follows in `branch-finish` §2.
Security: none high or medium — checked by `backend-security-review` (`docs/reviews/2026-11-20-outlet-stock-code-nul-be-security.md`).
Review: `docs/reviews/2026-11-20-outlet-stock-code-nul-code-branch-r1.md` — APPROVED round 1 (codex:gpt-6-luna high); F1 low accepted risk (OpenAPI pattern vs the trim)
Related risks: the trim of the outlet code stays (H06); an edge tab or newline is still trimmed away, and the OpenAPI pattern describes the trimmed value (review F1, accepted).

QA report: n/a — validation of one param; no screen or form change

Lessons: none — the follow-up of L183 (Q3 of DRP `docs/qa/2026-11-19-erp-outlet.md`); the worker's web typecheck errors before the API build repeat L024 (no new lesson)
