# Plan: best-effort enqueue catch (G06)

Date: 2026-11-25 · Branch: `bugfix/best-effort-enqueue-catch` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: inventory RM sheet and [FG](../modules/inventory/fg/) sheet (no RM module doc yet) · Issue: #442

## Brief

- Goal: a failed `queue.add` in the RM or FG sheet enqueue must not reject a `void` call after the commit.
- Expected result: the enqueue resolves, `logger.error` records the queue, job id, payload, and error, and the API process stays alive.
- Non-goals: no outbox (#430), no new queue, no change to the Redis connection options, no change to the supplier, fragrance, or SSO enqueue functions (they already catch).

## Design

- Symptom: `void enqueueRMSheetSync(...)` / `void enqueueFGSheetSync(...)` after a commit. `queue.add` can reject on a Redis command error while connected. The rejection is then unhandled, and Bun 1.4.5 exits with code 1. This also happens after the response was sent (issue #442 evidence).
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
| task | T1 | claude:sonnet | ff979c4a0 → c3e9e2458 (typing fix 6d8fcf2f9) | `bun run --cwd apps/api test src/test/inventory/sheet-enqueue.best-effort.test.ts src/test/lib/best-effort.test.ts src/test/inventory/rm/sheet/ src/test/inventory/fg/sheet/` | 0 | RED: 0 pass, 2 fail (both promises reject). GREEN: 129 pass, 0 fail. No lesson |
| task | T2 | claude:sonnet | c3e9e2458 → 8ef1ef5f3 | `bun run --cwd apps/api test src/test/conventions/r012.test.ts`; `bun run --cwd apps/api check:conventions --rule R012` | 0 | 10 pass. Branch: 0 error. `origin/main` probe: 16 error (9 RM, 7 FG sites; the conditional at `rm-trash.shared.ts:68` counts once). No lesson |
| task | T3 | claude:sonnet | 8ef1ef5f3 → b381aba50 | `grep -n "R012" docs/conventions/check-conventions.md .agents/skills/backend-dev-flow/references/rules.md` | 0 | R012 row, G06 gate, outbox note. No lesson |
| security | track be | claude:sonnet | b381aba50 → 6d8fcf2f9 | `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | 0 | `docs/reviews/2026-11-25-best-effort-enqueue-catch-be-security.md`: 0 findings; `security-quality: PASS (13 changed files, 1 security scope(s))` |
| self-review BE | T1-T3 | claude:sonnet | 6d8fcf2f9 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | conventions 0 error, arch 33 pass, tsc clean; scoped tests 129 pass, r012 10 pass. Hand-off to CODE review |
| task | coordinator fix | claude:opus-5.5 | 047ce5235 → 015010555 (evidence commit after it) | `bun run --cwd apps/api test src/test/conventions/r012.test.ts`; `check:conventions --rule R012`; `gate`; `check:security` | 0 | RED: 11 pass, 1 fail (catch rethrow and async throw passed R012). GREEN: 12 pass; branch 0 error; gate green; affected tests 56 pass; `security-quality: PASS (18 changed files, 1 security scope(s))` twice. Also R001–R012 ranges in backend skills, Codex 0.172.0 reviewer probe row |
| review | CODE r1 | codex:gpt-6-luna medium | 0bf69b21c | `codex exec -s read-only` (2 slices) | 0 | REVISE: 2 medium, 2 low, all accepted; fix b5ef26575; `docs/reviews/2026-11-25-best-effort-enqueue-catch-code-branch-r1.md`. Lesson L284 |
| review | CODE r2 | codex:gpt-6-luna medium | 1533c168a | `codex exec -s read-only` (delta) | 0 | REVISE: 1 medium, accepted in part (library calls documented as a limit); fix in the next commit; `…-code-branch-r2.md`. Lesson L284 (same cause) |
| review | CODE r3 | codex:gpt-6-luna medium | 64c9bd2d1 | `codex exec -s read-only` (delta) | 0 | APPROVED, no findings; `…-code-branch-r3.md`. no lesson |

## Record

Bug: `void enqueueRMSheetSync(...)` / `void enqueueFGSheetSync(...)` after a commit rejects when `queue.add` rejects; the unhandled rejection ends the Bun API process with exit 1, also after the response was sent (#442).
Root cause: `inventory/rm/sheet/sheet.queue.ts:16-26` and `queues/fg-sheet.queue.ts:18-28` awaited `add` with no `try/catch`, against G06; 16 `void` sites (9 RM, 7 FG) depend on them. G06 was a review-only gate — evidence: R012 reports 16 errors on `origin/main`.
Fix: `src/lib/best-effort.ts` → `runBestEffort` logs `{ queue, jobId, payload, error }` and never throws; RM and FG enqueue use it (c3e9e2458). Machine gate R012 for every production `void <call>` (8ef1ef5f3, 015010555); docs and skills (b381aba50, 015010555).
Test: `sheet-enqueue.best-effort.test.ts` — failed before (0 pass, 2 fail: both promises reject), passes after; `best-effort.test.ts`; `r012.test.ts` (12 cases; the rethrow case failed before 015010555).
Verification: affected tests 129 pass (T1 scope) and 56 pass (conventions + lib + enqueue) after the coordinator fix; API gate green (conventions 0 error, arch 33 pass, tsc clean); `security-quality: PASS (18 changed files, 1 security scope(s))`. The full gate follows in `branch-finish` §2.
Security: none — checked: no route, permission, input, SQL, or contract change; log context holds only queue, job id, action, and one id; error text comes from Redis; removes a process-exit path (`docs/reviews/2026-11-25-best-effort-enqueue-catch-be-security.md`).
Review: `docs/reviews/2026-11-25-best-effort-enqueue-catch-code-branch-r1.md` (REVISE), `-r2.md` (REVISE), `-r3.md` (APPROVED at 64c9bd2d1), Codex gpt-6-luna medium
Related risks: a Redis outage still leaves `add` pending (ioredis offline queue), not rejected; out of scope (#442). R012 does not check a `throw` in a non-async callee (runs at the caller). `projection.service.ts:489` keeps a now-redundant `.catch`.

QA report: n/a — solo mode

Lessons: L284 — Fold due: 87 active lessons (pre-existing; fold is a separate docs job)
