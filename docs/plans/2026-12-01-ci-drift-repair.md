# Plan mini — CI drift repair

- Job: chore · Branch: `chore/ci-drift-repair` (from `staging` 50e9675ed) · Tier: Fast (plan mini)
- Plan approved: 2026-12-01, Mikael (Plan stop); T4 added and approved 2026-12-01 ("VPS + saklar balik"); T5 added and approved 2026-12-01 ("Batasi beban di VPS ini"); T6 added and approved 2026-12-01 ("Hybrid: sop-gate di GitHub"); T7 added 2026-12-01 (measured fit for T6); T8 added and approved 2026-12-01 (COLLATE "C"); T8 AC21 seed change approved 2026-12-01 ("Kode ASCII, nama emoji"); T8 group `name_key` order in byte order approved 2026-12-01 (CODE review slice B low finding: "Pakai COLLATE \"C\" juga"); a hybrid frontend-ui runner on a second VPS was dropped 2026-12-01 (user: "skip hybrid")
- Reviewer: codex:gpt-6-luna effort high (another model family; the change touches `.github/workflows/` and `scripts/`)
- Team mode: team; positions: BE=Mikael (tests and CI); this session acts for BE
- Executor: claude:haiku (Orca worker); orchestrator: this session

## Problem

CI runs again on 2026-12-01 after a long stop. The `staging` head 50e9675ed is red, and PRs #622 and #623 show the same failures. Local runs pass, so each failure comes from a CI difference: Postgres 16 (local 18), no `REDIS_DB` in the job env, the serial full-suite order, a slower runner, and the git version.

| Job | Failing test | Evidence (CI log of 50e9675ed) | Likely cause |
|---|---|---|---|
| backend-migration | `forecast-discontinue.test.ts:283`, `rm-planning-notes.test.ts:41`, `warehouse-transfer-scope-supply.migration.test.ts:197` | expected SQLSTATE 23001, received 23503 | Postgres 16 reports a RESTRICT block as 23503; 17+ as 23001. Precedent: `purchase-tracking.test.ts:16-17` accepts both; product code accepts both (`item-trash.shared.ts:11-12`) |
| backend-integration | `parallel-redis-isolation.test.ts:25,35`, `benchmark-report.test.ts:378` (via `test-environment.ts:45`) | `Expected: NaN`; "Destructive tests require an isolated Redis database" | the job env sets no `REDIS_DB` |
| backend-integration | `s3.test.ts` (putObject, deleteObject: 4 tests) | mock not called (0 calls) | [Guessing] a module mock leaks or loses order in the serial full run (L362) |
| backend-integration | `member caps … (AC21)` | statement timeout after 134 s | slow CI runner against a fixed timeout |
| backend-integration | `rm.service.test.ts:796` export → import round trip | `invalid` 1, expected 0 | [Guessing] date or order dependent |
| backend-integration | `reject.service.test.ts:402` | P2002 on 2026-12-01 | hard-coded 2026-12-01 fixture (fixed on `feature/item-stock` in b1078dffb) |
| workflow | `scripts/__tests__/check-positions.test.ts:636` | "Aborting commit due to empty commit message" | `git commit --no-edit` after `merge --no-commit` on the CI git |

## Tasks

| # | Task | Files | Verification |
|---|---|---|---|
| T1 | Accept 23001 or 23503 for a RESTRICT block in the three migration tests (precedent `purchase-tracking.test.ts:16-17`) | the three migration test files | `bun run --cwd apps/api test:migration` on local Postgres 18, and on a Postgres 16 container if one is available (else state it) |
| T2 | Set `REDIS_DB` in the `backend-integration` job env (an index that differs from any dev index), and reproduce each remaining integration failure with the CI env (`NODE_ENV=test`, `REDIS_DB` as set, `bun run test:serial` full run); fix each at its root cause: s3 mock, member-caps timeout, rm export round trip; cherry-pick b1078dffb for the reject date test | `.github/workflows/sop-gate.yml`, the failing test files (product code only if a root cause is a product bug: then stop and ask) | full `bun run --cwd apps/api test:serial` with the CI env: 0 fail |
| T3 | Give the evil-merge commit in `check-positions.test.ts` an explicit message (`-m`), so it does not depend on the git version | `scripts/__tests__/check-positions.test.ts` | `bun run test:scripts` |
| T4 | Run the CI jobs on the self-hosted runner `erp-ci-1` (VPS 43.173.27.51, 2 vCPU, Docker, user gha-runner; label `erp-ci`, set up 2026-12-01): every `runs-on` of `.github/workflows/sop-gate.yml` reads `${{ fromJSON(vars.CI_RUNS_ON || '["self-hosted","erp-ci"]') }}`, so setting the repo variable `CI_RUNS_ON` to `"ubuntu-24.04"` moves CI back to GitHub-hosted runners without a code change; raise `timeout-minutes` of sop-gate, backend-integration, frontend-ui, backend-migration from 20 to 45 (one 2-vCPU runner, jobs run one after another) | `.github/workflows/sop-gate.yml` | `bun run check:workflow`; the PR's CI runs on `erp-ci-1` (job log names the runner) |
| T5 | Fit the CI load to the 2-vCPU / 7.4 GB runner (user, 2026-12-01: "Batasi beban di VPS ini"; the VPS stopped answering SSH during sop-gate, [Likely] three parallel typechecks with a 4 GB heap each): run `bunx turbo run gate --concurrency=1` in sop-gate (keep the 4096 MB heap: one typecheck at a time). Server (orchestrator, outside the repo, after the VPS restart): swap 8 GB, check the kernel log for the OOM | `.github/workflows/sop-gate.yml` | `bun run check:workflow`; the PR's sop-gate finishes on erp-ci-1 and SSH stays responsive during it |
| T6 | Hybrid runners (user, 2026-12-01: "Hybrid: sop-gate di GitHub"): the self-hosted run killed `bun run gate` of apps/api with exit 137 at the 5.5 GB service cap; the API typecheck needs more memory than the VPS can give. The sop-gate job runs on `${{ fromJSON(vars.CI_RUNS_ON_SOP_GATE || '"ubuntu-24.04"') }}`; the other jobs stay on erp-ci-1. The gate runs in parallel again on the hosted runner (T5's `--concurrency=1` removed) | `.github/workflows/sop-gate.yml` | `bun run check:workflow`; the PR's sop-gate runs on a GitHub-hosted runner, the other jobs on erp-ci-1 |
| T7 | Fit the SOP gate on a 7 GB runner: a private-repo GitHub-hosted `ubuntu-24.04` runner has 2 vCPU and 7 GB RAM, and the sop-gate job got a runner shutdown on it too. Measured locally: `tsc --noEmit` of apps/api uses 5.6 GB heap, 4.9 GB max RSS, 1,876,422 types. Run `turbo run gate --concurrency=1` with `--max-old-space-size=6144` | `.github/workflows/sop-gate.yml` | the PR's sop-gate passes on the hosted runner |
| T8 | Order the forecast-group integration members by `f.code COLLATE "C"` (user, 2026-12-01: COLLATE "C"). Evidence (Postgres 16 container, `en_US.utf8`, 5,000 AC21 codes of 400 bytes): the glibc sort takes 6,590 ms, `COLLATE "C"` 13 ms, ICU 8 ms, ASCII codes 4 ms; the 5 s guard of `page()` cancels the member query (`57014`). macOS Postgres sorts fast, so local runs pass. Effect: codes that differ in case or punctuation take byte order (`B` before `a`). The AC21 seed also hits the glibc collation: 5,000 inserts into the unique index `finish_goods_code_key` take 31,944 ms (`COLLATE "C"`: 32 ms), and the full seed 147 s against the 180 s test timeout; so AC21 keeps 400-byte emoji names and 150-byte slugs, and uses ASCII codes of 100 characters | `apps/api/src/modules/integration/forecast-group/forecast-group.service.ts` (both member queries), `apps/api/src/test/integration/forecast-group.service.test.ts`, the module API doc line on member order if one exists | RED then GREEN: a new test with codes `a` and `B` in one group and in UNGROUPED expects `B` first; AC21 passes on the VPS Postgres 16 container; scoped integration tests and the API gate |

## Record

- Verify: PENDING
- Lessons: PENDING
