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

### Revision 2 (2026-12-22, after PR #1036 CI)

- CI on `61615ac8a` (run 50856061495): `backend-integration` hit its 45-minute limit after 771 of 809 files (the serial run without `--isolate` took 27 minutes, run 50817998688). With `--isolate`, `src/test/forecast/sign-off/sign-off.item-key.test.ts` failed 4 cases at `presignUrl` (`S3_PRESIGN_ERROR`): it passed in CI only through a presign spy that leaked from another file.
- User decision (2026-12-22): no `--isolate`; fix the leaks.
- Probes (Bun 1.4.5): a preload `beforeAll`/`afterAll` runs once per process; an `afterAll` registered inside a test runs right after that test, one registered at collection time runs when its file or describe ends. That is why the per-caller restore of H3 broke 41 tracking tests (its collection-time path used `onTestFinished`).
- Leaks: 14 files spy on `s3Lib` without any restore (`afterAll(() => mock.restore())` missing), plus `incoming.fixture.ts` (restore for the first importer only).
- Fix H5: T2 and T3 below; T1 is reverted by T2.
- Status 2026-12-22 (WIP, stopped by the user): the full serial run of H5 (scratch, no `--isolate`) gave 12612 pass, 44 fail: 3 known-slow `item/issuance/issuance-report.test.ts` cases (50k filter, local only) and the same 41 tracking cases as H3. Cause: `fakeS3Storage` called inside a test (tracking helpers) registers an `afterAll` that runs right after that test; the next test still needs the fake. Third failed hypothesis without `--isolate` (H2, H3, H5): stop rule of `bug-fix` §4.
- Committed as WIP (valid for either direction): `afterAll` restores in the 13 leaking test files and `term-document.fixture.ts`, the own presign spy in `sign-off.item-key.test.ts`, and T3 (`conventions/s3-spy-restore.test.ts`). The `incoming.fixture.ts` change of H5 is not committed. T1 (`--isolate`) is still on the branch.
- Open choice for the user: (a) keep `--isolate`, raise `backend-integration` `timeout-minutes` 45 → 75; (b) H6: each test file that uses the S3 fake calls a file-level restore helper at top level, and `fakeS3Storage` throws when `Bun.main` (the running file, probed) has not registered.
- Hand-off 2026-12-22 (user): the testing gate runs on another PC. That session picks (a) or (b) with the user, then runs `bun run --cwd apps/api test:serial` in full (the CI command), `bun run --cwd apps/api gate`, the CODE review (ask: Orca or native codex account), and marks PR #1036 ready.

### Revision 3 (2026-12-22, new PC)

- User decision (2026-12-22): choice (a). Keep `--isolate` (T1). Keep the WIP restores of T2 and the guard of T3 as hygiene. Do not commit the H5 change of `incoming.fixture.ts`.
- T4 raises `backend-integration` `timeout-minutes` from 45 to 75 in `.github/workflows/sop-gate.yml`. The serial run with `--isolate` exceeded 45 minutes after 771 of 809 files (run 50856061495).
- T4 also corrects `docs/testing/ci.md`: the job runs `bun run test:serial`, not `bun run test`.

### Revision 4 (2026-12-22, after PR #1036 CI)

- CI on `ba175e4d8` (run 50961739995, job 157325740071): `frontend-ui` failed one case, `src/test/qc/penyerahan/penyerahan-history.test.tsx` "lists every document, also a reversed one…" (AC18): `Unable to find role="row" and name /QCH-202612-00001/` after 1422 ms. The same helper failed `hand-over-dialog.test.tsx` AC15 (`/LOT-0012/`) in a loaded local run of S12f. The test and the helper came to `staging` with #1030; this branch does not change them.
- Cause [Likely]: `tableRow` (`apps/web/src/test/qc/penyerahan/penyerahan.render.tsx:31`) polls `findByRole("row", { name })`. Each poll computes the accessible name of every row; under CI load the polls use the whole 1000 ms default wait. No local repro: 3 runs under 10 `yes` processes gave 60 pass each.
- Fix (T5): wait on the cheap `findAllByText(name)` first, then run the role query (L027, `frontend-testing` patterns). The role query and its assertion stay the same; no timeout is raised.
- User decision (2026-12-22): fix the helper on this branch ("ya, perbaiki helper penyerahan di PR #1036").
- The web gate on `5af2bdca4` also failed TS6133: `lineItemFields` is imported and unused in `apps/api/src/modules/application/purchase/tracking/tracking.service.ts:94` on `staging` (#1030). `apps/web/tsconfig.json` sets `noUnusedLocals` and reads the API sources through the route types. T5 removes the import; branch `feature/item-s12f-full-history` has the same one-line change (`1280a7018`), so the merge is clean.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `apps/api/package.json` (`test:serial`), `apps/api/scripts/test-parallel.ts` (`TEST_FLAGS` or `serialTestArguments`), `apps/api/scripts/test-parallel.test.ts` (expects `--isolate`; a new case reads `apps/api/package.json` and expects `--isolate` in `test:serial`) | `backend-testing` | `bun test apps/api/scripts/test-parallel.test.ts` fails first (no `--isolate`), then green; `bun run --cwd apps/api test:serial ./src/test/forecast/rm/rm-open-po.direct.test.ts ./src/test/warehouse/warehouse.service.test.ts ./src/test/lib/s3.test.ts ./src/test/user/user.service.test.ts` fails first (5 fail), then 96 pass; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | – |
| T2 | be | BE | tests | revert T1 (`apps/api/package.json`, `apps/api/scripts/test-parallel.ts`, `apps/api/scripts/test-parallel.test.ts`); `apps/api/src/test/qc/incoming/incoming.fixture.ts` (`fakeS3Storage` registers `afterAll` restore of the spies it installs); `afterAll(() => mock.restore())` in the 13 leaking test files (forecast sign-off 6, prodev sign-off 1, purchase po 3, tracking 2, `qc/incoming/incoming.routes.test.ts`); `apps/api/src/test/purchase/po/term-document/term-document.fixture.ts` (restore its 3 spies); `apps/api/src/test/forecast/sign-off/sign-off.item-key.test.ts` (own `presignUrl` spy) | `backend-testing` | the 4-file repro fails first (5 fail) on `bun run --cwd apps/api test:serial`, then 0 fail; `sign-off.item-key` alone 7 pass; full `bun run --cwd apps/api test:serial` 0 fail (scratch probe first); `bun run --cwd apps/api typecheck` | T1 |
| T3 | be | BE | tests | `apps/api/src/test/conventions/s3-spy-restore.test.ts` (every test file or fixture that calls `spyOn(s3Lib` or `spyOn(S3Client` also restores) | `backend-testing` | the new test fails on the T1 head (lists the 14 files), then passes; `bun run --cwd apps/api gate` | T2 |
| T4 | be | BE | CI | `.github/workflows/sop-gate.yml` (`backend-integration` `timeout-minutes` 45 → 75), `docs/testing/ci.md` (`backend-integration` row: `test:serial`) | `backend-testing` | full `bun run --cwd apps/api test:serial` 0 fail with its duration recorded; `bun run check:workflow`; `bun run --cwd apps/api gate` | T3 |
| T5 | fe | FE | tests | `apps/web/src/test/qc/penyerahan/penyerahan.render.tsx` (`tableRow` waits on the text, then the role query); `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (unused `lineItemFields` import) | `frontend-testing` | `bunx vitest run --config vitest.ui.config.ts src/test/qc/penyerahan/` 60 pass, durations before and after recorded; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui` | T4 |

## Execution Context

- Plan approved: user, 2026-12-21 (Plan stop, flow §5); revision 2 (T2, T3): user, 2026-12-22 (Plan stop); revision 3 (choice a, T4): user, 2026-12-22 (Plan stop); revision 4 (T5): user, 2026-12-22
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:opus-5-5 (this session, inline)
- Code reviewer: codex:gpt-6-luna high
- Review cap: 5
- Finish: push + draft PR + CI check
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=Mikael Aditya N; FE=Mikael Aditya N (T5); QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | – | claude:opus-5-5 | 3460ef1bc | serial run of the 110 CI files before `lib/s3.test.ts`, then it | 1 | 4 fail, same as CI |
| repro | – | claude:opus-5-5 | 3460ef1bc | serial run of the 4-file minimal set | 1 | 5 fail, same as CI; control 0 fail |
| hypothesis | – | claude:opus-5-5 | 3460ef1bc | preload `afterAll(mock.restore)` | 1 | rejected: 5 fail |
| hypothesis | – | claude:opus-5-5 | 3460ef1bc | per-caller restore in `fakeS3Storage` | 1 | rejected: repro green, 60 fixture users 41 fail (baseline 0) |
| hypothesis | – | claude:opus-5-5 | 3460ef1bc | `bun test --serial --isolate`, original fixture | 0 | repro 96/0; CI order 2180/0; fixture users 1102/0 |
| red | T1 | claude:opus-5-5 | 2b12e6b7d | `bun test scripts/test-parallel.test.ts -t "serial command|test:serial script"`; `bun run test:serial` 4-file repro | 1 | 2 fail; repro 5 fail (same as CI) |
| green | T1 | claude:opus-5-5 | 2b12e6b7d → 5b54e2309 | `bun test scripts/test-parallel.test.ts`; `bun run test:serial` 4-file repro; `bun run typecheck` (apps/api) | 0 | 27/0; 96/0; tsc 0 errors |
| security | T1 | claude:opus-5-5 | 5b54e2309 | `bun run check:security` | 0 | PASS (4 changed files, 0 security scopes); no production source changed |
| review | T1 | codex:gpt-6-luna high | 5b54e2309 | CODE r1 | 0 | APPROVED, no findings ([r1](../reviews/2026-12-21-bugfix-test-serial-isolate-code-branch-r1.md)) |
| self-review BE | T1 | claude:opus-5-5 | 5b54e2309 | backend-testing checklist: no test skipped or weakened, guard test can fail, scope 3 files | 0 | pass |
| probe | T2 | claude:opus-5-5 | 3460ef1bc + H5 (scratch) | full `bun run test:serial` without `--isolate` | 1 | 12612 pass, 44 fail (3 issuance-report 50k, 41 tracking); H5 rejected |
| wip | T2, T3 | claude:opus-5-5 | 7a5bfc99e | `ARCH_ONLY=1 NODE_ENV=test bun test src/test/conventions/s3-spy-restore.test.ts` | 0 | RED on 7a5bfc99e listed the 14 files; 1/0 after the restores |
| verify | T2–T4 | claude:opus-5-5 | e378bf2de (code) / 99d30d089 | full `bun run --cwd apps/api test:serial` | 0 | 12658 pass, 0 fail, 813 files, 1214 s; later commits change only `.github/workflows/`, docs, and review records |
| verify | T4 | claude:opus-5-5 | 99d30d089 | `bun run check:workflow`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | workflow-check 0 error; gate 0 error, 1 warn (R007 outside the diff), arch 128/0, tsc 0 |
| review | T2–T4 | codex:gpt-6-luna high | 99d30d089 | CODE r2 (`codex exec -s read-only`, `CODEX_HOME=$HOME/.codex`) | 0 | APPROVED, no findings ([r2](../reviews/2026-12-22-bugfix-test-serial-isolate-code-branch-r2.md)) |
| self-review BE | T2–T4 | claude:opus-5-5 | 99d30d089 | backend-testing checklist: no test skipped or weakened; the guard test can fail (red on 7a5bfc99e); scope is test files, CI limit, CI doc | 0 | pass |
| finish | – | claude:opus-5-5 | f4c289b7b | protected-branch, positions, commit-msg, plan-gate, golden, check:bun, parity, check:security, lessons check | 0 | all exit 0; base `origin/staging` 3460ef1bc |
| measure | T5 | claude:opus-5-5 | ba175e4d8 → 5af2bdca4 | `bunx vitest run --config vitest.ui.config.ts src/test/qc/penyerahan/` 2 runs before, 2 after; 3 runs under 10 `yes` processes before | 0 | 60 pass in every run; no repro under load; total test time 25.2 s and 24.2 s → 16.9 s and 17.0 s; AC18 464/510 ms → 298/291 ms. L027 (folded) applied |
| verify | T5 | claude:opus-5-5 | 5af2bdca4 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui` | 2 | gate: TS6133 `lineItemFields` unused in `tracking.service.ts:94` (on `staging` since #1030); `test:ui` 439 files, 5678 pass, 0 fail. Lesson L619 (branch `feature/item-s12f-full-history`) |
| review | T5 | codex:gpt-6-luna high | 5af2bdca4 | CODE r3 | 0 | APPROVED, no findings ([r3](../reviews/2026-12-22-bugfix-test-serial-isolate-code-branch-r3.md)) |
| green | T5 | claude:opus-5-5 | 68a348d5e → ce237fa48 | web gate after the import removal | 0 | 0 error, 6 warn (F003, outside the diff) |
| review | T5 | codex:gpt-6-luna high | ce237fa48 | CODE r4 | 0 | APPROVED, no findings ([r4](../reviews/2026-12-22-bugfix-test-serial-isolate-code-branch-r4.md)) |
| verify | T5 | claude:opus-5-5 | ce237fa48 | `NODE_OPTIONS=--max-old-space-size=8192 bun .agents/skills/backend-verify/scripts/backend-verify.ts`; then `--only parity,web,security` | 1 → 0 | bun, prisma, migrate, conventions, arch (128/0), typecheck, shared (3153/0) pass; suite 12657 pass, 1 fail: `production/recipe/recipe.report.batches.test.ts` F3 timed out at 60 s with host load 10; alone 1 pass in 2.4 s. Lesson L620 (branch `feature/item-s12f-full-history`). parity, web pass; security needed the T5 evidence file |
| security | T5 | claude:opus-5-5 | 31c6df28d | `bun run check:security -- --base 3460ef1bc --head HEAD` | 1 → 0 | `security-quality: PASS (31 changed files, 1 security scope(s))` with [evidence](../reviews/2026-12-22-bugfix-test-serial-isolate-be-security.md) |
| self-review FE | T5 | claude:opus-5-5 | 5af2bdca4 | frontend-testing checklist: assertion unchanged, no timeout raised, no skip; missing or duplicate row still fails (r3) | 0 | pass |
| self-review BE | T5 | claude:opus-5-5 | ce237fa48 | backend checklist: one unused import removed, no behavior change | 0 | pass |
| review r5 | T5 | codex:gpt-6-luna high | e7c129c9e | delta `ce237fa48..e7c129c9e` (docs only), `codex exec -s read-only` | 0 | APPROVED, no findings ([record](../reviews/2026-12-22-bugfix-test-serial-isolate-code-branch-r5.md)); Manual merge rule item 3 failed on the `## Record` edit after r4; no lesson (the rule already states it) |
| review r6 | T5 | codex:gpt-6-luna high | daee05294 | merge of `origin/staging` (#1048) with the lessons index conflict resolved, `codex exec -s read-only` | 0 | APPROVED, no findings ([record](../reviews/2026-12-22-bugfix-test-serial-isolate-code-branch-r6.md)); integration API 12672 pass, `test:ui` 5678 pass |

## Record

Bug: CI `backend-integration` (`bun run test:serial`) red on `staging` after #1030: `src/test/lib/s3.test.ts:60,69,78,86` and `src/test/user/user.service.test.ts:308`.
Root cause: `test:serial` ran all files in one process without `--isolate`; the `s3Lib` spies of `fakeS3Storage()` (`src/test/qc/incoming/incoming.fixture.ts:94-97`) survive past the first importer and leak into later files. #1030 moved fixture users ahead of `lib/s3.test.ts` in CI order — evidence: ledger repro rows (110-file CI order 4 fail; 4-file set 5 fail; control 0).
Fix: `--isolate` in `test:serial` (`apps/api/package.json`) and in `serialTestArguments` (`apps/api/scripts/test-parallel.ts`) (5b54e2309); spy restores in 13 test files and `term-document.fixture.ts`, own `presignUrl` spy in `sign-off.item-key.test.ts`, guard `conventions/s3-spy-restore.test.ts` (5293f6d51); `backend-integration` limit 45 → 75 minutes (99d30d089). User decision (a), 2026-12-22. T5: penyerahan `tableRow` waits on the text before the row role query (5af2bdca4); unused `lineItemFields` import removed (ce237fa48).
Test: `run mode from argv > builds the serial command…` and `> the package test:serial script isolates each file, as CI runs it` — failed before, pass after; 4-file repro 5 fail → 96/0.
Verification: `scripts/test-parallel.test.ts` 27/0; 4-file repro 96/0; guard test red on 7a5bfc99e (14 files), green after; full `bun run --cwd apps/api test:serial` on e378bf2de (code equal to the head): 12658 pass, 0 fail, 813 files, 1214 s locally; `bun run --cwd apps/api gate` exit 0 (0 error, 1 warn R007 in `item-forecast.service.ts`, outside this diff); `check:security` PASS (26 changed files, 0 security scopes); `check-parity --strict` 0 error; plan-gate, golden, commit-msg, positions, protected-branch exit 0.
Security: [evidence](../reviews/2026-12-22-bugfix-test-serial-isolate-be-security.md) — T5 removes one unused import from `tracking.service.ts`; no route, permission, query, or data path changed; `check:security` PASS (31 changed files, 1 scope).
Review: [CODE r1](../reviews/2026-12-21-bugfix-test-serial-isolate-code-branch-r1.md) APPROVED (T1); [CODE r2](../reviews/2026-12-22-bugfix-test-serial-isolate-code-branch-r2.md) APPROVED (T2–T4, 99d30d089). [CODE r3](../reviews/2026-12-22-bugfix-test-serial-isolate-code-branch-r3.md) APPROVED (T5, 5af2bdca4); [CODE r4](../reviews/2026-12-22-bugfix-test-serial-isolate-code-branch-r4.md) APPROVED (T5, ce237fa48).
T5 verification: web gate 0 error; `test:ui` 5678 pass; backend-verify on ce237fa48 all steps pass except one load timeout outside the diff (passes alone).
Related risks: the isolated serial run is slower (20 minutes locally; CI reached 45 minutes at 771 of 809 files, so the limit is 75); the guard test matches direct `spyOn(s3Lib` and `spyOn(S3Client.prototype` calls only, not an alias (review r2).
Lessons: L617
Fold due: 56 active lessons

QA report: n/a — test runner configuration only; no endpoint, screen, or form change.

