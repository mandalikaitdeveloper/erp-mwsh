# Plan: back-merge main termin-tracking S1–S4 into staging

Date: 2026-12-13 · Branch: `chore/back-merge-termin-tracking` (flow §2.0) · Tier: Fast (back-merge, plan mini) · Job: chore
Modules: [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md), [purchase/tracking](../modules/purchase/tracking/README.md), [purchase/shipment-arrival](../modules/purchase/shipment-arrival/README.md)

## Brief

- Goal: bring `origin/main` 6281e4750 into `staging`. It holds #905 (S1 payment terms), #919 (S2), #920 (S3), and #918 (S4 notifications).
- Expected result: `staging` has the payment terms, the production auto-start, PO Tracking and Delivery, the shipment rules BR35–BR38, the bell notifications, and the migrations `20261211120000`–`20261211190100`, on the staging code.
- Non-goals: no new behavior. Change only the conflict resolution, the port to staging code, and the gate fixes the port needs.
- Input: user, 2026-12-13: "ya hapus branch, cleanup, lalu back-merge ke staging" (after the merge of #918).

## Design

1. Merge `origin/main` with a merge commit (T1). The trial merge has nine conflicting files: the Postman collection, `schema.prisma`, `topbar.tsx`, `auth.cross-tab.ts`, the pay and unpay term dialogs, `routeTree.gen.ts`, the tracking list test, and the lessons README.
2. Port (T2): fix each staging rule that the main code breaks (for example S1 cross-module imports, ADR 0030), found by the api and web gates after T1.
3. Lessons: main L527–L534 are staging L548–L555 (flow §8 renumber), with their citations.
4. The staging migrations end at `20261211090100`, so the five main migrations keep their names.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be+fe | ARC | merge | merge commit: the conflicting files; `docs/lessons/` renumber and citations | `backend-dev-flow`, `frontend-dev-flow`, `lessons-learned` | no conflict marker; `bunx prisma validate`; migrate deploy dev and test | – |
| T2 | be+fe | BE | port | files that the api and web gates name after T1 | `backend-dev-flow`, `frontend-dev-flow` | api gate; web gate | T1 |
| T3 | verify | ARC | verify | – | `backend-verify`, `frontend-verify` | backend and frontend Definition of done (`AGENTS.md`), `test:migration`, `check:parity --strict`, `check:security` (base = merge-base with staging) | T2 |

Gates after T3: CODE review Codex `gpt-6-luna` medium (`codex exec -s read-only`, slices of at most five files). Finish: push + PR to `staging`.

## Execution Context

- Plan approved: user, 2026-12-13 ("lalu back-merge ke staging")
- Execution mode: 1
- Transport: inline (this session)
- GitHub tracking: no
- Executor: claude:claude-opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 3
- Finish: push + PR to `staging`
- Team mode: team
- Positions: SA=n/a; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=n/a
- Environment: dev DB `flamboyan_bm_ptt`, test DB `flamboyan_bm_ptt_test`, Redis 6383 (dev index 0, test workers from index 1)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
