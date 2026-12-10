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
