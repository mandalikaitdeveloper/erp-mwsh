# Plan: Stock opname start test with a fixed date

Date: 2026-12-31 · Branch: `bugfix/stock-opname-start-fixed-date` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [stock-opname](../modules/warehouse/stock-opname/README.md)

## Brief

- Goal: one stock opname test fails on every branch from 2026-12-31 on, so the CI of `staging` is red.
- Expected result: the test passes on any day and still proves the date rule of BR7.
- Non-goals: a change to production source, to BR7, or to other tests.

## Design

- Symptom: `item-opname.start.test.ts` → "keeps the date rule and the PJ rule of BR7" fails. The promise resolves instead of a
  409 `STOCK_OPNAME_NOT_SCHEDULED`. The last two CI runs of `staging` fail on this test only (2,375 pass, 1 fail).
- Trigger: run the test on 2026-12-31 or later.
- Expected result, source: BR7 and AC9 of the module README. "Mulai hitung" opens on or after the scheduled date.
- Root cause: `item-opname.start.test.ts:134` plans the opname on the fixed day `2026-12-31` as a future day. Line 137 calls
  `start` without the test clock, so `count.service.ts` compares that day with the real day. The service is correct.
- Fix: pass a fixed `now` of 2026-12-30 to that one call. `start` already accepts a test clock.
- Probe in a scratch worktree: before 22 pass, 1 fail; after 23 pass. With the date guard off, the test fails again.
- Sibling check: no other test of this folder asserts `STOCK_OPNAME_NOT_SCHEDULED` against the real clock.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `apps/api/src/test/warehouse/stock-opname/item-opname.start.test.ts` | `backend-testing` | `bun run --cwd apps/api test src/test/warehouse/stock-opname/item-opname.start.test.ts` (fails first), then the API typecheck | – |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6 (this session)
- Code reviewer: codex:gpt-6.1-sol high
- Review cap: 5
- Finish: push + draft PR + CI check
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=Kujangga; FE=n/a; QA=Kujangga

## Ledger

Format: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — a test-only fix with no endpoint, screen, or rule change

Lessons: PENDING
