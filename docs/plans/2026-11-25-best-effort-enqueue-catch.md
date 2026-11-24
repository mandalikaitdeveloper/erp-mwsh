# Plan: best-effort enqueue catch (G06)

Date: 2026-11-25 · Branch: `bugfix/best-effort-enqueue-catch` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: inventory RM sheet and [FG](../modules/inventory/fg/) sheet (no RM module doc yet) · Issue: #442

## Brief

- Goal: a failed `queue.add` in the RM or FG sheet enqueue must not reject a `void` call after the commit.
- Expected result: the enqueue resolves, `logger.error` records the queue, job id, payload, and error, and the API process stays alive.
- Non-goals: no outbox (#430), no new queue, no change to the Redis connection options, no change to the supplier, fragrance, or SSO enqueue functions (they already catch).

## Design

- Symptom: `void enqueueRMSheetSync(...)` / `void enqueueFGSheetSync(...)` after a commit. When `queue.add` rejects (a Redis command error while connected), the rejection is unhandled and Bun 1.4.5 exits with code 1, also after the response was sent (issue #442 evidence).
- Expected result source: rule G06 (`backend-dev-flow/references/rules.md:59`) and `backend-jobs/references/outbox.md:19`: the enqueue function catches and logs its own error.
- Root cause: `inventory/rm/sheet/sheet.queue.ts:16-26` and `queues/fg-sheet.queue.ts:18-28` await `add` with no `try/catch`. 16 `void` call sites (9 RM, 7 FG) depend on them.
- Failing test (scratch worktree, 2 fail): `src/test/inventory/sheet-enqueue.best-effort.test.ts` spies `Queue.prototype.add` to reject; both functions reject today.
- Fix: new `src/lib/best-effort.ts` → `runBestEffort(message, context, work)`. It awaits `work()`, and on error calls `logger.error(message, { ...context, error })`. It never throws. RM and FG wrap `add` with it, with context `{ queue, jobId, payload }`. Call sites stay unchanged.
- Machine check: new convention R012. A `void <call>` in production `src/**` passes when the call ends in `.catch(...)`, or the callee (resolved by symbol, L075) is "safe": its awaits sit inside a `try` with `catch`, or each awaited call is itself safe or ends in `.catch`. Recursion has a visited set. G06 gate moves from `review` to `machine` (R012).
- Discovery note: `.agents/skills/` changes in T3 need a reviewer of another model family; the CODE reviewer covers them.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | lib + queue | `apps/api/src/lib/best-effort.ts`, `apps/api/src/modules/application/inventory/rm/sheet/sheet.queue.ts`, `apps/api/src/queues/fg-sheet.queue.ts`, `apps/api/src/test/inventory/sheet-enqueue.best-effort.test.ts`, `apps/api/src/test/lib/best-effort.test.ts` | `backend-jobs` | `bun run --cwd apps/api test src/test/inventory/sheet-enqueue.best-effort.test.ts src/test/lib/best-effort.test.ts src/test/inventory/rm/sheet/ src/test/inventory/fg/sheet/` (fails first) | – |
| T2 | be | BE | conventions | `apps/api/scripts/conventions/r012-void-best-effort.ts`, `apps/api/scripts/conventions/index.ts`, `apps/api/src/test/conventions/r012.test.ts` | `backend-dev-flow` | `bun run --cwd apps/api test src/test/conventions/r012.test.ts` (fails first), then `bun run --cwd apps/api check:conventions --rule R012` exits 0 on the branch and reports the 16 sites on `origin/main` | T1 |
| T3 | docs | BE | docs + skill | `docs/conventions/check-conventions.md`, `.agents/skills/backend-dev-flow/references/rules.md` (G06 gate), `.agents/skills/backend-jobs/references/outbox.md` (name `runBestEffort`) | `backend-dev-flow` | `grep -n "R012" docs/conventions/check-conventions.md .agents/skills/backend-dev-flow/references/rules.md` | T2 |

## Execution Context

- Plan approved: user, 2026-11-25 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (subagent of this session; gates, review, and finish run in this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: push + PR, when the user said so (2026-11-25: "hingga PR Push", no further confirmation)
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug only: the `bug-fix` report goes here at the end.

QA report: n/a — solo mode

Lessons: PENDING
