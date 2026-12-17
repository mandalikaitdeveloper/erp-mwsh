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
| T13 | contract, be | ARC, BE | boxes of the Packing List | `packages/shared/src/qc/incoming/`, `apps/api/prisma/`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/test/` | `backend-database`, `backend-endpoint` | D13, S10, S11, S22 | `bun run --cwd apps/api test src/test/qc/` (fails first) | T12 |
| T14 | fe | FE | Terima Fisik, start of Cek Kuantitas | `apps/web/src/features/qc/incoming/` | `frontend-forms`, `frontend-ui` | FF06, FS12 | `bun run --cwd apps/web test:ui src/test/qc` | T13 |
| T15 | docs, qa | ARC, QA | records, CODE review of the delta | `docs/` | `module-documentation` | – | `postman:validate`; review `APPROVED` | T14 |
| T16 | contract, be | ARC, BE | opened boxes from the formula; Packing List required at Terima Fisik | `packages/shared/src/qc/incoming/`, `apps/api/prisma/`, `apps/api/src/modules/application/qc/`, `apps/api/src/test/` | `backend-database`, `backend-endpoint` | D13, S10, S11, S19 | `bun run --cwd apps/api test`; migration test | T15 |
| T17 | fe | FE | boxes as text in Cek Kuantitas; documents of Terima Fisik | `apps/web/src/features/qc/` | `frontend-forms`, `frontend-ui` | FF06, FS12 | `bun run --cwd apps/web test:ui src/test/qc` | T16 |
| T18 | docs, qa | ARC, QA | records, CODE review of the delta | `docs/` | `module-documentation` | – | `postman:validate`; review `APPROVED` | T17 |
| T19 | fe, docs | FE, SA | remove the SPK | `apps/web/src/features/qc/incoming/`, `docs/modules/qc/` | `frontend-ui` | FU | `bun run --cwd apps/web test:ui src/test/qc` | T17 |

T13–T15 come from the first trial of the user on 2026-12-17, and T16–T19 from the second (README → Clarifications).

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
| build | T2 | claude:opus-5-5 | 6d8aa6467 → 5393d62be | shared gate; migration test | 0 | migration test on PostgreSQL 17: 660 pass, 1 known fail (QA Q4) |
| build | T3, T4, T5 | claude:opus-5-5 | 5393d62be → 6686e2e41 | QC tests, API gate | 0 | one commit, because the three share the decision contract |
| build | T6, T7, T8, T9 | claude:opus-5-5 | 6686e2e41 → 3b5421f06 | web gate, `test:ui`, `build` | 0 | one commit |
| security | T10 | claude:opus-5-5 | 3b5421f06 → 7c6310068 | `check:security` | 0 | [be](../reviews/2026-12-17-qc-final-decision-be-security.md), [fe](../reviews/2026-12-17-qc-final-decision-fe-security.md); passed again on 6c57fd352 |
| records | T11 | claude:opus-5-5 | 3b5421f06 → 7c6310068 | `postman:validate` | 0 | module docs, PRD row, Postman |
| QA run | T12 | claude:opus-5-5 | 7c6310068 → f6062988d | browser and API scripts | 0 | 3 defects found and fixed (Q1–Q3) |
| CODE review | r1 | codex:gpt-6-luna | f6062988d | five slices | – | APPROVED, 0 findings |
| CODE review | r2 | codex:gpt-6.3-astra | f6062988d → 9aae5e332 | deep read of the stock path | – | REVISE, 12 findings |
| CODE review | r3 | codex:gpt-6.3-astra | 9aae5e332 → 6c57fd352 | delta | – | REVISE, 6 findings |
| CODE review | r4 | codex:gpt-6.3-astra | 6c57fd352 → 821ccdbcb | delta after the cap | – | REVISE, 1 medium finding; fixed, not read again |
| verify | T12 | claude:opus-5-5 | 821ccdbcb | full API suite, gates | 0 | 10502 pass; [QA report](../qa/2026-12-17-qc-final-decision.md) |
| self-review SA | T1 | claude:opus-5-5 | f6062988d → 9aae5e332 | recount after the review fixes | 0 | 25 AC, 8 AB |
| self-review BE | T3–T5 | claude:opus-5-5 | 5393d62be → 821ccdbcb | security self-review; QC and purchase tests | 0 | [be](../reviews/2026-12-17-qc-final-decision-be-security.md); 2921 pass |
| self-review FE | T6–T9 | claude:opus-5-5 | 6686e2e41 → 6c57fd352 | security self-review; web gate, `test:ui` | 0 | [fe](../reviews/2026-12-17-qc-final-decision-fe-security.md) |
| self-review QA | T12 | claude:opus-5-5 | 821ccdbcb | BB and WB rows, evidence without secrets | 0 | the sign-off of the holder is pending |
| integration | – | claude:opus-5-5 | 64817dc5e → 7e9a651c3 | merge of `main`; three gates, full API suite, `check:security`, `check:positions`, `check:plan-gate`, `check:golden`, parity | 0 | 10502 pass; L537 of this branch is now L572 (L118) |
| build | T13, T14 | claude:opus-5-5 | 85a5a2dd0 → c1086261e | three gates, QC tests, full API suite, `test:ui` | 0 | 10503 API tests pass |
| CODE review | r5 | codex:gpt-6.3-astra | c1086261e | delta of T13 and T14, and the fix of r4 | – | REVISE, 4 findings; all fixed, [r5](../reviews/2026-12-17-qc-final-decision-code-r5.md) |
| CODE review | r6 | codex:gpt-6.3-astra | 17bf11441 | the fixes of r5 | – | REVISE, 4 findings; all fixed, [r6](../reviews/2026-12-17-qc-final-decision-code-r6.md) |
| CODE review | r7 | codex:gpt-6.3-astra | 79320e730 | the fixes of r6 | – | REVISE, 2 findings; both fixed, not read again, [r7](../reviews/2026-12-17-qc-final-decision-code-r7.md) |
| verify | T13–T15 | claude:opus-5-5 | 79320e730 | full API suite, `test:ui`, `check:security`, parity | 0 | 10504 and 4520 pass; the web fix of r7 came after it |
| build | T16, T17, T18 | claude:opus-5-5 | eb8c57826 → 1d83ba8ea | QC tests, full API suite, `postman:validate` | 0 | one shared test still refused an empty SJ number; fixed in ca4d8ff82 |
| CODE review | r8 | codex:gpt-6.3-astra | 1d83ba8ea | the fixes of r7, T16, T17 | – | REVISE, 10 findings; 5 fixed, 5 rejected with a reason, [r8](../reviews/2026-12-17-qc-final-decision-code-r8.md) |
| build | T19 | claude:opus-5-5 | 1d83ba8ea → ca4d8ff82 | QC UI tests | 0 | the SPK is gone |
| CODE review | r9 | codex:gpt-6.3-astra | ca4d8ff82 | the fixes of r8, T19 | – | REVISE, 3 findings; 1 fixed and not read again, 2 rejected, [r9](../reviews/2026-12-17-qc-final-decision-code-r9.md) |
| verify | T16–T19 | claude:opus-5-5 | 1dee76e69 | three gates, full API suite, `test:ui`, `build`, `check:security`, parity, golden, positions | 0 | 10502 and 4518 pass |
| verify | T16 | claude:opus-5-5 | 1dee76e69 | `test:migration` on PostgreSQL 17 | 1 | 662 pass, 1 known fail (QA Q4); no lesson |
| build | after T19 | claude:opus-5-5 | 1dee76e69 → b7b54bfa2 | QC tests per change | 0 | direct changes that the user asked for during the local trial; BR26–BR35 in the module README |
| build | BR36 | claude:opus-5-5 | b7b54bfa2 → the commit of this row | three gates, API QC tests, web QC tests, parity | 0 | the release key; no model review after ca4d8ff82, no browser run, no QA rows |
| build | BR37–BR40 | claude:opus-5-5 | 6259d4857 → the commit of this row | three gates, API QC tests, `test:ui`, the new migration test, parity | 0 | the warehouse accepts a Penyerahan; no model review, no browser run, no QA rows; no lesson |

The reviewer question, the doc review, and the browser question were covered by the waiver of the user. The final report names them.
Lessons: L570, L571.
