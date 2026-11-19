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
| probe | T1 | claude:opus | e98ada312 (scratch worktree) | `bunx vitest run --config vitest.ui.config.ts <test file> -t reopen` | 0 | 2 passed; without the `open` reset 1 failed; without both resets 2 failed |
| reviewer probe | – | codex:gpt-6-luna medium (0.169.0) | e98ada312 (scratch worktree) | `codex exec -s read-only` reviewer probe (transports.md §4) | 0 | write and `git log --output` refused (`Operation not permitted`), no file left |
| execute | T1 | claude:sonnet | b52510936 → fb80cd886 | `bun run --cwd apps/web test:ui <test file>` | 0 | 37 passed (37) |
| verify | T1 | claude:sonnet | fb80cd886 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 | conventions 0 error 3 warn (other files); arch 10 passed; tsc clean; logic 2998 passed. First two runs failed on missing Prisma client and `apps/api/dist` (L024) |
| security | T1 | claude:opus | fb80cd886 | `bun run check:security -- --base e98ada312 --head HEAD` | 0 | `security-quality: PASS (2 changed files, 0 security scope(s))` |
| self-review FE | T1 | claude:opus | fb80cd886 | diff read | – | test-only; asserts the wire body, not internals |
| review r1 | T1 | codex:gpt-6-luna medium | dff7c7b0b | `codex exec -s read-only` (prompt-review CODE) | 0 | REVISE, F1 medium accepted: test 1 passed without the `onSuccess` reset (`docs/reviews/2026-11-19-compare-dialog-idempotency-key-code-branch-r1.md`) |
| fix F1 | T1 | claude:sonnet | dff7c7b0b → de14f69ad | mutation per reset + `test:ui <test file>` + web gate | 0 | without the `onSuccess` reset test 1 fails (line 672); without the `open` reset test 2 fails (line 698); 37 passed; gate exit 0, logic 2998 passed |
| review r2 | T1 | codex:gpt-6-luna medium | a30d44d2e | `codex exec -s read-only` (prompt-review CODE, delta) | 0 | APPROVED, no findings (`docs/reviews/2026-11-19-compare-dialog-idempotency-key-code-branch-r2.md`) |
| finish verify | – | claude:opus | 75eae77b4 | frontend-verify full gate (`check`, `test:logic`, `test:ui`, route tree, greps, `check:security`, `check-parity --strict`, `check:bun`) | 0 | conventions 0 error 3 warn (untouched files); arch 10 passed; tsc clean; logic 2998 passed; ui 2101 passed; greps no hit (54 lines); security PASS (0 scopes); parity 0 error; Bun 1.3.14; no env files present (L065) |
| review r3 | – | codex:gpt-6-luna medium | f03d6a32d | `codex exec -s read-only` (delta a30d44d2e..f03d6a32d) | 0 | APPROVED, no findings (`docs/reviews/2026-11-19-compare-dialog-idempotency-key-code-branch-r3.md`) |

## Record

Bug: The compare dialog had no UI test for a new `idempotency_key` after a success or a reopen (issue #358, PR #355 review S11-F1).
Root cause: No code defect. The test file mounted the dialog once only. `resetKey()` already runs on success and on open — evidence: `apps/web/src/features/purchase/po/candidates/use.candidates.ts:73-75`, `:84`; probe and mutation check in the Ledger.
Fix: Two UI tests in `rm-supplier-compare-dialog.test.tsx` (fb80cd886, de14f69ad after review F1). No production source changed.
Test: "a success renews the key in the same open, and a reopen renews it again (FS10)" and "a failed add, a close, and a reopen send the same payload with a new key (FS10)" — pass on the unchanged code. Each fails when its own reset is removed (Ledger rows `probe` and `fix F1`).
Verification: test file 37 passed; web gate exit 0 (tsc clean, logic 2998 passed); security scan PASS. The full gate follows in `branch-finish` §2.
Security: none — checked: the diff adds test code only; fixtures hold no secrets or personal data; no production source, route, token, or request path changed; `check:security` reports 0 security scopes.
Review: `docs/reviews/2026-11-19-compare-dialog-idempotency-key-code-branch-r1.md` REVISE (F1 accepted, fixed in de14f69ad); `docs/reviews/2026-11-19-compare-dialog-idempotency-key-code-branch-r2.md` APPROVED at a30d44d2e; `docs/reviews/2026-11-19-compare-dialog-idempotency-key-code-branch-r3.md` APPROVED at f03d6a32d (post-approval docs delta)
Related risks: Only this dialog calls `useActionAddRmCandidateToPo`. Its two parents (`candidates-list.tsx`, `ready-work-order-section.tsx`) drive `open`; the tests drive `open` by rerender, not through a parent.

QA report: n/a — solo mode, test-only change

Lessons: L009 (owner line extended: break each guard alone, from review F1); L024 recurred (Orca worktree had no Prisma client and no `apps/api/dist`; the executor brief skipped the API build) — no change on this branch, follow-up
