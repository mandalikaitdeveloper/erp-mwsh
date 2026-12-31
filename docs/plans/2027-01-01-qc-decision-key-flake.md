# Plan: Flaky QC decision dialog test T24.3

Date: 2027-01-01 · Branch: `bugfix/qc-decision-key-flake` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: `T24.3 starts a new key on reopen after a confirmed refusal` failed once in CI (issue #1252) and passes locally.
- Expected result: the test waits until the refusal is shown, so it passes in every order of the answer and the render.
- Non-goals: no production code change. BR11 (a refused first send keeps its key for an unchanged retry) stays.

## Design

- Symptom: CI shard `frontend-ui (2)`, PR #1251, run 53002385963: `expected '<key>' not to be '<key>'` at `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx:381`. The second save sent the key of the refused first save.
- Expected result, source: the test title and the open effect `use.incoming-decision-form.ts:229-233`. A fresh open without a draft calls `command.discard()`, so the next save gets a new key.
- Root cause: line 375 waits with `findByText("Diperiksa")`. The lot shows the label "Diperiksa" from the start (`incoming-decision-lot.tsx:220`), so the wait ends before the refusal is shown.
  When the dialog closes in that gap, the attempt is still in the slot. The reopen keeps it as a draft and skips `discard()`.
  Then the new form shows the refusal and adopts its key (`use-command-outcome.ts:397-410`, BR11). The unchanged retry reuses the key. This is by design, so the test is wrong, not the product.
- Evidence: scratch probe, label count before the refusal = 1. A deferred refusal released after the wait and before the close fails 3 of 3 runs with the CI message.
- Fix: the refusal answers after 50 ms, as a server does. The test waits for the refusal inside `role="alert"`. No other QC test waits on a refusal text that is also a static label (scan of 85 messages).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | test | `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx` | `frontend-testing` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx` (the 50 ms refusal with the old wait fails first) | – |

## Execution Context

- Plan approved: user, 2027-01-01 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:opus (this session, user choice)
- Code reviewer: codex:gpt-6-luna high (read-only)
- Review cap: 5
- Finish: push + PR + merge into staging after ci-ok, then close issue #1252 (user, Plan stop)
- Team mode: team (`docs/team.md`)
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — Bug tier, test-only change

Lessons: PENDING
