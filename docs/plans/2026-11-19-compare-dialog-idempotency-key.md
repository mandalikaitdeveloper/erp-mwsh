# Plan: Compare dialog idempotency key after reopen

Date: 2026-11-19 · Branch: `bugfix/compare-dialog-idempotency-key` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)
Issue: [#358](https://github.com/mandalikaitdeveloper/erp-mwsh/issues/358) (PR #355 code review finding S11-F1)

## Brief

- Goal: No UI test proves that the compare dialog sends a new `idempotency_key` after a success or a reopen.
- Expected result: Two UI tests guard the key renewal; the component and the hook stay unchanged.
- Non-goals: The hook logic, the backend replay, and the other candidate dialogs.

## Design

- Symptom: `rm-supplier-compare-dialog.test.tsx` mounts the dialog once. It checks the UUID format and the key reuse on a retry only.
- Trigger: Add succeeds → close → reopen → add again. A reused key replays the first draft and adds nothing (FS10).
- Expected result: Each dialog open and each success starts a new key. Source: the JSDoc of `useActionAddRmCandidateToPo` (`apps/web/src/features/purchase/po/candidates/use.candidates.ts:61-64`) and issue #358.
- Root cause: No code defect. `resetKey()` runs in `onSuccess` (`use.candidates.ts:84`) and on `open` (`use.candidates.ts:73-75`). Only the UI test is missing.
- Probe (scratch worktree, 2026-11-19): both new tests pass on `e98ada312`. They fail when the resets are removed:
  - Without the `open` reset: "failed add, close, reopen" fails (same key sent twice).
  - Without both resets: both tests fail (same key sent twice).
- Fix: Add the two UI tests. Keep the component and the hook unchanged.

Coverage: Clear — the expected result comes from the hook JSDoc and the issue.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | test (UI) | `apps/web/src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx` | `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx` (all pass; mutation check of the two resets fails the new tests) | – |

## Execution Context

- Plan approved: user, 2026-11-19 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (subagent of this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug only: the `bug-fix` report goes here at the end.

QA report: n/a — solo mode, test-only change

Lessons: PENDING
