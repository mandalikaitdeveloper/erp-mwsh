# Plan: frontend test partition check after the legacy web removal

Date: 2026-12-19 · Branch: `chore/frontend-test-partition` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: the CI job `workflow` fails on `staging` since S12b (#1013): `scripts/__tests__/frontend-test-partition.test.ts:35` expects at least one UI test under `apps/web/src/features/**/__tests__/`, and S12b (`51e18d1a5`) deleted the last one.
- Expected result: the check keeps its purpose (every colocated feature test runs in exactly one frontend suite) without needing such a file to exist; `bun test scripts/__tests__/frontend-test-partition.test.ts` passes.
- Non-goals: no change to the Vitest configs, no new web test.

## Design

`scripts/__tests__/frontend-test-partition.test.ts:35` asserts existence (`ui.some(features/__tests__)`). The partition itself is already proven by `combined == all` (line 33). Replace the existence assertion with a rule: every colocated feature component test (`/features/**/__tests__/*.tsx`, not a `use.*` hook test) is in the UI suite. With no such file the rule holds; a future colocated test that lands in the wrong suite still fails. Same for the hook test line 34 (kept: the file exists).
Coverage: the partition (`combined == all`), the hook rule (line 34), and the new colocated rule run in `bun run test:scripts` (CI job `workflow`); no production source changes, so no Fast security check (flow §2.1).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | chore | BE | tests | `scripts/__tests__/frontend-test-partition.test.ts` | `frontend-testing` | `bun test scripts/__tests__/frontend-test-partition.test.ts` fails first on `staging` (exit 1, line 35), passes after; `bun run test:scripts` | – |

## Execution Context

- Plan approved: user, 2026-12-19 (end stop of S12c-2: "Merge sekarang + PR fix test")
- Execution mode: 1
- Transport: inline
- Main executor: claude:claude-opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna high (the change touches `scripts/`, flow §2.0 rule 7)
- Review cap: 2
- Finish: push + draft PR + CI check
- Team mode: team
- Positions: SA=n/a; ARC=Mikael; BE=Mikael; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:claude-opus-5-5 | `c3fa171ab` → `1d987a5a1` | `bun test scripts/__tests__/frontend-test-partition.test.ts`; `bun run test:scripts` | 0 | RED on staging (0 pass, 1 fail, line 35) → GREEN 1 pass; test:scripts 348 pass, 0 fail |
| review | r1 | codex:gpt-6-luna high | `1d987a5a1` | 1 slice | REVISE: 1 medium (plan mini Coverage line and Record section) accepted | `docs/reviews/2026-12-19-frontend-test-partition-r1.md` |
| review | r2 | codex:gpt-6-luna high | `ccebc8846` | delta | APPROVED | `docs/reviews/2026-12-19-frontend-test-partition-r2.md` |

## Record

Verify: `bun test scripts/__tests__/frontend-test-partition.test.ts` 1 pass, 0 fail; `bun run test:scripts` 348 pass, 0 fail. No production source, no web or API code.

QA report: n/a — a CI check test only; no endpoint, screen, or form change.

Lessons: none — the stale assertion is a direct consequence of S12b's deletion, caught by CI; no new rule.
