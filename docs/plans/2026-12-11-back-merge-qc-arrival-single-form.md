# Plan: back-merge main #888 into staging

Date: 2026-12-11 · Branch: `chore/back-merge-qc-arrival-single-form` (flow §2.0) · Tier: Fast (back-merge, plan mini) · Job: chore
Modules: [purchase/shipment-arrival](../modules/purchase/shipment-arrival/README.md), [purchase/tracking](../modules/purchase/tracking/README.md), [qc/arrival-document](../modules/qc/arrival-document/README.md)

## Brief

- Goal: bring `origin/main` cedb25ccb (#888 shipment arrival in one form, PO remark) into `staging`.
- Expected result: `staging` has the shipment save with documents, no `Tandai Tiba`, the PO remark, the ATA from `Terima Fisik`, and the migrations `20261211090000`/`20261211090100`, on the staging code.
- Non-goals: no new behavior. No change outside the conflict resolution, the port to staging code, and the gate fixes the port needs.
- Input: user, 2026-12-11: "berarti lanjut merge to staging" (after the merge of PR #888).

## Design

1. Merge `origin/main` with a merge commit (T1). Seven conflicting files: three QC incoming test fixtures (staging coverage path), the QC list table (staging worklist layout plus the main status view and ETA column), the receive dialog (staging alias imports), the deleted arrival-files test, and the lessons README.
2. Port (T2): the QC shipment list of #888 imports `jakartaDay` and `overdueDaysOf` from `purchase`, which S1 refuses on staging (ADR 0030). Lane L: both helpers move to `src/lib/business-day.ts`. The R013 exemption of `tracking.shared.ts` then matches no call and goes. Two new tracking tests take the staging coverage path.
3. Gate fix (T3): the web typecheck fails on `origin/staging` 6bbba0627 with three unused declarations in API files. They are removed; behavior does not change.
4. Lessons: main L524–L526 are staging L545–L547 (flow §8 renumber). Main L524 shortened its rule; staging L545 takes that text.
5. The staging migrations end at `20261210090100`, so the two #888 migrations keep their names.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be+fe | ARC | merge | merge commit: the conflicting files; `docs/lessons/` renumber and references | `backend-dev-flow`, `frontend-dev-flow`, `lessons-learned` | no conflict marker; `bunx prisma validate`; migrate deploy dev and test | – |
| T2 | be | BE | lib | `apps/api/src/lib/business-day.ts`, its test, the three importers, `r013-decimal-rounding.ts`, two tracking tests | `backend-dev-flow` | `bun test ./src/test/lib/business-day.test.ts` RED then GREEN; api gate | T1 |
| T3 | be | BE | gate | three API files with unused declarations, one caller | `backend-dev-flow` | web gate | T2 |
| T4 | verify | ARC | verify | – | `backend-verify`, `frontend-verify` | backend and frontend Definition of done (`AGENTS.md`), `test:migration`, `check:parity --strict`, `check:security` (base = merge-base with staging) | T3 |

Gates after T4: CODE review Codex `gpt-6-luna` medium (`codex exec -s read-only`, slices of at most five files). Finish: push + PR to `staging`.

## Execution Context

- Plan approved: user, 2026-12-11 ("berarti lanjut merge to staging")
- Execution mode: 1
- Transport: inline (this session)
- GitHub tracking: no
- Executor: claude:claude-opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 3
- Finish: push + PR to `staging`
- Team mode: team
- Positions: SA=n/a; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=n/a
- Environment: dev DB `flamboyan_bm_qcasf`, test DB `flamboyan_bm_qcasf_test`, Redis 6383 (dev index 0, test index 1)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:claude-opus-5-5 | 6bbba0627 → 5e9df9dff | git merge --no-ff origin/main; prisma validate; migrate deploy dev and test | 0 | 7 conflicts resolved; main L524–L526 = staging L545–L547; plan note added |
| task | T2 | claude:claude-opus-5-5 | 6c90d4532 → d3e373587 | `NODE_ENV=test bun test ./src/test/lib/business-day.test.ts`; api gate | 1 → 0 | RED (module missing) then GREEN 3 pass; S1 2 violations → 0; R013 stale entry removed; api typecheck 0 |
| task | T3 | claude:claude-opus-5-5 | d3e373587 → adc2b76d8 | web gate; `tsc --noEmit` on a pristine `origin/staging` checkout | 0 | the 3 TS6133/TS6196 errors also fail on 6bbba0627; web gate 0 (logic 6438 pass) |
| task | T1 order | claude:claude-opus-5-5 | 167b9107a → 6c90d4532, d3e373587, adc2b76d8 | `bun run check:plan-gate` | 1 → 0 | the plan mini was committed after T2 and T3 (repeat of L347); the plan commit moved first with git plumbing, final tree unchanged |
| verify | T4 | claude:claude-opus-5-5 | adc2b76d8, 6e3179920 | check:bun; api gate; shared gate; check:parity --strict; web gate; api test; test:migration; test:ui; web build; postman:validate; lessons check; check:workflow; check:plan-gate; check:security | 0 except test:ui | shared 3119; web logic 6438; api 12597 pass 0 fail (805 files); migration 921; test:ui 5239 pass, 1 fail (staging AC5 query also matched the ETA "-"); build ok; security PASS (119 files) |
| task | T4 fix | claude:claude-opus-5-5 | 6e3179920 | `vitest --config vitest.ui.config.ts src/test/qc` | 0 | AC5 reads the Incoming / SJ cell; mutation (no SJ dash) fails it; ui qc 631 pass |
| review-CODE | 1 | codex:gpt-6-luna medium | 167b9107a (tree = adc2b76d8) | resolution `--cc` diff + port + gate fix | APPROVED, 0 | [r1](../reviews/2026-12-11-back-merge-qc-arrival-single-form-code-r1.md) |
| review-CODE | 2 | codex:gpt-6-luna medium | 6e3179920 | delta | APPROVED, 0 | [r2](../reviews/2026-12-11-back-merge-qc-arrival-single-form-code-r2.md) |
