# Plan: back-merge main #857 and #881 into staging

Date: 2026-12-11 · Branch: `chore/back-merge-qc-sampling-standard-simplify` (flow §2.0) · Tier: Fast (back-merge, plan mini) · Job: chore
Modules: [qc/sampling-standard-simplify](../modules/qc/sampling-standard-simplify/README.md), [qc/arrival-document](../modules/qc/arrival-document/README.md)

## Brief

- Goal: bring `origin/main` acc7bc61d (#857 QC sampling standard simplify, and #881 PO discount summary sign that #857 merged) into `staging`.
- Expected result: `staging` has the AQL version choice, the RBAC split of the sampling standard keys, the migrations `20261210090000`/`20261210090100`, and the #881 wizard summary fix, on the staging code.
- Non-goals: no new behavior. No change outside the conflict resolution and the port to staging code.
- Input: user, 2026-12-11: "sudah merge, lanjut back-merge staging" (end stop of PR #857: "Ready + back-merge staging").

## Design

1. Merge `origin/main` with a merge commit (T1). Trial merge: 13 conflicting files (QC sampling standard and incoming web files, `calc-purity.arch.test.ts`, `enums.ts`, the #881 PO wizard files, the lessons README). Every file of the main diff is checked against staging, not only the conflicts.
2. Port: staging alias style and staging component splits win; the main delta sits on top. The staging migrations end at `20261210082458`, so the two simplify migrations keep their names.
3. Lessons: main L508–L524 become staging L529–L545 (flow §8 renumber); main L505–L507 are already staging L526–L528 (#880).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be+fe | ARC | merge | merge commit: the conflicting files; port fixes in `apps/`, `packages/` | `backend-dev-flow`, `frontend-dev-flow` | `bunx prisma validate`; migrate deploy dev and test; api and web typecheck | – |
| T2 | docs | ARC | docs | `docs/lessons/` (renumber, references), this plan | `lessons-learned` | no conflict marker; every renamed lesson has one README row | T1 |
| T3 | verify | ARC | verify | – | `backend-verify`, `frontend-verify` | backend and frontend Definition of done (`AGENTS.md`), `test:migration`, `check:parity --strict`, `check:security` (base = merge-base with staging) | T2 |

Gates after T3: CODE review Codex `gpt-6-luna` medium (`codex exec -s read-only`, slices of at most five files). Finish: push + PR to `staging`.

## Execution Context

- Plan approved: user, 2026-12-11 ("sudah merge, lanjut back-merge staging")
- Execution mode: 1
- Transport: inline (this session)
- GitHub tracking: no
- Executor: claude:claude-opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 3
- Finish: push + PR to `staging`
- Team mode: team
- Positions: SA=n/a; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=n/a
- Environment: dev DB `flamboyan_bm_qcss`, test DB `flamboyan_bm_qcss_test`, Redis 6383 (dev index 5, test index 6), parallel test Redis 6380

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:claude-opus-5-5 | 90759a59e → 10c17e928 → 55ac1a234 | git merge --no-ff origin/main; prisma validate; migrate deploy dev and test; api and web typecheck; web gate (FA05 port) | 0 | 13 conflicts resolved (QC web imports in staging alias style, calc-purity keeps the staging coverage path, enums take the new event types, #881 imports); postman valid with the #857 requests |
| task | T2 | claude:claude-opus-5-5 | 10c17e928 | lessons renumber | 0 | main L505–L524 = staging L526–L545; README one row per ID |
| verify | T3 | claude:claude-opus-5-5 | 55ac1a234 | check:bun; api gate; shared gate; check:parity --strict; web gate; api test; test:migration; test:ui; web build; check:workflow; check:security | 0 except test:ui | shared 3115; web logic 6453; api 12530 pass 0 fail; migration 908; test:ui 5179 pass, 1 fail (QA Q5 test assumed two "Rekomendasi"; staging names the second "Rekomendasi Sementara"); build ok; workflow 0 error; security PASS (166 files) |
| task | T3 fix | claude:claude-opus-5-5 | c77dbac9f, 7bb7a6730 | `vitest --config vitest.ui.config.ts src/test/layout src/test/qc`; web check | 0 | Q5 test follows the staging titles; new same-title sibling test fails on a title-only key; ui layout + qc 689 pass |
| review-CODE | 1 | codex:gpt-6-luna medium | 55ac1a234 | resolution `--cc` diff + port | APPROVED, 0 | [r1](../reviews/2026-12-11-back-merge-qc-sampling-standard-simplify-code-r1.md) |
| review-CODE | 2 | codex:gpt-6-luna medium | c77dbac9f | delta | REVISE, 1 | F1 accepted: the test no longer caught title-only keys ([r2](../reviews/2026-12-11-back-merge-qc-sampling-standard-simplify-code-r2.md)) |
| review-CODE | 3 | codex:gpt-6-luna medium | 7bb7a6730 | delta | APPROVED, 0 | [r3](../reviews/2026-12-11-back-merge-qc-sampling-standard-simplify-code-r3.md) |
