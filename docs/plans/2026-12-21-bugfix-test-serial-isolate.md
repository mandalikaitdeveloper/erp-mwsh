# Plan: serial API test run isolates each file (CI red after #1030)

Date: 2026-12-21 · Branch: `bugfix/qc-back-merge-s3-spy-restore` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: -

## Brief

- Goal: the CI job `backend-integration` (`bun run test:serial`) is red on `staging` after PR #1030; it was green on `2997cb497`.
- Expected result: `test:serial` and the scoped serial run of `scripts/test-parallel.ts` isolate the module registry per test file, as the parallel run does; the CI job is green again.
- Non-goals: no product code change; no change of `incoming.fixture.ts` or other fixtures; no change of the parallel run.

## Design

- Symptom (CI run 50817998688, job 156833146107): `src/test/lib/s3.test.ts:60,69,78,86` (`mockWrite`/`mockDelete` 0 calls, error `undefined`) and `src/test/user/user.service.test.ts:308` (`deleteObject` called 2 times). Expected green: the same job passed on `staging` `2997cb497` (runs 50529725728, 50473971805).
- Repro (scratch worktree, `NODE_ENV=test bun test --serial`): the 110 files that CI ran before `lib/s3.test.ts`, then that file → the same 4 fails; minimal: `forecast/rm/rm-open-po.direct.test.ts`, `warehouse/warehouse.service.test.ts`, `lib/s3.test.ts`, `user/user.service.test.ts` → the same 5 fails; control (`warehouse.service` first) → 0 fails.
- Root cause: `src/test/qc/incoming/incoming.fixture.ts:94-97` installs `spyOn(s3Lib, "putObject"/"deleteObject")` and registers `afterAll(() => mock.restore())` when the module loads. In one serial process the module loads once, so the restore belongs to the first importer only. A later file that calls `fakeS3Storage()` (for example `warehouse/warehouse.service.test.ts:250`) installs spies that stay; `lib/s3.test.ts` then imports the mocked `putObject`. The leak was latent on `staging`; #1030 added importers that run earlier in CI's file order. `bun test --parallel` passes `--isolate` to its workers (process list), `test:serial` does not: only the serial run shares modules across files.
- Fix: add `--isolate` to `test:serial` (`apps/api/package.json`) and to the scoped serial command `serialTestArguments` (`apps/api/scripts/test-parallel.ts:85`, `TEST_FLAGS`).
- Hypotheses rejected (evidence in the ledger): spies of tracking tests (they run after `lib/s3.test.ts` in CI); an `afterAll` restore in `src/test/preload.ts` (runs once per process); a per-caller restore in `fakeS3Storage` (`onTestFinished`/`afterAll`; fixed the repro but broke 41 tracking tests that keep the fake across tests).
- Probe results with `--isolate` and the original fixture: the minimal repro 96 pass 0 fail; the CI order up to `lib/s3.test.ts` plus `user.service` 2180 pass 0 fail (112 files); all 60 fixture users 1102 pass 0 fail.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `apps/api/package.json` (`test:serial`), `apps/api/scripts/test-parallel.ts` (`TEST_FLAGS` or `serialTestArguments`), `apps/api/scripts/test-parallel.test.ts` (expects `--isolate`; a new case reads `apps/api/package.json` and expects `--isolate` in `test:serial`) | `backend-testing` | `bun test apps/api/scripts/test-parallel.test.ts` fails first (no `--isolate`), then green; `bun run --cwd apps/api test:serial ./src/test/forecast/rm/rm-open-po.direct.test.ts ./src/test/warehouse/warehouse.service.test.ts ./src/test/lib/s3.test.ts ./src/test/user/user.service.test.ts` fails first (5 fail), then 96 pass; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | – |

## Execution Context

- Plan approved: user, 2026-12-21 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:opus-5-5 (this session, inline)
- Code reviewer: codex:gpt-6-luna high
- Review cap: 5
- Finish: push + draft PR + CI check
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=Mikael Aditya N; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | – | claude:opus-5-5 | 3460ef1bc | serial run of the 110 CI files before `lib/s3.test.ts`, then it | 1 | 4 fail, same as CI |
| repro | – | claude:opus-5-5 | 3460ef1bc | serial run of the 4-file minimal set | 1 | 5 fail, same as CI; control 0 fail |
| hypothesis | – | claude:opus-5-5 | 3460ef1bc | preload `afterAll(mock.restore)` | 1 | rejected: 5 fail |
| hypothesis | – | claude:opus-5-5 | 3460ef1bc | per-caller restore in `fakeS3Storage` | 1 | rejected: repro green, 60 fixture users 41 fail (baseline 0) |
| hypothesis | – | claude:opus-5-5 | 3460ef1bc | `bun test --serial --isolate`, original fixture | 0 | repro 96/0; CI order 2180/0; fixture users 1102/0 |

## Record

Bug: pending (written after the fix and the review).

QA report: n/a — test runner configuration only; no endpoint, screen, or form change.

Lessons: pending
