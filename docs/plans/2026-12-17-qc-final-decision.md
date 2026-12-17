# Plan: QC checks with an outcome, and the final decision

Date: 2026-12-17 · Branch: `feature/qc-receiving-final-decision` (flow §2.0) · Tier: Full
Modules: [final-decision](../modules/qc/final-decision/README.md)

## Change brief

A lot passes Cek Kuantitas, Cek Kualitas, and Keputusan Akhir. The two checks end with Cek ulang, Hold, or Release. The final decision
takes the samples and transfers the good quantity. The entries of each form stay on the device. The branch starts from
`feature/qc-lot-inspection` (PR #978) with `main` merged. Non-goals: README → Problem and impact.

Plan stop: the user waived every approval stop on 2026-12-17: "ayo kerjakan gausah minta approval apapun tapi kalo ga jelas
tanyakan". It covers Ready, the start bundle, and the executor question. It does not cover a push, a PR, or a merge.

## Per position

Kujangga holds SA, ARC, BE, FE, and QA. Hand-offs stay in this session.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA, ARC | design | `docs/modules/qc/final-decision/` | `feature-design` | – | every BR has an AC | – |
| T2 | contract | ARC | migration, shared contract | `apps/api/prisma/`, `packages/shared/src/enums.ts`, `packages/shared/src/qc/incoming/` | `backend-database` | D01, D07, H01 | `bun run --cwd packages/shared gate`; migration test | T1 |
| T3 | be | BE | quantity check | `apps/api/src/modules/application/qc/incoming/`, `qc/attachment/`, `apps/api/src/test/qc/` | `backend-endpoint`, `backend-testing` | A04, D12–D14, S10 | `bun run --cwd apps/api test src/test/qc/` (fails first) | T2 |
| T4 | be | BE | quality check | the same | `backend-endpoint`, `backend-testing` | S10, S11 | the same | T3 |
| T5 | be | BE | final decision and transfer | the same, `qc/internal/`, `qc/penyerahan/` | `backend-endpoint`, `backend-testing` | A04, D03, S10, S11 | the same | T4 |
| T6 | fe | FE | entries that stay | `apps/web/src/lib/`, `apps/web/src/features/qc/` | `frontend-forms`, `frontend-testing` | FS02, FT03 | `bun run --cwd apps/web test:logic` (fails first) | T2 |
| T7 | fe | FE | Cek Kuantitas | `apps/web/src/features/qc/incoming/` | `frontend-forms`, `frontend-ui` | FF06, DS-O04 | `bun run --cwd apps/web test:ui src/test/ui/qc` | T3, T6 |
| T8 | fe | FE | Cek Kualitas | the same | `frontend-forms`, `frontend-ui` | FF06 | the same | T4, T7 |
| T9 | fe | FE | Keputusan Akhir, prints | the same | `frontend-forms`, `print-report` | FS (print escaping) | the same | T5, T8 |
| T10 | be, fe | BE, FE | security gates | `docs/reviews/` | `backend-security-review`, `frontend-security-review` | S01–S22 | `bun run check:security` | T9 |
| T11 | docs | ARC | records | `docs/modules/`, `docs/prd/README.md`, Postman | `module-documentation` | – | `bun run --cwd apps/api postman:validate` | T10 |
| T12 | qa | QA | black box, white box, CODE review | `docs/qa/2026-12-17-qc-final-decision.md`, `docs/reviews/` | `backend-code-review`, `frontend-code-review` | – | QA result PASS; review `APPROVED` | T11 |

## Ownership

One session writes every track in order, on one branch. No parallel writer.

## Execution Context

- Execution mode: `1 = Full execution` (user 2026-12-17)
- Transport: `inline`
- Orchestrator: none
- Doc author: `claude:opus-5-5`
- Doc reviewer: none (the user waived the stops; the CODE review covers the docs)
- Main executor: `claude:opus-5-5`
- Parallel executors: none
- Code reviewer: `codex` (another model family)
- Review cap: 3
- Finish: stop before push
- GitHub tracking: no
- Team mode: `team`
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- QA report: `docs/qa/2026-12-17-qc-final-decision.md`
- Contract SHA: `5393d62be`
- Fork SHA: n/a
- Base commit: `49e92ee9a`
- Environment per track: one checkout; API 3220, DB `flamboyan_qc_final`, Redis 56390 index 13; tests on `flamboyan_qc_final_test` (port 5432) and Redis 6380

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 | 49e92ee9a → T1 commit | checklist | 0 | 21 BR, 24 AC, 7 AB; every BR has an AC |
| self-review ARC | – | claude:opus-5-5 | 49e92ee9a → T1 commit | checklist | 0 | every endpoint has a consumer; every new value has a CHECK |
