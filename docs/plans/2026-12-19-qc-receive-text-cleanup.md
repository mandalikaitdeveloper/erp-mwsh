# Plan: remove the Surat Jalan receive hint and the "opsional" mark of Batch supplier

Date: 2026-12-19 · Branch: `feature/qc-receiving-final-decision` (flow §2.0) · Tier: Fast · Job: feature
Modules: [qc/arrival-document](../modules/qc/arrival-document/README.md), [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: the user asked to remove two texts (2026-12-19). The QC Incoming detail shows "Diisi gudang saat
  Terima Fisik" under Surat Jalan. The Terima Fisik dialog labels the batch field "Batch supplier (opsional)".
- Expected result: Surat Jalan shows only "- · -" before the receive. The batch field label is "Batch supplier".
- Non-goals: no backend or `@erp/shared` change. Other "(opsional)" labels stay. AC5 stays: it asks only for "-".

## Design

- T1: `incoming-detail.tsx:189` renders the hint span when the status is `AWAITING_RECEIPT` and the SJ is
  empty. Remove the span. `receive-item.tsx:144` label becomes "Batch supplier". DS-O01: the form wrapper marks
  the required fields, so an unmarked field reads as optional.
- The AC5 test in `incoming-detail.test.tsx:331-338` asserts the hint. Change it to assert that the hint is
  absent; it fails first.
- T2: `docs/modules/qc/arrival-document/ui.md:181` (States) drops the hint. `docs/modules/qc/final-decision/ui.md:57`
  (Terima Fisik wireframe) says "Batch supplier".

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/features/qc/incoming/components/receive-item.tsx`, `apps/web/src/test/qc/incoming/incoming-detail.test.tsx` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-detail.test.tsx` (AC5 fails first), then `bun run --cwd apps/web typecheck` | – |
| T2 | docs | ARC | docs | `docs/modules/qc/arrival-document/ui.md`, `docs/modules/qc/final-decision/ui.md`, this plan | `module-documentation` | `rg -n -e "Diisi gudang" -e "Batch supplier (opsional)" docs/modules/qc apps/web/src` finds nothing; hand-off to the user for the check on local | T1 |

## Execution Context

- Plan approved: user, 2026-12-19 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:opus-5.5 | 98f78c6ca → this commit | `bunx vitest run --config vitest.ui.config.ts --maxWorkers=2 src/test/qc/incoming/` | RED 1 fail (AC5), then GREEN 0 | 26 files, 544 tests pass; `typecheck` deferred by the user on 2026-12-19, not run |
| docs | T2 | claude:opus-5.5 | 6e8a82722 → this commit | `grep -rn -e "Diisi gudang" -e "Batch supplier (opsional)" docs/modules/qc apps/web/src` | 0 | one hit: the AC5 test that asserts the hint is absent |

## Record

QA report: n/a — Fast UI text change; the user checks it by hand on the local deploy of PR #995.

Lessons: none — no mistake or correction in this change. Open: `frontend-verify` (typecheck deferred by the user)
